// Snowcow - Background Service Worker

// Enable Side Panel to open upon clicking the extension action icon
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error('[Snowcow] Error setting side panel behavior:', error));

// Inject content bridge into any already-open ServiceNow tabs (on install, hot-reload, or session restore)
function injectBridgeIntoOpenServiceNowTabs() {
  chrome.tabs.query({ url: '*://*.service-now.com/*' }, (tabs) => {
    if (!tabs) return;
    for (const tab of tabs) {
      if (tab.id) {
        chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          files: ['html-sanitizer.js', 'content.js']
        }).catch(() => {});
      }
    }
  });
}

chrome.runtime.onInstalled.addListener(injectBridgeIntoOpenServiceNowTabs);
chrome.runtime.onStartup.addListener(injectBridgeIntoOpenServiceNowTabs);
