/** Why there is no call, or no longer one. Shared by the browser and the server. */
export type EndReason =
  | 'hung-up' | 'idle' | 'time' | 'budget' | 'visitor-cap' | 'busy' | 'queue-timeout' | 'network' | 'server';

const BY_CODE: Record<string, EndReason> = {
  insufficient_credits: 'budget',
  account_suspended: 'budget',
  quota_exceeded: 'budget',
  too_many_waiting: 'busy',
  overloaded: 'busy',
  rate_limit_exceeded: 'busy',
  waiting_timeout: 'queue-timeout',
  session_expired: 'time',
};

/** Reads a Sign-Speak error code. */
export const reasonFor = (code: string | undefined): EndReason => BY_CODE[code ?? ''] ?? 'server';
