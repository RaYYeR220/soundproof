import { type SignSpeak, Refused } from 'soundproof/server';
import { take, visitor } from './caps';
import type { Store } from './store';

export interface Deps {
  store: Store;
  api: SignSpeak;
  /** The voice agent on our own demo page. */
  agent(messages: ChatMessage[]): Promise<string>;
  /** The same agent on the microphone page: it gets sound and answers with sound. */
  hear(wav: Uint8Array<ArrayBuffer>): Promise<string>;
  voice(text: string): Promise<ArrayBuffer>;
  salt: string;
  paused: boolean;
  /** Origin of this site. */
  origin: string;
  /** Origin of the packed extension, which uses the same trial allowance. */
  extension?: string;
  now?: () => Date;
}
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

type Handler = (body: any, req: Request, allow: (kind: Parameters<typeof take>[1], by?: number) => Promise<void>, d: Deps) => Promise<Response>;

const MAX_SAY = 1_200;
/** 30 seconds of 16 kHz speech. */
const MAX_WAV = 44 + 30 * 32_000;

function conversation(body: any, allowEmpty = false): ChatMessage[] {
  const messages = Array.isArray(body?.messages) ? (body.messages as ChatMessage[]).slice(-12) : [];
  const ok = (allowEmpty || messages.length) && messages.every((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.length <= 600);
  if (!ok) throw new Refused(400, 'server', 'That is not a conversation.');
  // Asked twice in a row, the agent has two lines in a row. Models want them taking turns.
  return messages.reduce<ChatMessage[]>((all, m) => {
    const last = all.at(-1);
    if (last?.role === m.role) last.content += ` ${m.content}`;
    else all.push({ role: m.role, content: m.content });
    return all;
  }, []);
}

const handlers = {
  async session(_body, _req, allow, d) {
    await allow('session');
    return Response.json(await d.api.mint());
  },
  async say(body, _req, allow, d) {
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) throw new Refused(400, 'server', 'There is no text to say.');
    if (text.length > MAX_SAY) throw new Refused(413, 'server', `One turn can be ${MAX_SAY} characters at most.`);
    await allow('say', text.length);
    return new Response(await d.api.speak(text), { headers: { 'content-type': 'audio/mpeg' } });
  },
  async feedback(body, _req, allow, d) {
    const { segment_id: id, correction } = body ?? {};
    if (typeof id !== 'string' || !/^seg_[\w-]{4,80}$/.test(id) || typeof correction !== 'string' || !correction.trim() || correction.length > 400)
      throw new Refused(400, 'server', 'A correction needs a segment and its text.');
    await allow('feedback');
    await d.api.feedback(id, correction.trim());
    return Response.json({ ok: true }, { status: 201 });
  },
  async agent(body, _req, allow, d) {
    const messages = conversation(body);
    await allow('agent');
    return Response.json({ text: await d.agent(messages) });
  },
  async line(body, _req, allow, d) {
    const messages = conversation(body, true);
    const wav = typeof body?.wav === 'string' && body.wav.length <= MAX_WAV * 1.4 ? new Uint8Array(Buffer.from(body.wav, 'base64')) : null;
    if (!wav || wav.length <= 44 || wav.length > MAX_WAV) throw new Refused(400, 'server', 'That is not a spoken turn.');
    await allow('line');
    const heard = await d.hear(wav);
    // A cough or a chair is not a question.
    if (!/[a-z0-9]/i.test(heard)) return Response.json({ heard: '' });
    const text = await d.agent([...messages, { role: 'user', content: heard.slice(0, 600) }]);
    return Response.json({ heard, text, audio: Buffer.from(await d.voice(text)).toString('base64') });
  },
} satisfies Record<string, Handler>;

export type Route = keyof typeof handlers;

export async function handle(route: Route, req: Request, d: Deps): Promise<Response> {
  const from = req.headers.get('origin');
  const cors: Record<string, string> =
    from && from === d.extension ? { 'access-control-allow-origin': from, 'access-control-allow-headers': 'content-type', vary: 'origin' } : {};
  const reply = (r: Response) => {
    for (const [k, v] of Object.entries({ ...cors, 'cache-control': 'no-store' })) r.headers.set(k, v);
    return r;
  };
  if (req.method === 'OPTIONS') return reply(new Response(null, { status: 204 }));
  try {
    // Browsers name the page on every POST. A request that names nobody is not our page.
    if (from !== d.origin && (!from || from !== d.extension)) throw new Refused(403, 'server', 'This API only serves Soundproof.');
    if (d.paused) throw new Refused(503, 'budget', 'The live demo is paused.');
    const body = await req.json().catch(() => ({}));
    const day = (d.now?.() ?? new Date()).toISOString().slice(0, 10);
    const who = visitor(req, d.salt, day);
    return reply(await handlers[route](body, req, (kind, by) => take(d.store, kind, who, day, by), d));
  } catch (e) {
    if (e instanceof Refused) return reply(Response.json({ error: { code: e.reason, message: e.message } }, { status: e.status }));
    console.error(route, e instanceof Error ? e.message : 'failed');
    return reply(Response.json({ error: { code: 'server', message: 'Something broke on our side.' } }, { status: 500 }));
  }
}
