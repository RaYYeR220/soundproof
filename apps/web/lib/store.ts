import { neon } from '@neondatabase/serverless';

type Sql = (strings: TemplateStringsArray, ...values: any[]) => Promise<Record<string, any>[]>;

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

/** One statement, so two requests at the same moment can't both slip under a limit. */
export function postgresStore(url: string, sql: Sql = neon(url)): Store {
  return {
    async add(key, by, ttl) {
      const rows = await sql`
        with gone as (delete from counters where until < now() - interval '1 hour')
        insert into counters as c (key, n, until)
        values (${key}, ${by}, now() + make_interval(secs => ${ttl}))
        on conflict (key) do update set
          n = case when c.until > now() then c.n + excluded.n else excluded.n end,
          until = case when c.until > now() then c.until else excluded.until end
        returning n::int`;
      return rows[0]!.n as number;
    },
  };
}
