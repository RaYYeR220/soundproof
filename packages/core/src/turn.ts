import type { Phase } from './floor.ts';
import { isJunk } from './junk.ts';

export interface Segment {
  id: string;
  text: string;
  status: 'tentative' | 'finalizing' | 'final';
}

export type Entry = { who: 'you' | 'soundproof'; text: string } | { who: 'site'; text: string; id: string };

export interface Turn {
  phase: Phase;
  /** Live English that is locked, and live English that may still change. Neither can be sent. */
  settled: string;
  live: string;
  /** English of the finished turn, as read or as corrected. The only text that can be sent. */
  draft: string;
  edited: boolean;
  /** What was read, before any correction. */
  segments: Segment[];
  /** The last thing signed could not be read. */
  missed: boolean;
  siteListening: boolean;
  siteSpeaking: boolean;
  log: Entry[];
  /** Recognition items that belong to a turn the person dropped. */
  dropped: string[];
  item: string | null;
}

export type TurnEvent =
  | { t: 'signing' }
  | { t: 'idle' }
  | { t: 'delta'; item: string; segments: Segment[] }
  | { t: 'done'; item: string; segments: Segment[] }
  | { t: 'edit'; text: string }
  | { t: 'again' }
  | { t: 'send' }
  | { t: 'said'; ok: boolean }
  | { t: 'read' }
  | { t: 'waited'; text: string }
  | { t: 'site-listening'; on: boolean }
  | { t: 'site-speaking'; on: boolean }
  | { t: 'reply'; id: string; text: string };

export const blank = (): Turn => ({
  phase: 'ready', settled: '', live: '', draft: '', edited: false, segments: [], missed: false,
  siteListening: false, siteSpeaking: false, log: [], dropped: [], item: null,
});

const join = (parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).join(' ');
const texts = (s: Segment[]) => join(s.map((x) => x.text));
const cleared = { draft: '', edited: false, segments: [], settled: '', live: '', item: null } satisfies Partial<Turn>;

export function reduce(t: Turn, e: TurnEvent): Turn {
  switch (e.t) {
    case 'signing':
      return t.phase === 'saying' ? t : { ...t, phase: 'signing', missed: false };
    case 'idle':
      return t;
    case 'delta': {
      if (t.dropped.includes(e.item) || t.phase !== 'signing') return t;
      const good = e.segments.filter((s) => !isJunk(s.text));
      return {
        ...t,
        item: e.item,
        settled: texts(good.filter((s) => s.status === 'final')),
        live: texts(good.filter((s) => s.status !== 'final')),
      };
    }
    case 'done': {
      if (t.dropped.includes(e.item) || t.phase === 'saying') return t;
      const good = e.segments.filter((s) => !isJunk(s.text));
      const draft = join([t.draft, texts(good)]);
      return {
        ...t,
        phase: draft ? 'checking' : 'ready',
        draft,
        segments: [...t.segments, ...good],
        missed: good.length === 0,
        settled: '',
        live: '',
        item: null,
      };
    }
    case 'edit':
      return t.phase === 'checking' ? { ...t, draft: e.text, edited: true } : t;
    case 'again':
      return { ...t, ...cleared, phase: 'ready', missed: false, dropped: t.item ? [...t.dropped, t.item] : t.dropped };
    case 'send':
      return t.phase === 'checking' && t.siteListening && t.draft.trim() ? { ...t, phase: 'saying' } : t;
    case 'said':
      if (t.phase !== 'saying') return t;
      if (!e.ok) return { ...t, phase: 'checking' };
      return { ...t, ...cleared, phase: 'ready', log: [...t.log, { who: 'you', text: t.draft.trim() }] };
    case 'read':
      return t.phase === 'reading' ? { ...t, phase: 'ready' } : t;
    case 'waited':
      return { ...t, log: [...t.log, { who: 'soundproof', text: e.text }] };
    case 'site-listening':
      return { ...t, siteListening: e.on };
    case 'site-speaking': {
      const replied = t.log.at(-1)?.who === 'site';
      return { ...t, siteSpeaking: e.on, phase: !e.on && replied && t.phase === 'ready' ? 'reading' : t.phase };
    }
    case 'reply': {
      const at = t.log.findIndex((x) => x.who === 'site' && x.id === e.id);
      const entry: Entry = { who: 'site', text: e.text, id: e.id };
      // The words can land after the voice stops, or with no voice at all when the site hands over text.
      const reading = at < 0 && !t.siteSpeaking && t.phase === 'ready';
      return { ...t, phase: reading ? 'reading' : t.phase, log: at < 0 ? [...t.log, entry] : t.log.with(at, entry) };
    }
  }
}
