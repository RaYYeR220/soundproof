export type Phase = 'ready' | 'signing' | 'checking' | 'saying' | 'reading';

export interface FloorInput {
  phase: Phase;
  siteSpeaking: boolean;
  siteListening: boolean;
  /** The site has said something. Search and dictation never do, and would take the line for text. */
  talks: boolean;
  /** Our own line is being said right now. */
  lineOn: boolean;
  via: 'microphone' | 'recognition' | null;
  now: number;
}

/**
 * In ASL, hands that stay up mean "I'm not done". A voice agent can't see that: it hears silence,
 * asks "Are you still there?" after about seven seconds, and may hang up. So while the person is
 * signing, checking or reading, a short line is said for them whenever the agent has waited too long.
 */
export class Floor {
  #quietSince: number | null = null;
  #said = 0;

  constructor(private readonly o: { quietMs: number; maxPerTurn: number; line: string }) {}

  /** Call often. Returns the line to say now, or null. */
  tick(i: FloorInput): string | null {
    if (i.phase === 'saying') this.#said = 0;
    // The agent's patience starts when the last word is over, whoever said it, and not when hands go up:
    // somebody who thinks for four seconds before signing has already used most of it.
    if (i.siteSpeaking || i.lineOn || i.phase === 'saying') this.#quietSince = i.now;
    else if (!i.talks || !i.siteListening || i.via !== 'microphone') this.#quietSince = null;
    else this.#quietSince ??= i.now;

    const busy = i.phase === 'signing' || i.phase === 'checking' || i.phase === 'reading';
    if (!busy || this.#quietSince === null || i.now - this.#quietSince < this.o.quietMs || this.#said >= this.o.maxPerTurn) return null;
    this.#said++;
    this.#quietSince = i.now;
    return this.o.line;
  }
}
