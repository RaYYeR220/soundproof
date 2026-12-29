const FILES = { bridge: '/bridge.js', page: '/page.js' } as const;

/** Puts the page half into every frame of a tab that we are allowed into. Safe to repeat. */
export async function inject(tabId: number): Promise<void> {
  const target = { tabId, allFrames: true };
  await chrome.scripting.executeScript({ target, files: [FILES.bridge], injectImmediately: true });
  await chrome.scripting.executeScript({ target, files: [FILES.page], world: 'MAIN', injectImmediately: true });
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
    { ...common, id: 'bridge', js: [FILES.bridge] },
    { ...common, id: 'page', js: [FILES.page], world: 'MAIN' },
  ]);
}
