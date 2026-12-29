import { createHash } from 'node:crypto';
import { Refused } from 'soundproof/server';
import type { Store } from './store';

const DAY = 86_400;

/** Per visitor a day, and for everybody a day. The key's own credit budget is the last line. */
export const LIMITS = {
  /**
   * A whole office can share one address, so a visitor gets more than one person needs. A session is
   * eight minutes at most and usually well under one credit.
   */
  session: { visitor: 40, everyone: Number(process.env.SESSIONS_PER_DAY ?? 60) },
  /** Characters turned into speech. */
  say: { visitor: 8_000, everyone: 60_000 },
  agent: { visitor: 80, everyone: 3_000 },
  /** Spoken turns with the microphone page. */
  line: { visitor: 80, everyone: 1_500 },
  feedback: { visitor: 40, everyone: 1_000 },
} as const;

/** The address is hashed with a secret and the date, so a counter can't be traced back or joined across days. */
export function visitor(req: Request, salt: string, day: string): string {
  const ip = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  return createHash('sha256').update(`${salt}|${day}|${ip}`).digest('hex').slice(0, 20);
}

export async function take(store: Store, kind: keyof typeof LIMITS, who: string, day: string, by = 1): Promise<void> {
  const limit = LIMITS[kind];
  // Without counters there are no limits, and without limits one visitor could spend everything.
  const count = (name: string) =>
    store.add(`${kind}:${day}:${name}`, by, DAY).catch(() => {
      throw new Refused(503, 'server', 'The demo can’t count its usage right now, so it is paused.');
    });
  // One after the other: a visitor who is over their own limit must not use up everybody's.
  const mine = await count(who);
  if (mine > limit.visitor) throw new Refused(429, 'visitor-cap', 'You have reached today’s limit for this demo. It resets at midnight UTC.');
  if ((await count('all')) > limit.everyone) throw new Refused(503, 'budget', 'The demo has reached its limit for today. It resets at midnight UTC.');
}
