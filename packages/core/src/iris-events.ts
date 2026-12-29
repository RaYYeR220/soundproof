import { type EndReason, reasonFor } from './reasons.ts';
import type { Segment } from './turn.ts';

export type IrisEvent =
  | { type: 'state'; state: 'connecting' | 'waiting' | 'ready'; position?: number | null }
  | { type: 'state'; state: 'ended'; reason: EndReason }
  | { type: 'activity'; signing: boolean }
  | { type: 'delta' | 'done'; item: string; segments: Segment[] }
  | { type: 'heard'; id: string; text: string }
  | { type: 'avatar'; signing: boolean }
  | { type: 'usage'; seconds: number }
  /** Video we sent, and whether the browser says the network is what holds it back. */
  | { type: 'link'; kbps: number; limited: boolean };

/**
 * A spoken item that never got its final event stays open, and whatever is said next, even much
 * later, comes in under the same id and replaces it. A gap in time tells the two apart.
 */
export function eventReader(): (d: any) => IrisEvent | null {
  let open = { item: '', id: '', end: 0 };
  return (d) => {
    const e = readEvent(d);
    if (e?.type !== 'heard') return e;
    const start = d.segments?.[0]?.start ?? 0;
    const end = d.segments?.at(-1)?.end ?? start;
    const later = e.id === open.item && start > open.end + 1;
    open = { item: e.id, id: e.id !== open.item ? e.id : later ? `${e.id}@${start}` : open.id, end };
    return { ...e, id: open.id };
  };
}

/** Turns one Sign-Speak realtime event into what the rest of the app needs to know, or nothing. */
export function readEvent(d: any): IrisEvent | null {
  switch (d.type) {
    case 'session.waiting':
      return { type: 'state', state: 'waiting', position: d.queue_position ?? null };
    case 'session.admitted':
      return { type: 'state', state: 'ready' };
    case 'session.ended':
      return { type: 'state', state: 'ended', reason: d.reason === 'hung_up' ? 'hung-up' : reasonFor(d.reason === 'expired' ? 'session_expired' : d.reason) };
    case 'error':
      return d.fatal ?? d.error?.fatal ? { type: 'state', state: 'ended', reason: reasonFor(d.error?.code ?? d.code) } : null;
    case 'sign_activity_detection.activity':
      return { type: 'activity', signing: d.state === 'signing' };
    case 'slr.transcript.delta':
    case 'slr.transcript.done': {
      const final = d.type.endsWith('done');
      const segments = (d.segments ?? []).map((s: any) => ({ id: s.id, text: s.text, status: final ? 'final' : (s.status ?? 'tentative') }));
      if (!segments.length && d.text) segments.push({ id: d.item_id, text: d.text, status: final ? 'final' : 'tentative' });
      return { type: final ? 'done' : 'delta', item: d.item_id, segments };
    }
    case 'asr.transcript.delta':
    case 'asr.transcript.done':
      return d.text?.trim() ? { type: 'heard', id: d.item_id, text: d.text.trim() } : null;
    case 'slg.render.started':
      return { type: 'avatar', signing: true };
    case 'slg.render.done':
    case 'slg.canceled':
      return { type: 'avatar', signing: false };
    case 'usage.update':
      return { type: 'usage', seconds: d.usage?.input_seconds ?? 0 };
    default:
      return null;
  }
}
