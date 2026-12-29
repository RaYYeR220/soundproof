/** Puts both halves into every frame of a tab that we are allowed into. Safe to repeat. */
export async function inject(tabId: number): Promise<void> {
  await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: ['/bridge.js'], injectImmediately: true });
  // The page half leaves no mark a site could look for, so the bridge says which frames still need it.
  const frames = await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    func: () => !!(window as { soundproofBridge?: { alone: boolean } }).soundproofBridge?.alone,
    injectImmediately: true,
  });
  const frameIds = frames.filter((f) => f.result).map((f) => f.frameId);
  if (frameIds.length) await chrome.scripting.executeScript({ target: { tabId, frameIds }, files: ['/page.js'], world: 'MAIN', injectImmediately: true });
}

/**
 * For a page that has just started to load. It can't have us yet, so nothing is asked and both halves go
 * out at once: many sites look for their recogniser in the first script they run.
 */
export async function injectEarly(tabId: number): Promise<void> {
  const common = { target: { tabId, allFrames: true }, injectImmediately: true };
  await Promise.all([
    chrome.scripting.executeScript({ ...common, files: ['/page.js'], world: 'MAIN' }),
    chrome.scripting.executeScript({ ...common, files: ['/bridge.js'] }),
  ]);
}

export const originPattern = (url: string) => `${new URL(url).origin}/*`;

export async function alwaysOn(pattern: string): Promise<boolean> {
  return chrome.permissions.contains({ origins: [pattern] });
}

/** Must run inside a click. Some sites look at the microphone while loading, so we have to be there first. */
export async function setAlways(pattern: string, on: boolean): Promise<boolean> {
  const ok = on ? await chrome.permissions.request({ origins: [pattern] }) : await chrome.permissions.remove({ origins: [pattern] });
  await syncScripts();
  return ok && on;
}

/** Makes the scripts Chrome runs at document start match the sites the person allowed. */
export async function syncScripts(): Promise<void> {
  const origins = ((await chrome.permissions.getAll()).origins ?? []).filter((o) => !o.includes('api.sign-speak.com'));
  const old = await chrome.scripting.getRegisteredContentScripts();
  if (old.length) await chrome.scripting.unregisterContentScripts({ ids: old.map((s) => s.id) });
  if (!origins.length) return;
  const common = { matches: origins, allFrames: true, runAt: 'document_start' as const };
  await chrome.scripting.registerContentScripts([
    { ...common, id: 'bridge', js: ['/bridge.js'] },
    { ...common, id: 'page', js: ['/page.js'], world: 'MAIN' },
  ]);
}
