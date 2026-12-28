import type { ControllerState, EndReason } from 'soundproof';

/** Every state in words. Colour and shape repeat it, they never replace it. */
export function headline(s: ControllerState, site: string): string {
  const { turn } = s;
  if (s.call === 'connecting') return 'Connecting';
  if (s.call === 'waiting') return s.position ? `You're number ${s.position} in line` : 'Waiting for a free line';
  if (turn.phase === 'saying') return `Sending to ${site}`;
  if (turn.phase === 'checking') return turn.siteListening ? `Check your English. ${site} is waiting` : `Check your English. ${site} isn't listening yet`;
  if (s.call === 'off') return 'Not connected';
  if (s.call === 'ended') return ENDED[s.reason ?? 'network'];
  if (turn.phase === 'signing') return !s.reading ? 'Reading your signing' : turn.siteListening ? `Signing. ${site} is waiting` : 'Signing';
  if (turn.siteSpeaking) return `${site} is speaking`;
  if (turn.missed) return "I couldn't read that. Please sign it again";
  if (s.site?.midCall && !turn.siteListening) return `${site} already has your real microphone. End its call and start it again`;
  if (!turn.siteListening && turn.log.length && turn.log.at(-1)!.who === 'you') return `Waiting for ${site} to answer`;
  if (!turn.siteListening) return `Ready. Start the call on ${site}`;
  return turn.phase === 'reading' ? `${site} answered. Sign when you like` : 'Ready. Sign when you like';
}

const ENDED: Record<EndReason, string> = {
  'hung-up': 'Disconnected',
  idle: 'Paused after two quiet minutes. Nothing was lost',
  time: 'This session reached its time limit',
  budget: 'The demo has used up its budget for today',
  'visitor-cap': "You've reached today's limit for this demo",
  busy: 'Too many people are signing right now. Try again in a minute',
  'queue-timeout': 'No line came free. Try again',
  network: 'The connection was lost. Your text is still here',
  server: "Sign-Speak couldn't continue. Try again",
};
/** Whether pressing "Continue" can help. */
export const canResume = (r: EndReason | null) => r !== 'budget' && r !== 'visitor-cap';

export function cameraProblem(e: unknown): string {
  switch ((e as DOMException)?.name) {
    case 'NotAllowedError':
      return 'The camera is blocked. Allow it from the icon in the address bar, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return "I can't find a camera on this device.";
    case 'NotReadableError':
      return 'Another app is using the camera. Close it, then try again.';
    default:
      return "The camera didn't start. Try again.";
  }
}
