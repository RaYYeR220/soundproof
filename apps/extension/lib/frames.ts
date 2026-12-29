import type { FromPage, Port, ToPage } from 'soundproof';
import { pack, unpack } from './wire';

/** What we use of chrome.runtime.Port. */
export interface FrameLink {
  frameId: number;
  post(m: unknown): void;
  onMessage(cb: (m: any) => void): void;
  onClose(cb: () => void): void;
}

/**
 * A tab is one site to the person and many frames to the browser: the voice widget usually lives in
 * its own. This joins them into the single port the controller talks to.
 */
export function framesPort(): { port: Port; add(link: FrameLink): void; count(): number } {
  const links = new Map<number, FrameLink>();
  const subs = new Set<(m: FromPage) => void>();
  let armed = false;
  /** The frame that is listening now, or was last. Approved text goes there and nowhere else. */
  let active: number | undefined;
  let speaking: number | undefined;
  /** Text on its way into a frame. If the frame goes away, nobody heard it. */
  const pending = new Map<string, number>();
  const emit = (m: FromPage) => subs.forEach((cb) => cb(m));

  function receive(id: number, raw: any) {
    const m = unpack(raw) as FromPage;
    switch (m.t) {
      case 'hello':
        if (!m.armed && armed) links.get(id)!.post({ t: 'arm', on: true });
        // An ad frame has no say in what the site is called. A microphone in use matters anywhere.
        if (id === 0 || m.midCall) emit({ ...m, armed: true });
        return;
      case 'listening':
        if (m.on) active = id;
        else if (active !== id) return;
        break;
      case 'speaking':
        if (m.on) speaking = id;
        else if (speaking !== id) return;
        break;
      case 'said':
        pending.delete(m.id);
        break;
      case 'reply':
        return emit({ ...m, id: `${id}-${m.id}` });
    }
    emit(m);
  }

  return {
    count: () => links.size,
    add(link) {
      const { frameId: id } = link;
      links.set(id, link);
      link.onMessage((m) => links.get(id) === link && receive(id, m));
      link.onClose(() => {
        // The frame may have reloaded already, and its new link is not this one.
        if (links.get(id) !== link) return;
        links.delete(id);
        if (active === id) {
          active = undefined;
          emit({ t: 'listening', via: 'recognition', on: false });
          emit({ t: 'listening', via: 'microphone', on: false });
        }
        for (const [say, frame] of pending)
          if (frame === id) {
            pending.delete(say);
            emit({ t: 'said', id: say, ok: false });
          }
        if (speaking === id) {
          speaking = undefined;
          emit({ t: 'speaking', on: false });
        }
      });
      link.post({ t: 'arm', on: armed });
    },
    port: {
      post(message) {
        const m = message as ToPage;
        if (m.t === 'arm') armed = m.on;
        if (m.t !== 'say' && m.t !== 'wait') return links.forEach((l) => l.post(m));
        const to = active === undefined ? undefined : links.get(active);
        if (!to) return emit({ t: 'said', id: m.id, ok: false });
        pending.set(m.id, active!);
        to.post(pack(m));
      },
      listen(cb) {
        subs.add(cb);
        return () => void subs.delete(cb);
      },
    },
  };
}
