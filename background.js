// On active le sidePanel par défaut pour chaque onglet.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Quand le panneau s'ouvre ou que l'onglet change, on s'assure que le content script est injecté.
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  injectContentScript(activeInfo.tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === "complete") {
    injectContentScript(tabId);
  }
});

async function injectContentScript(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });
  } catch (err) {
    // Page spéciale (chrome://, etc.) — rien à faire.
  }
}

// Relay les messages sidebar ↔ content script
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target === "content") {
    // Sidebar → content script
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, msg, (resp) => {
          sendResponse(resp);
        });
      }
    });
    return true; // async
  }
  if (msg.target === "sidebar") {
    // Content script → sidebar
    chrome.runtime.sendMessage(msg);
  }
});
