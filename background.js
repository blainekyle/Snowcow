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

// Switch toolbar action icon between light-theme (black square border) and dark-theme variants
const LIGHT_ACTION_ICONS = {
  16: 'icons/icon16.png',
  32: 'icons/icon32.png',
  48: 'icons/icon48.png',
  128: 'icons/icon128.png'
};

const DARK_ACTION_ICONS = {
  16: 'icons/icon16-dark.png',
  32: 'icons/icon32-dark.png',
  48: 'icons/icon48-dark.png',
  128: 'icons/icon128-dark.png'
};

function applyActionIconForTheme(isDark) {
  if (!chrome.action || !chrome.action.setIcon) return;
  chrome.action.setIcon({ path: isDark ? DARK_ACTION_ICONS : LIGHT_ACTION_ICONS }).catch(() => {});
}

if (chrome.storage && chrome.storage.local) {
  chrome.storage.local.get(['snowcow_prefers_dark'], (res) => {
    if (res && typeof res.snowcow_prefers_dark === 'boolean') {
      applyActionIconForTheme(res.snowcow_prefers_dark);
    }
  });
}

chrome.runtime.onMessage.addListener((message) => {
  if (message && message.action === 'SYNC_COLOR_SCHEME' && typeof message.isDark === 'boolean') {
    applyActionIconForTheme(message.isDark);
    if (chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ snowcow_prefers_dark: message.isDark }).catch(() => {});
    }
  }
});
