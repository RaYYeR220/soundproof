import { pack, unpack } from '../lib/wire';

/** Isolated half: carries messages between the page and the panel, and can't be called by the page's code. */
export default defineUnlistedScript(() => {
  const w = window as Window & { soundproofBridge?: { alone: boolean; connect(): void } };
  if (w.soundproofBridge) return w.soundproofBridge.connect();

  const { port1: mine, port2: page } = new MessageChannel();
  let link: chrome.runtime.Port | undefined;
  mine.onmessage = (e) => link?.postMessage(pack(e.data));

  // Either half can be first. The page half says "here" when it runs and again when we call; only then
  // does it get the port, because a port can be handed over once and nobody would tell us it was missed.
  function hand() {
    window.removeEventListener('soundproof:here', hand);
    bridge.alone = false;
    window.postMessage({ soundproof: 'port' }, window.location.origin === 'null' ? '*' : window.location.origin, [page]);
  }

  /** Voice widgets often sit in a frame from another company, which needs its own permission. */
  function frames() {
    const origins = [...document.querySelectorAll<HTMLIFrameElement>('iframe[allow*="microphone"]')]
      .map((f) => (/^https?:/.test(f.src) ? new URL(f.src).origin : ''))
      .filter((o) => o && o !== window.location.origin);
    link?.postMessage({ t: 'frames', origins: [...new Set(origins)] });
  }
  let due: ReturnType<typeof setTimeout> | undefined;
  new MutationObserver(() => {
    if (link) due ??= setTimeout(() => ((due = undefined), frames()), 400);
  }).observe(document, { childList: true, subtree: true });

  function connect() {
    if (link) return;
    try {
      const l = (link = chrome.runtime.connect({ name: 'soundproof' }));
      l.onMessage.addListener((m) => mine.postMessage(unpack(m)));
      l.onDisconnect.addListener(() => {
        void chrome.runtime.lastError;
        link = undefined;
        // No panel, no stand-ins: the site gets its real microphone back.
        mine.postMessage({ t: 'arm', on: false });
      });
      frames();
    } catch {
      link = undefined;
    }
  }
  const bridge = (w.soundproofBridge = { alone: true as boolean, connect });
  window.addEventListener('soundproof:here', hand);
  window.dispatchEvent(new Event('soundproof:call'));
  connect();
});
