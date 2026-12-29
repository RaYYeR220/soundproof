import { hear, supportAgent, voice } from './agent';
import { type Deps, type Route, handle } from './handlers';
import { signSpeak } from 'soundproof/server';
import { postgresStore } from './store';

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

let deps: Omit<Deps, 'origin'> | undefined;
function live(): Omit<Deps, 'origin'> {
  const url = process.env.DATABASE_URL;
  if (!url && process.env.VERCEL) throw new Error('DATABASE_URL is not set');
  return {
    // On a developer's machine there is no database and nothing is counted.
    store: url ? postgresStore(url) : { add: async () => 0 },
    api: signSpeak(need('SIGN_SPEAK_API_KEY')),
    agent: (m) => supportAgent(need('VENICE_API_KEY'), m),
    hear: (wav) => hear(need('VENICE_API_KEY'), wav),
    voice: (text) => voice(need('VENICE_API_KEY'), text),
    salt: process.env.VERCEL ? need('VISITOR_SALT') : 'local',
    paused: process.env.DEMO_PAUSED === '1',
    extension: process.env.EXTENSION_ORIGIN,
  };
}

export const serve = (route: Route) => (req: Request) => {
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? '';
  const proto = req.headers.get('x-forwarded-proto') ?? 'http';
  return handle(route, req, { ...(deps ??= live()), origin: `${proto}://${host}` });
};
