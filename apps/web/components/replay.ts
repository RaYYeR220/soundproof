/** Recorded turns for the first screen, and what the screen shows at any moment of one. */
export interface Recorded {
  button: string;
  clip: string;
  /** Seconds into the clip: where we start, where the hands rest, when the English appears. */
  from: number;
  stop: number;
  final: number;
  /** What IRIS 5 read, word for word. */
  read: string;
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
    button: 'Ask for a technician', clip: 'tech', from: 0.9, stop: 4.5, final: 5.3, wait: 1,
    read: 'Can you send a technician tomorrow morning?',
    answer: 'We have availability tomorrow between 9 and 11 or between 14 and 16. Which time slot would you prefer?',
    signed: 'answer-slots', long: 7.2, source: OWN,
  },
  {
    button: 'Say thank you', clip: 'thanks', from: 0.9, stop: 3, final: 3.8, wait: 1,
    read: 'Thank you for your help.',
    answer: "You're welcome. Is there anything else I can assist you with today?",
    signed: 'answer-welcome', long: 4.02, source: OWN,
  },
  {
    button: 'Take your time', clip: 'stopped', from: 0.9, stop: 4, final: 2.6, wait: 2, auto: true,
    read: "One moment please, I'm not done yet.",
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
  const read = t >= at.locked;
  const kept = !read && before !== null;
  return {
    who: u.auto ? 'Soundproof says it for you' : 'You signed',
    mark: u.auto ? 'You have not finished' : t < u.stop - u.from ? 'Signing now' : !read ? 'IRIS 5 is reading' : t < at.sent ? 'Check it before it goes' : 'You approved the English',
    said: read ? u.read : '',
    heard: t >= at.sent + 0.8,
    sentBy: Math.max(0, Math.min(1, (t - at.sent) / 0.8)),
    site: kept ? 'Northwind answered' : t >= at.text ? 'Northwind answers' : 'Northwind',
    answer: kept ? TURNS[before]!.answer : t >= at.text ? u.answer : 'Listening',
    signing: kept ? before : t >= at.sign ? turn : null,
  };
}
