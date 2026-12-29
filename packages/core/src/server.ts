import { type EndReason, reasonFor } from './reasons.ts';

const API = 'https://api.sign-speak.com/v1';

/**
 * One call does all three jobs: reads signing, writes down what the site says, and signs it back.
 * The config is locked when the secret is minted, so the avatar is always in it and starts switched off.
 */
export const SESSION = {
  modalities: ['slr', 'asr', 'slg'],
  slr: {
    model: 'iris.5.glance',
    fps: 30,
    interim: { model: 'iris.5.glimpse', rate_hz: 4 },
    continuous: true,
    // The browser starts and stops recognition itself, because the person can also do it by hand.
    sign_activity_detection: { enabled: true, autotrigger: false },
  },
  // Not the avatar we use as the sample signer, so nobody has to wonder who is talking.
  // Comes out of the video as #1e7a8b, the colour of our stage, so the avatar stands on it without a box.
  slg: { avatar: 'v2-subject-3', background: 'solid', background_color: '#26828A', fps: 24 },
} as const;

export class Refused extends Error {
  constructor(readonly status: number, readonly reason: EndReason, message: string) {
    super(message);
  }
}

export interface SignSpeak {
  mint(): Promise<{ client_secret: string; ice_servers: RTCIceServer[] }>;
  speak(text: string): Promise<ArrayBuffer>;
  feedback(segmentId: string, correction: string): Promise<void>;
}

export function signSpeak(key: string, fetcher: typeof fetch = fetch): SignSpeak {
  async function post(path: string, body: unknown, ms: number) {
    let res: Response;
    try {
      res = await fetcher(API + path, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${key}`,
          'content-type': 'application/json',
          'sign-speak-beta': 'slr-continuous, sign-activity-detection',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(ms),
      });
    } catch {
      throw new Refused(504, 'network', 'Sign-Speak did not answer in time.');
    }
    if (res.ok) return res;
    const code = (await res.json().catch(() => null))?.error?.code as string | undefined;
    const reason = reasonFor(code);
    // Status and code are safe to log. The body can quote what the person said.
    console.error('sign-speak', path, res.status, code);
    throw new Refused(reason === 'budget' ? 503 : 502, reason, MESSAGES[reason] ?? 'Sign-Speak could not do this right now.');
  }
  return {
    async mint() {
      const d = await (await post('/realtime/client_secrets', { session: SESSION, expires_after_seconds: 120 }, 10_000)).json();
      return { client_secret: d.client_secret.value, ice_servers: d.ice_servers ?? [] };
    },
    speak: async (input) => (await post('/audio/speech', { input, voice: 'default-female' }, 20_000)).arrayBuffer(),
    async feedback(segment_id, correction) {
      await post('/feedback', { segment_id, correction }, 10_000);
    },
  };
}

const MESSAGES: Partial<Record<EndReason, string>> = {
  budget: 'The demo has used up its recognition budget.',
  busy: 'Too many people are using the demo right now. Try again in a minute.',
};
