// Snowcow - Background Service Worker

// Enable Side Panel to open upon clicking the extension action icon
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((error) => console.error('[Snowcow] Error setting side panel behavior:', error));

// Auto-inject content script into existing ServiceNow tabs upon extension install/reload
chrome.runtime.onInstalled.addListener(() => {
  chrome.tabs.query({ url: '*://*.service-now.com/*' }, (tabs) => {
    if (tabs) {
      for (const tab of tabs) {
        if (tab.id) {
          chrome.scripting.executeScript({
            target: { tabId: tab.id, allFrames: true },
            files: ['content.js']
          }).catch(() => {});
        }
      }
    }
  });
});

