import type { Segment } from './turn';

export type EndReason =
  | 'hung-up' | 'idle' | 'time' | 'budget' | 'visitor-cap' | 'busy' | 'queue-timeout' | 'network' | 'server';

export type IrisEvent =
  | { type: 'state'; state: 'connecting' | 'waiting' | 'ready'; position?: number | null }
  | { type: 'state'; state: 'ended'; reason: EndReason }
  | { type: 'activity'; signing: boolean }
  | { type: 'delta' | 'done'; item: string; segments: Segment[] }
  | { type: 'heard'; id: string; text: string }
  | { type: 'avatar'; signing: boolean }
  | { type: 'usage'; seconds: number };

const FATAL: Record<string, EndReason> = {
  insufficient_credits: 'budget',
  account_suspended: 'budget',
  quota_exceeded: 'budget',
  too_many_waiting: 'busy',
  overloaded: 'busy',
  rate_limit_exceeded: 'busy',
  waiting_timeout: 'queue-timeout',
  session_expired: 'time',
};
export const reasonFor = (code: string | undefined): EndReason => FATAL[code ?? ''] ?? 'server';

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
