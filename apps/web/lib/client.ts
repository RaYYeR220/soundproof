import { type EndReason, type Mint, NoSession, recorded } from 'soundproof';

async function post(path: string, body: unknown): Promise<Response> {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new NoSession(((await res.json().catch(() => null))?.error?.code ?? 'server') as EndReason);
  return res;
}

export const mint = async (): Promise<Mint> => (await post('/api/session', {})).json();
export const say = recorded('/waiting-line.mp3', async (text) => (await post('/api/say', { text })).arrayBuffer());
export const feedback = (segment_id: string, correction: string) =>
  void post('/api/feedback', { segment_id, correction }).catch(() => {});
