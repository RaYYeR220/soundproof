import { settings } from '../lib/account';
import { syncScripts } from '../lib/inject';

export default defineBackground(() => {
  chrome.runtime.onInstalled.addListener(async ({ reason }) => {
    await syncScripts();
    if (reason === 'install') await chrome.tabs.create({ url: chrome.runtime.getURL('/welcome.html') });
  });
  // Someone can take a site back in Chrome's own settings.
  chrome.permissions.onRemoved.addListener(() => void syncScripts());

  chrome.action.onClicked.addListener((tab) => {
    if (tab.id === undefined) return;
    // The site is part of the address: a click on another site in the same tab opens a fresh panel for it.
    const site = tab.url && /^https?:/.test(tab.url) ? new URL(tab.url).origin : '';
    // Both calls have to happen inside the click, so nothing is awaited before open().
    void chrome.sidePanel.setOptions({ tabId: tab.id, path: `panel.html?tab=${tab.id}&site=${encodeURIComponent(site)}`, enabled: true });
    void chrome.sidePanel.open({ tabId: tab.id });
    void settings.get().then((s) => {
      if (!s.consent) void chrome.tabs.create({ url: chrome.runtime.getURL('/welcome.html') });
    });
  });
});
