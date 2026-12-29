import { framesPort } from './frames';

/** Collects the links of every frame in one tab, and the names of frames we are not allowed into yet. */
export function watchTab(tabId: number, onFrames: (origins: string[]) => void) {
  const hub = framesPort();
  const named = new Map<number, string[]>();
  const accept = (p: chrome.runtime.Port) => {
    const frameId = p.sender?.frameId;
    if (p.name !== 'soundproof' || p.sender?.tab?.id !== tabId || frameId === undefined) return;
    p.onMessage.addListener((m) => {
      if (m.t !== 'frames') return;
      named.set(frameId, m.origins);
      onFrames([...new Set([...named.values()].flat())]);
    });
    hub.add({
      frameId,
      post: (m) => {
        try {
          p.postMessage(m);
        } catch {
          // The frame went away between two messages. Its close event does the rest.
        }
      },
      onMessage: (cb) => p.onMessage.addListener((m) => m.t !== 'frames' && cb(m)),
      onClose: (cb) =>
        p.onDisconnect.addListener(() => {
          named.delete(frameId);
          cb();
        }),
    });
  };
  chrome.runtime.onConnect.addListener(accept);
  return { hub, stop: () => chrome.runtime.onConnect.removeListener(accept) };
}
