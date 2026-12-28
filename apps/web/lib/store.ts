/** Counters that expire. Nothing a person signed or said is ever put in here. */
export interface Store {
  /** Adds to a counter and returns the new total. The counter disappears after `ttl` seconds. */
  add(key: string, by: number, ttl: number): Promise<number>;
}

export function memoryStore(now: () => number = Date.now): Store {
  const m = new Map<string, { n: number; until: number }>();
  return {
    async add(key, by, ttl) {
      const old = m.get(key);
      const e = old && old.until > now() ? old : { n: 0, until: now() + ttl * 1000 };
      e.n += by;
      m.set(key, e);
      return e.n;
    },
  };
}

export function redisStore(url: string, token: string, fetcher: typeof fetch = fetch): Store {
  return {
    async add(key, by, ttl) {
      const res = await fetcher(`${url}/pipeline`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}` },
        body: JSON.stringify([['INCRBY', key, by], ['EXPIRE', key, ttl, 'NX']]),
        signal: AbortSignal.timeout(3_000),
      });
      if (!res.ok) throw new Error(`store ${res.status}`);
      return (await res.json())[0].result;
    },
  };
}
