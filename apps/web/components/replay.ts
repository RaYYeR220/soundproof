/** Recorded turns for the first screen, and what the screen shows at any moment of one. */
export interface Recorded {
  button: string;
  clip: string;
  /** Seconds into the clip: where we start, where the hands rest, when the English was final. */
  from: number;
  stop: number;
  final: number;
  reads: [at: number, text: string][];
  /** The waiting line: Soundproof says it by itself, nobody approves anything. */
  auto?: boolean;
  /** Seconds the site took to answer. */
  wait: number;
  answer: string;
  signed: string;
  long: number;
  source: string;
}

const OWN = 'Our own demo page. It knows nothing about signing.';

export const TURNS: Recorded[] = [
  {
    button: 'Ask for a technician', clip: 'tech', from: 3.2, stop: 5.09, final: 5.35, wait: 1,
    reads: [
      [4.17, 'Can you send one of the tickets?'],
      [4.93, 'Can you send a technician tomorrow?'],
      [5.01, 'Can you send a technician tomorrow morning?'],
    ],
    answer: 'We have availability tomorrow between 9 and 11 or between 14 and 16. Which time slot would you prefer?',
    signed: 'answer-slots', long: 7.3, source: OWN,
  },
  {
    button: 'Say thank you', clip: 'thanks', from: 2, stop: 3.76, final: 4.01, wait: 1,
    reads: [[3.68, 'Thank you for your help!'], [4.01, 'Thank you for your help.']],
    answer: "You're welcome. Is there anything else I can assist you with today?",
    signed: 'answer-welcome', long: 3.92, source: OWN,
  },
  {
    button: 'Take your time', clip: 'stopped', from: 2.6, stop: 4.6, final: 3.4, wait: 2, auto: true,
    reads: [[3.4, "One moment please, I'm not done yet."]],
    answer: 'Take your time, I am right here when you are ready.',
    signed: 'answer-patience', long: 2.72, source: 'A stock ElevenLabs voice agent.',
  },
];

export const times = (u: Recorded) => {
  const locked = u.final - u.from;
  const sent = locked + (u.auto ? 0 : 0.5);
  const text = sent + u.wait;
  const sign = text + 0.7;
  return { locked, sent, text, sign, end: sign + u.long + 2.6 };
};

export interface View {
  who: string;
  mark: string;
  said: string;
  sure: boolean;
  heard: boolean;
  /** 0 to 1: how far the sentence has travelled to the site. */
  sentBy: number;
  site: string;
  answer: string;
  /** Which recorded answer is on screen, being signed or just finished. */
  signing: number | null;
}

/** `before` is the turn whose answer is still up while the next phrase starts. */
export function view(turn: number, before: number | null, t: number): View {
  const u = TURNS[turn]!;
  const at = times(u);
  const read = u.reads.findLast(([s]) => t >= s - u.from);
  const kept = !read && before !== null;
  const sure = t >= at.locked;
  return {
    who: u.auto ? 'Soundproof says it for you' : 'You signed',
    mark: u.auto ? 'You have not finished' : !read ? 'Signing now' : !sure ? 'First guess, still reading' : t < at.sent ? 'Check it before it goes' : 'You approved the English',
    said: read?.[1] ?? '',
    sure,
    heard: t >= at.sent + 0.8,
    sentBy: Math.max(0, Math.min(1, (t - at.sent) / 0.8)),
    site: kept ? 'Northwind answered' : t >= at.text ? 'Northwind answers' : 'Northwind',
    answer: kept ? TURNS[before]!.answer : t >= at.text ? u.answer : 'Listening',
    signing: kept ? before : t >= at.sign ? turn : null,
  };
}
