/**
 * CSS Prompt Builder — Content Script
 *
 * Ce script vit dans la page web. Il :
 *  - Écoute les messages de la sidebar (via le background relay)
 *  - Gère le mode picker (hover highlight + clic)
 *  - Collecte l'arbre DOM simplifié pour l'inspecteur HTML
 *  - Récupère les styles calculés d'un élément
 *  - Applique les changements CSS inline
 */

(() => {
  if (window.__cpbContentLoaded) return;
  window.__cpbContentLoaded = true;

  // ============================================================
  // HIGHLIGHT OVERLAY
  // ============================================================
  let overlay = null;
  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.id = "cpb-overlay";
    overlay.style.cssText = `
      position: fixed; pointer-events: none; z-index: 2147483646;
      border: 2px solid #ff6b35; background: rgba(255,107,53,0.08);
      transition: all 0.06s ease-out; display: none;
    `;
    document.body.appendChild(overlay);
  }

  function highlightRect(rect) {
    ensureOverlay();
    if (!rect) { overlay.style.display = "none"; return; }
    overlay.style.display = "block";
    overlay.style.top = rect.top + "px";
    overlay.style.left = rect.left + "px";
    overlay.style.width = rect.width + "px";
    overlay.style.height = rect.height + "px";
  }

  function hideOverlay() {
    if (overlay) overlay.style.display = "none";
  }

  // ============================================================
  // ELEMENT ↔ PATH mapping
  // ============================================================
  // On identifie les éléments par un chemin d'index depuis <html>.
  // Ex: "1.0.3.2" = html > body(=1) > child(0) > child(3) > child(2)

  function getElementByPath(path) {
    if (!path) return null;
    const indices = path.split(".").map(Number);
    let el = document.documentElement;
    for (const idx of indices) {
      if (!el || !el.children[idx]) return null;
      el = el.children[idx];
    }
    return el;
  }

  function getPathForElement(el) {
    const indices = [];
    let current = el;
    while (current && current !== document.documentElement) {
      const parent = current.parentElement;
      if (!parent) break;
      const idx = Array.from(parent.children).indexOf(current);
      indices.unshift(idx);
      current = parent;
    }
    return indices.join(".");
  }

  // ============================================================
  // DOM TREE BUILDER (simplifié pour la sidebar)
  // ============================================================

  function buildDomTree(rootEl, maxDepth = 30, currentDepth = 0) {
    if (!rootEl || currentDepth > maxDepth) return null;
    if (rootEl.nodeType !== 1) return null; // element nodes only
    // Skip notre propre overlay
    if (rootEl.id === "cpb-overlay") return null;

    const tag = rootEl.tagName.toLowerCase();
    const id = rootEl.id || "";
    const classes = rootEl.className && typeof rootEl.className === "string"
      ? rootEl.className.trim().split(/\s+/).filter(c => c.length > 0)
      : [];
    const path = getPathForElement(rootEl);

    // On ne descend pas dans les éléments SVG (trop profond),
    // ni dans les scripts/styles
    const skipChildren = ["script", "style", "svg", "noscript", "link", "meta"];
    const children = [];
    if (!skipChildren.includes(tag)) {
      for (const child of rootEl.children) {
        const node = buildDomTree(child, maxDepth, currentDepth + 1);
        if (node) children.push(node);
      }
    }

    // Text content hint (utile pour identifier les éléments)
    let textHint = "";
    if (children.length === 0) {
      const txt = rootEl.textContent?.trim() || "";
      if (txt.length > 0) {
        textHint = txt.length > 50 ? txt.slice(0, 50) + "…" : txt;
      }
    }

    return { tag, id, classes, path, children, textHint };
  }

  // ============================================================
  // CSS COMPUTED STYLES
  // ============================================================

  const COMMON_PROPS = [
    "color", "background-color", "background", "background-image",
    "font-size", "font-weight", "font-family", "line-height", "letter-spacing",
    "text-align", "text-transform", "text-decoration",
    "width", "height", "max-width", "min-width", "max-height", "min-height",
    "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
    "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
    "display", "flex-direction", "justify-content", "align-items", "gap", "flex", "flex-wrap",
    "grid-template-columns", "grid-template-rows",
    "border", "border-radius", "border-color", "border-width", "border-style",
    "box-shadow", "opacity", "transform", "transition",
    "position", "top", "right", "bottom", "left", "z-index", "overflow",
    "cursor", "visibility", "white-space", "word-break", "object-fit",
  ];

  function getComputedProps(el) {
    const cs = getComputedStyle(el);
    const props = {};
    for (const p of COMMON_PROPS) {
      const v = cs.getPropertyValue(p).trim();
      if (v) props[p] = v;
    }
    return props;
  }

  function getSelector(el) {
    if (!el || el === document.body || el === document.documentElement) {
      return el?.tagName?.toLowerCase() || "";
    }
    if (el.id && !el.id.match(/^\d/)) return `#${el.id}`;
    const classes = Array.from(el.classList).filter(c =>
      !c.match(/^(is-|has-|js-)/) && !c.match(/[a-f0-9]{6,}$/i) && c.length > 1
    );
    if (classes.length > 0) return `.${classes.join(".")}`;
    const tag = el.tagName.toLowerCase();
    const parent = el.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter(c => c.tagName === el.tagName);
      if (siblings.length > 1) {
        return `${tag}:nth-of-type(${siblings.indexOf(el) + 1})`;
      }
    }
    return tag;
  }

  function getElementHtml(el) {
    // Retourne juste la balise ouvrante (sans le contenu)
    const tag = el.tagName.toLowerCase();
    let attrs = "";
    for (const a of el.attributes) {
      let val = a.value;
      if (val.length > 80) val = val.slice(0, 80) + "…";
      attrs += ` ${a.name}="${val}"`;
    }
    return `<${tag}${attrs}>`;
  }

  // ============================================================
  // FRAMEWORK DETECTION
  // ============================================================
  function detectFramework() {
    if (window.__NEXT_DATA__ || document.querySelector("#__next")) return "Next.js";
    if (window.React || document.querySelector("[data-reactroot], [data-reactid]")) return "React";
    if (window.__NUXT__ || document.querySelector("#__nuxt")) return "Nuxt";
    if (window.Vue || document.querySelector("[data-v-app]") ||
        Array.from(document.querySelectorAll("*")).slice(0, 200).some(el =>
          Array.from(el.attributes).some(a => a.name.startsWith("data-v-"))
        )) return "Vue";
    if (window.ng || document.querySelector("[ng-version]")) return "Angular";
    if (document.querySelector("[class*='svelte-']")) return "Svelte";
    return null;
  }

  // ============================================================
  // PICKER MODE
  // ============================================================
  let pickerActive = false;
  let lastHoverPath = null;
  let hoverThrottleTimer = null;

  function onPickerMove(e) {
    const t = e.target;
    if (!t || t.id === "cpb-overlay") return;
    highlightRect(t.getBoundingClientRect());

    const path = getPathForElement(t);
    if (path !== lastHoverPath) {
      lastHoverPath = path;
      if (!hoverThrottleTimer) {
        hoverThrottleTimer = setTimeout(() => {
          hoverThrottleTimer = null;
          chrome.runtime.sendMessage({
            target: "sidebar",
            type: "PICKER_HOVER",
            data: { path: lastHoverPath }
          });
        }, 50);
      }
    }
  }

  function onPickerClick(e) {
    const t = e.target;
    if (!t || t.id === "cpb-overlay") return;
    e.preventDefault();
    e.stopPropagation();
    stopPicker();
    const path = getPathForElement(t);
    const selector = getSelector(t);
    const props = getComputedProps(t);
    const html = getElementHtml(t);
    chrome.runtime.sendMessage({
      target: "sidebar",
      type: "ELEMENT_PICKED",
      data: { path, selector, props, html }
    });
  }

  function startPicker() {
    pickerActive = true;
    ensureOverlay();
    document.addEventListener("mousemove", onPickerMove, true);
    document.addEventListener("click", onPickerClick, true);
    document.body.style.cursor = "crosshair";
  }

  function stopPicker() {
    pickerActive = false;
    hideOverlay();
    document.removeEventListener("mousemove", onPickerMove, true);
    document.removeEventListener("click", onPickerClick, true);
    document.body.style.cursor = "";
  }

  // ============================================================
  // MESSAGE HANDLER
  // ============================================================
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    switch (msg.type) {
      case "START_PICKER":
        startPicker();
        sendResponse({ ok: true });
        break;

      case "STOP_PICKER":
        stopPicker();
        sendResponse({ ok: true });
        break;

      case "GET_DOM_TREE": {
        const root = document.querySelector("body") || document.documentElement;
        const tree = buildDomTree(root);
        sendResponse({ tree });
        break;
      }

      case "GET_ELEMENT_INFO": {
        const el = getElementByPath(msg.path);
        if (!el) { sendResponse({ error: "not found" }); break; }
        const selector = getSelector(el);
        const props = getComputedProps(el);
        const html = getElementHtml(el);
        sendResponse({ path: msg.path, selector, props, html });
        break;
      }

      case "HIGHLIGHT_ELEMENT": {
        const el = getElementByPath(msg.path);
        if (el) highlightRect(el.getBoundingClientRect());
        else hideOverlay();
        sendResponse({ ok: true });
        break;
      }

      case "HIDE_HIGHLIGHT":
        hideOverlay();
        sendResponse({ ok: true });
        break;

      case "APPLY_STYLE": {
        const el = getElementByPath(msg.path);
        if (el) {
          el.style.setProperty(msg.prop, msg.value);
          sendResponse({ ok: true, computed: getComputedStyle(el).getPropertyValue(msg.prop).trim() });
        } else {
          sendResponse({ error: "not found" });
        }
        break;
      }

      case "RESET_STYLE": {
        const el = getElementByPath(msg.path);
        if (el) {
          el.style.removeProperty(msg.prop);
          sendResponse({ ok: true, computed: getComputedStyle(el).getPropertyValue(msg.prop).trim() });
        } else {
          sendResponse({ error: "not found" });
        }
        break;
      }

      case "SET_TEXT_CONTENT": {
        const el = getElementByPath(msg.path);
        if (el) {
          el.textContent = msg.text;
          sendResponse({ ok: true });
        } else {
          sendResponse({ error: "not found" });
        }
        break;
      }

      case "GET_FRAMEWORK":
        sendResponse({ framework: detectFramework() });
        break;

      case "GET_PAGE_URL":
        sendResponse({ url: location.href });
        break;

      default:
        sendResponse({ error: "unknown message type" });
    }
    return true; // async
  });
})();
