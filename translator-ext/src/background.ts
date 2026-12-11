// Opens the side panel on toolbar-icon click (Chrome needs the behavior set
// once per service-worker start).
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => console.warn("sidePanel behavior failed:", e));
