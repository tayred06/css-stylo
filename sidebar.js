/**
 * CSS Prompt Builder — Sidebar Script
 *
 * Gère l'UI de la sidebar et communique avec le content script via le background relay.
 */

// ============================================================
// MESSAGING HELPER
// ============================================================
function sendToContent(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ ...msg, target: "content" }, (resp) => {
      resolve(resp);
    });
  });
}

// ============================================================
// STATE
// ============================================================
const state = {
  selectedPath: null,
  selectedSelector: null,
  originalProps: {},   // { prop: value } pour l'élément sélectionné
  // Global changes: Map-like object { selector: { original: {}, modified: {} } }
  // Keyed by path for uniqueness, but selector is stored for display
  changes: {},  // path -> { selector, original: { prop: val }, modified: { prop: val } }
  pickerActive: false,
};

// ============================================================
// TABS
// ============================================================
document.querySelectorAll(".cpb-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".cpb-tab").forEach(t => t.classList.remove("active"));
    document.querySelectorAll(".cpb-panel").forEach(p => p.classList.remove("active"));
    tab.classList.add("active");
    document.querySelector(`[data-panel="${tab.dataset.tab}"]`).classList.add("active");
  });
});

// ============================================================
// PICKER
// ============================================================
const btnPick = document.getElementById("btn-pick");

btnPick.addEventListener("click", () => {
  if (state.pickerActive) {
    sendToContent({ type: "STOP_PICKER" });
    state.pickerActive = false;
    btnPick.classList.remove("active");
  } else {
    sendToContent({ type: "START_PICKER" });
    state.pickerActive = true;
    btnPick.classList.add("active");
  }
});

// Écoute le message ELEMENT_PICKED du content script (relayé via background)
chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "ELEMENT_PICKED") {
    state.pickerActive = false;
    btnPick.classList.remove("active");
    clearPickerHover();
    selectElement(msg.data.path, msg.data.selector, msg.data.props, msg.data.html);
  }

  if (msg.type === "PICKER_HOVER") {
    highlightNodeInTree(msg.data.path);
  }
});

// ============================================================
// DOM TREE
// ============================================================
const domTreeEl = document.getElementById("dom-tree");

document.getElementById("btn-refresh-tree").addEventListener("click", async () => {
  domTreeEl.innerHTML = `<div class="cpb-loading">Chargement…</div>`;
  const resp = await sendToContent({ type: "GET_DOM_TREE" });
  if (resp?.tree) {
    domTreeEl.innerHTML = "";
    domTreeEl.appendChild(renderDomNode(resp.tree, 0));
  } else {
    domTreeEl.innerHTML = `<div class="cpb-empty">Impossible de charger le DOM. Recharge la page.</div>`;
  }
});

function renderDomNode(node, depth) {
  const wrap = document.createElement("div");
  wrap.className = "cpb-node";
  wrap.style.paddingLeft = (depth * 14) + "px";

  const hasChildren = node.children && node.children.length > 0;

  // Toggle arrow
  const arrow = document.createElement("span");
  arrow.className = "cpb-node-arrow" + (hasChildren ? " cpb-has-children" : "");
  arrow.textContent = hasChildren ? "▸" : " ";
  wrap.appendChild(arrow);

  // Tag line (built with safe DOM methods)
  const line = document.createElement("span");
  line.className = "cpb-node-tag";

  const tagOpen = document.createElement("span");
  tagOpen.className = "cpb-c-tag";
  tagOpen.textContent = `<${node.tag}`;
  line.appendChild(tagOpen);

  if (node.id) {
    const idSpan = document.createElement("span");
    idSpan.className = "cpb-c-id";
    idSpan.textContent = `#${node.id}`;
    line.appendChild(idSpan);
  }
  if (node.classes.length > 0) {
    const clsSpan = document.createElement("span");
    clsSpan.className = "cpb-c-cls";
    clsSpan.textContent = `.${node.classes.join(".")}`;
    line.appendChild(clsSpan);
  }

  const tagClose = document.createElement("span");
  tagClose.className = "cpb-c-tag";
  tagClose.textContent = ">";
  line.appendChild(tagClose);

  // Editable text hint
  if (node.textHint) {
    const textSpan = document.createElement("span");
    textSpan.className = "cpb-c-text cpb-editable-text";
    textSpan.textContent = " " + node.textHint;
    textSpan.title = "Double-clic pour éditer le texte";

    textSpan.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      textSpan.contentEditable = "true";
      textSpan.classList.add("cpb-editing");
      textSpan.focus();
      const range = document.createRange();
      range.selectNodeContents(textSpan);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    });

    function commitTextEdit() {
      if (textSpan.contentEditable !== "true") return;
      textSpan.contentEditable = "false";
      textSpan.classList.remove("cpb-editing");
      const newText = textSpan.textContent.trim();
      sendToContent({ type: "SET_TEXT_CONTENT", path: node.path, text: newText });
    }

    textSpan.addEventListener("blur", commitTextEdit);
    textSpan.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); commitTextEdit(); }
      if (e.key === "Escape") {
        textSpan.textContent = " " + node.textHint;
        textSpan.contentEditable = "false";
        textSpan.classList.remove("cpb-editing");
      }
    });

    line.appendChild(textSpan);
  }

  wrap.appendChild(line);

  // Children container (collapsed by default for depth > 1)
  let childrenEl = null;
  if (hasChildren) {
    childrenEl = document.createElement("div");
    childrenEl.className = "cpb-node-children";
    if (depth > 1) childrenEl.classList.add("cpb-collapsed");
    else arrow.textContent = "▾";

    for (const child of node.children) {
      childrenEl.appendChild(renderDomNode(child, depth + 1));
    }
  }

  // Click handlers
  arrow.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!hasChildren) return;
    const collapsed = childrenEl.classList.toggle("cpb-collapsed");
    arrow.textContent = collapsed ? "▸" : "▾";
  });

  line.addEventListener("click", async (e) => {
    e.stopPropagation();
    // Sélectionner cet élément
    const info = await sendToContent({ type: "GET_ELEMENT_INFO", path: node.path });
    if (info && !info.error) {
      selectElement(info.path, info.selector, info.props, info.html);
    }
  });

  line.addEventListener("mouseenter", () => {
    sendToContent({ type: "HIGHLIGHT_ELEMENT", path: node.path });
  });
  line.addEventListener("mouseleave", () => {
    // Keep highlight if this element is the selected one
    if (state.selectedPath === node.path) return;
    sendToContent({ type: "HIDE_HIGHLIGHT" });
  });

  // Highlight active
  wrap.dataset.path = node.path;

  const frag = document.createDocumentFragment();
  frag.appendChild(wrap);
  if (childrenEl) frag.appendChild(childrenEl);
  const container = document.createElement("div");
  container.appendChild(frag);
  return container;
}

// ============================================================
// PICKER HOVER → TREE SYNC
// ============================================================
function highlightNodeInTree(path) {
  clearPickerHover();
  const nodeEl = domTreeEl.querySelector(`[data-path="${path}"]`);
  if (!nodeEl) return;

  // Expand collapsed ancestor .cpb-node-children containers
  let el = nodeEl.parentElement;
  while (el && el !== domTreeEl) {
    if (el.classList.contains("cpb-node-children") && el.classList.contains("cpb-collapsed")) {
      el.classList.remove("cpb-collapsed");
      const siblingNode = el.previousElementSibling;
      if (siblingNode) {
        const arrow = siblingNode.querySelector(".cpb-node-arrow");
        if (arrow) arrow.textContent = "▾";
      }
    }
    el = el.parentElement;
  }

  nodeEl.classList.add("cpb-node-hover");
  nodeEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function clearPickerHover() {
  domTreeEl.querySelectorAll(".cpb-node-hover").forEach(n => n.classList.remove("cpb-node-hover"));
}

// ============================================================
// ELEMENT SELECTION & STYLES
// ============================================================
const propsListEl = document.getElementById("props-list");
const selectedTagEl = document.getElementById("selected-tag");
const selectedSelectorEl = document.getElementById("selected-selector");
const filterInput = document.getElementById("filter-props");

function selectElement(path, selector, props, html) {
  state.selectedPath = path;
  state.selectedSelector = selector;
  state.originalProps = { ...props };

  selectedTagEl.textContent = html || selector;
  selectedSelectorEl.textContent = selector;

  // Mark active in DOM tree
  domTreeEl.querySelectorAll(".cpb-node-selected").forEach(n => n.classList.remove("cpb-node-selected"));
  const nodeEl = domTreeEl.querySelector(`[data-path="${path}"]`);
  if (nodeEl) nodeEl.classList.add("cpb-node-selected");

  renderProps(props);

  // Highlight on page (persistent until next selection)
  sendToContent({ type: "HIGHLIGHT_ELEMENT", path });
}

function renderProps(props) {
  const existingChanges = state.changes[state.selectedPath]?.modified || {};
  const allProps = new Set([...Object.keys(props), ...Object.keys(existingChanges)]);
  const filter = filterInput.value.toLowerCase();

  propsListEl.innerHTML = "";
  for (const prop of allProps) {
    if (filter && !prop.includes(filter)) continue;
    const isModified = prop in existingChanges;
    const value = isModified ? existingChanges[prop] : (props[prop] || "");

    const row = document.createElement("div");
    row.className = "cpb-prop-row" + (isModified ? " modified" : "");

    const label = document.createElement("span");
    label.className = "cpb-prop-name";
    label.textContent = prop;
    row.appendChild(label);

    const input = document.createElement("input");
    input.type = "text";
    input.className = "cpb-input cpb-prop-val";
    input.value = value;
    input.spellcheck = false;
    input.addEventListener("change", () => applyPropChange(prop, input.value));
    row.appendChild(input);

    if (isModified) {
      const resetBtn = document.createElement("button");
      resetBtn.className = "cpb-btn-reset";
      resetBtn.textContent = "↺";
      resetBtn.title = "Réinitialiser";
      resetBtn.addEventListener("click", () => resetProp(prop));
      row.appendChild(resetBtn);
    }

    propsListEl.appendChild(row);
  }
}

filterInput.addEventListener("input", () => {
  const props = { ...state.originalProps };
  renderProps(props);
});

async function applyPropChange(prop, value) {
  const path = state.selectedPath;
  const selector = state.selectedSelector;
  if (!path) return;

  // Apply inline on page
  await sendToContent({ type: "APPLY_STYLE", path, prop, value });

  // Record change
  if (!state.changes[path]) {
    state.changes[path] = { selector, original: {}, modified: {} };
  }
  const entry = state.changes[path];
  if (!(prop in entry.original)) {
    entry.original[prop] = state.originalProps[prop] || "";
  }
  if (value === entry.original[prop]) {
    delete entry.modified[prop];
    if (Object.keys(entry.modified).length === 0) delete state.changes[path];
  } else {
    entry.modified[prop] = value;
  }

  renderProps(state.originalProps);
  renderChanges();
}

async function resetProp(prop) {
  const path = state.selectedPath;
  if (!path || !state.changes[path]) return;

  await sendToContent({ type: "RESET_STYLE", path, prop });

  delete state.changes[path].modified[prop];
  if (Object.keys(state.changes[path].modified).length === 0) {
    delete state.changes[path];
  }

  renderProps(state.originalProps);
  renderChanges();
}

// Add custom property
document.getElementById("btn-add-prop").addEventListener("click", () => {
  const prop = document.getElementById("new-prop").value.trim();
  const val = document.getElementById("new-val").value.trim();
  if (!prop || !val || !state.selectedPath) return;
  applyPropChange(prop, val);
  document.getElementById("new-prop").value = "";
  document.getElementById("new-val").value = "";
});

// ============================================================
// CHANGES LIST
// ============================================================
const changesListEl = document.getElementById("changes-list");

function renderChanges() {
  const entries = Object.entries(state.changes);
  updateBadge(entries.reduce((n, [, e]) => n + Object.keys(e.modified).length, 0));

  if (entries.length === 0) {
    changesListEl.innerHTML = `<div class="cpb-empty">Aucun changement.</div>`;
    return;
  }

  changesListEl.innerHTML = "";
  for (const [path, { selector, original, modified }] of entries) {
    const block = document.createElement("div");
    block.className = "cpb-change-block";

    const header = document.createElement("div");
    header.className = "cpb-change-hdr";
    const code = document.createElement("code");
    code.textContent = selector;
    header.appendChild(code);
    const removeBtn = document.createElement("button");
    removeBtn.className = "cpb-btn-reset";
    removeBtn.textContent = "×";
    removeBtn.title = "Supprimer ce bloc";
    removeBtn.addEventListener("click", async () => {
      for (const p of Object.keys(modified)) {
        await sendToContent({ type: "RESET_STYLE", path, prop: p });
      }
      delete state.changes[path];
      renderChanges();
      if (state.selectedPath === path) renderProps(state.originalProps);
    });
    header.appendChild(removeBtn);
    block.appendChild(header);

    const ul = document.createElement("ul");
    ul.className = "cpb-change-list";
    for (const [prop, val] of Object.entries(modified)) {
      const li = document.createElement("li");
      li.innerHTML = `<span class="cpb-c-prop">${esc(prop)}:</span> <span class="cpb-c-new">${esc(val)}</span> <span class="cpb-c-old">(était ${esc(original[prop] || "—")})</span>`;
      ul.appendChild(li);
    }
    block.appendChild(ul);
    changesListEl.appendChild(block);
  }
}

document.getElementById("btn-clear-all").addEventListener("click", async () => {
  if (!confirm("Effacer tous les changements ?")) return;
  for (const [path, { modified }] of Object.entries(state.changes)) {
    for (const prop of Object.keys(modified)) {
      await sendToContent({ type: "RESET_STYLE", path, prop });
    }
  }
  state.changes = {};
  renderChanges();
  if (state.selectedPath) renderProps(state.originalProps);
});

// ============================================================
// PROMPT GENERATION
// ============================================================
async function buildPrompt() {
  const opts = {
    css: document.getElementById("opt-css").checked,
    url: document.getElementById("opt-url").checked,
    framework: document.getElementById("opt-framework").checked,
    projectPath: document.getElementById("opt-path").checked ? document.getElementById("project-path").value.trim() : "",
    screenshot: document.getElementById("opt-screenshot").checked,
    context: document.getElementById("extra-context").value.trim(),
    followup: document.getElementById("followup").value.trim(),
  };

  const lines = [];
  lines.push("Commence par appliquer ces changements CSS dans mon code source :");
  lines.push("");

  if (opts.css && Object.keys(state.changes).length > 0) {
    for (const [, { selector, original, modified }] of Object.entries(state.changes)) {
      lines.push(`${selector} {`);
      for (const [prop, val] of Object.entries(modified)) {
        lines.push(`  ${prop}: ${val}; /* était: ${original[prop] || "—"} */`);
      }
      lines.push("}");
      lines.push("");
    }
  } else {
    lines.push("(Aucun changement enregistré)");
    lines.push("");
  }

  if (opts.url) {
    const resp = await sendToContent({ type: "GET_PAGE_URL" });
    if (resp?.url) { lines.push(`Page concernée : ${resp.url}`); lines.push(""); }
  }

  if (opts.framework) {
    const resp = await sendToContent({ type: "GET_FRAMEWORK" });
    const fw = resp?.framework;
    if (fw) {
      lines.push(`Framework détecté : ${fw}`);
      lines.push("Adapte les changements au système de styles approprié (CSS Modules, styled-components, fichiers .vue, classes Tailwind, etc.).");
    } else {
      lines.push("Framework détecté : HTML/CSS classique.");
    }
    lines.push("");
  }

  if (opts.projectPath) {
    lines.push(`Chemin du projet : ${opts.projectPath}`);
    lines.push("Identifie les fichiers concernés et applique les changements à la source.");
    lines.push("");
  }

  if (opts.screenshot) {
    lines.push("📸 Un screenshot du résultat visuel est joint séparément.");
    lines.push("");
  }

  if (opts.context) {
    lines.push("Contexte supplémentaire :");
    lines.push(opts.context);
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("Une fois ces changements appliqués, voici ce qu'il faut faire ensuite :");
  lines.push("");
  lines.push(opts.followup || "[Décris ici la suite de la tâche…]");

  return lines.join("\n");
}

document.getElementById("btn-preview").addEventListener("click", async () => {
  const text = await buildPrompt();
  document.getElementById("preview-text").textContent = text;
  document.getElementById("preview-overlay").classList.add("visible");
});

document.getElementById("btn-close-preview").addEventListener("click", () => {
  document.getElementById("preview-overlay").classList.remove("visible");
});

document.getElementById("btn-copy").addEventListener("click", async () => {
  const text = await buildPrompt();
  try {
    await navigator.clipboard.writeText(text);
    flashStatus("✓ Copié dans le presse-papier");
  } catch {
    flashStatus("✗ Erreur de copie", true);
  }
});

document.getElementById("btn-claude").addEventListener("click", async () => {
  const text = await buildPrompt();
  const url = `https://claude.ai/new?q=${encodeURIComponent(text)}`;
  chrome.tabs.create({ url });
  flashStatus("→ Ouverture de Claude…");
});

// ============================================================
// UTILS
// ============================================================
function esc(s) {
  const d = document.createElement("div");
  d.textContent = s ?? "";
  return d.innerHTML;
}

function updateBadge(count) {
  const b = document.getElementById("badge");
  b.textContent = count;
  b.style.display = count > 0 ? "inline-flex" : "none";
}

function flashStatus(msg, isError = false) {
  const el = document.getElementById("status");
  el.textContent = msg;
  el.className = "cpb-status " + (isError ? "error" : "ok");
  setTimeout(() => { el.textContent = ""; el.className = "cpb-status"; }, 2500);
}
