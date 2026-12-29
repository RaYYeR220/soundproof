import { type EndReason, type Mint, NoSession, recorded } from 'soundproof';
import { Refused, signSpeak } from 'soundproof/server';

const HOME = import.meta.env.WXT_SERVER ?? 'https://soundproof-seven.vercel.app';
export const SIGN_SPEAK = 'https://api.sign-speak.com/*';
const LINE = '/waiting-line.mp3';

export interface Settings {
  consent?: boolean;
  agreedAt?: number;
  /** The person's own Sign-Speak key. Stays on this computer and goes to Sign-Speak only. */
  key?: string;
}

export const settings = {
  get: () => chrome.storage.local.get(['consent', 'key']) as Promise<Settings>,
  set: (s: Settings) => chrome.storage.local.set(s),
  forgetKey: () => chrome.storage.local.remove('key'),
};

export interface Account {
  mint(): Promise<Mint>;
  say(text: string): Promise<ArrayBuffer>;
  feedback(segmentId: string, correction: string): void;
}

/** With a key the extension talks to Sign-Speak directly. Without one it uses the small allowance on our server. */
export function account(key: string | undefined): Account {
  if (key) {
    const api = signSpeak(key);
    return {
      mint: () => api.mint().catch((e) => { throw new NoSession(e instanceof Refused ? e.reason : 'server'); }),
      say: recorded(LINE, api.speak),
      feedback: (id, text) => void api.feedback(id, text).catch(() => {}),
    };
  }
  const post = async (path: string, body: unknown) => {
    const res = await fetch(HOME + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) throw new NoSession(((await res.json().catch(() => null))?.error?.code ?? 'server') as EndReason);
    return res;
  };
  return {
    mint: async () => (await post('/api/session', {})).json(),
    say: recorded(LINE, async (text) => (await post('/api/say', { text })).arrayBuffer()),
    feedback: (segment_id, correction) => void post('/api/feedback', { segment_id, correction }).catch(() => {}),
  };
}
