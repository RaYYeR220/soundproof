/** Everything the page and the signing panel say to each other. Works over any two-way channel. */
export interface Port {
  post(message: unknown, transfer?: Transferable[]): void;
  listen(cb: (message: any) => void): () => void;
}

export type Via = 'microphone' | 'recognition';

export type ToPage =
  /** Switches the stand-ins on or off. Off, the page behaves as if we weren't there. */
  | { t: 'arm'; on: boolean }
  | { t: 'activity'; signing: boolean }
  | { t: 'interim'; text: string }
  /** `audio` goes to the microphone; a page with its own recogniser takes the text and ignores it. */
  | { t: 'say'; id: string; text: string; audio?: ArrayBuffer }
  /** The waiting line. Sound only: it must never end up in a recogniser as if the person had said it. */
  | { t: 'wait'; id: string; audio: ArrayBuffer }
  | { t: 'hush' };

export type FromPage =
  | { t: 'hello'; url: string; title: string; armed: boolean; midCall: boolean }
  | { t: 'listening'; via: Via; on: boolean }
  | { t: 'said'; id: string; ok: boolean }
  | { t: 'reply'; id: string; text: string }
  | { t: 'audio'; pcm: ArrayBuffer; rate: number }
  | { t: 'speaking'; on: boolean };

const TAG = 'soundproof';

/** A port between a window and a frame. Both sides name the origin they expect. */
export function framePort(self: Window, other: () => Window | null, origin: string): Port {
  return {
    post: (m, transfer = []) => other()?.postMessage({ [TAG]: m }, origin, transfer),
    listen(cb) {
      const on = (e: MessageEvent) => {
        if (e.source === other() && e.origin === origin && e.data?.[TAG]) cb(e.data[TAG]);
      };
      self.addEventListener('message', on);
      return () => self.removeEventListener('message', on);
    },
  };
}

export function channelPort(p: MessagePort): Port {
  p.start();
  return {
    post: (m, transfer = []) => p.postMessage(m, transfer),
    listen(cb) {
      const on = (e: MessageEvent) => cb(e.data);
      p.addEventListener('message', on);
      return () => p.removeEventListener('message', on);
    },
  };
}
