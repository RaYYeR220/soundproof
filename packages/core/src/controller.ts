import { Floor } from './floor.ts';
import type { IrisSession } from './iris.ts';
import type { IrisEvent } from './iris-events.ts';
import type { FromPage, Port, ToPage, Via } from './protocol.ts';
import type { EndReason } from './reasons.ts';
import { blank, reduce, type Turn, type TurnEvent } from './turn.ts';

/** Plain words on purpose: speech recognisers turned "signing" into "scything". */
export const WAITING_LINE = "One moment please, I'm not done yet.";

export interface ControllerOptions {
  port: Port;
  connect(): IrisSession;
  /** Text to speech, for sites that take a microphone. */
  say(text: string): Promise<ArrayBuffer>;
  /** Sends a correction back to Sign-Speak. Only called while the person has that switched on. */
  feedback?(segmentId: string, correction: string): void;
  waitingLine?: string;
  /** Camera frames a second. */
  fps?: number;
}

export interface ControllerState {
  turn: Turn;
  call: 'off' | 'connecting' | 'waiting' | 'ready' | 'ended';
  position: number | null;
  reason: EndReason | null;
  site: { url: string; title: string; midCall: boolean } | null;
  via: Via | null;
  mode: 'check' | 'flow';
  avatar: boolean;
  avatarSigning: boolean;
  /** Frames are being read right now. */
  reading: boolean;
  /** The person started this turn with the button, so resting hands don't end it. */
  manual: boolean;
  /** Since when the site has been kept waiting, for the on-screen note. */
  heldSince: number | null;
  /** Flow mode: when the finished turn goes out unless it is stopped. */
  sendAt: number | null;
  /** The voice for the microphone could not be made. */
  voiceFailed: boolean;
  /** Too little video gets through for hands to be readable. */
  weakLink: boolean;
}

const IDLE_MS = 120_000;
const MAX_CALL_MS = 8 * 60_000;
const FLOW_DELAY_MS = 2_500;
/** Most calls are up in five seconds. One that takes this long is stuck. */
const CONNECT_MS = 14_000;
/** A reading that never comes back must not leave the person waiting. */
const RESULT_MS = 15_000;
/** In our tests nothing at all was read at 80 kbit/s, and nearly everything at 1,500. */
const WEAK_KBPS = 250;
/** Signing is detected 0.5 to 1.5 seconds after it starts. This much is read back from the buffer. */
const DETECT_LAG_MS = 1_500;

export class Controller {
  state: ControllerState = {
    turn: blank(), call: 'off', position: null, reason: null, site: null, via: null, mode: 'check',
    avatar: false, avatarSigning: false, reading: false, manual: false, heldSince: null, sendAt: null, voiceFailed: false,
    weakLink: false,
  };
  /** Whether voice agents are asked to wait while the person signs, checks or reads. */
  askToWait = true;
  /** The person is correcting the text. Hands on a keyboard are not signing. */
  typing = false;
  /** Off by default: corrections leave the machine. */
  shareCorrections = false;

  #o: ControllerOptions;
  #subs = new Set<() => void>();
  #iris: IrisSession | undefined;
  #floor: Floor;
  #line: string;
  #lineAudio: Promise<ArrayBuffer> | undefined;
  #stopPort: () => void;
  #timer: ReturnType<typeof setInterval>;
  #n = 0;
  #turnId = 0;
  #startedAt = 0;
  #activeAt = 0;
  #stoppedAt = 0;
  #resultBy: number | null = null;
  #beginWhenReady = false;
  /** The waiting line the site is hearing right now. */
  #lineId: string | null = null;
  /**
   * Until when the agent may still be answering our waiting line. Whatever is said before that is heard as
   * part of the line: a real agent told somebody to take their time and never took in what they asked.
   */
  #lineAnswerBy: number | null = null;
  /** Hands went up at this moment and have not come down. */
  #handsUp: number | null = null;
  /** A reading the person threw away before it had a name. Its result is still on the way. */
  #unwanted: number | null = null;
  /** Until when the site has to have taken the text. */
  #sayingBy: number | null = null;
  #weakFor = 0;
  /** What the site is listening with. Some open the microphone only to draw a level meter next to their recogniser. */
  #ears = new Set<Via>();
  #talks = false;
  /** A call that never came up is tried once more before anybody is bothered. */
  #secondTry = false;

  constructor(o: ControllerOptions) {
    this.#o = o;
    this.#line = o.waitingLine ?? WAITING_LINE;
    this.#floor = new Floor({ quietMs: 5_000, maxPerTurn: 5, line: this.#line });
    this.#stopPort = o.port.listen((m: FromPage) => this.#fromPage(m));
    this.#timer = setInterval(() => this.#tick(), 200);
  }

  subscribe(cb: () => void): () => void {
    this.#subs.add(cb);
    return () => void this.#subs.delete(cb);
  }

  get avatarStream(): MediaStream | null {
    return this.#iris?.avatarStream ?? null;
  }

  /** Opens the call to Sign-Speak and arms the page. */
  start() {
    if (this.#open()) return;
    this.#secondTry = false;
    this.#connect();
  }

  #connect() {
    this.#startedAt = this.#activeAt = Date.now();
    this.#set({ call: 'connecting', reason: null, position: null });
    const iris = (this.#iris = this.#o.connect());
    iris.on((e) => this.#iris === iris && this.#fromIris(e));
    this.#post({ t: 'arm', on: true });
  }

  /** The person says they are about to sign. Works while the call is still being set up. */
  begin() {
    this.#begin(0);
  }

  #begin(preroll: number, manual = true) {
    if (this.state.call !== 'ready') {
      this.#beginWhenReady = true;
      return this.start();
    }
    if (this.state.reading || this.state.turn.phase === 'saying') return;
    this.#resultBy = null;
    this.#hush();
    this.#iris!.start(preroll);
    this.#set({ reading: true, manual, sendAt: null });
    this.#apply({ t: 'signing' });
    this.#post({ t: 'activity', signing: true });
  }

  /** The person says they are done signing. The result follows. */
  finish() {
    this.#beginWhenReady = false;
    if (!this.state.reading) return;
    this.#iris!.stop();
    this.#stoppedAt = Date.now();
    this.#resultBy = Date.now() + RESULT_MS;
    this.#set({ reading: false });
    this.#apply({ t: 'idle' });
  }

  /** Changes the English of one phrase. */
  edit(at: number, text: string) {
    this.#set({ sendAt: null });
    this.#apply({ t: 'edit', at, text });
  }

  remove(at: number) {
    this.#set({ sendAt: null });
    this.#apply({ t: 'remove', at });
    if (this.state.turn.phase === 'ready') this.#post({ t: 'activity', signing: false });
  }

  /** Signs one phrase again and leaves the others alone. */
  redo(at: number) {
    this.#apply({ t: 'redo', at });
    if (this.state.turn.redo !== null) this.begin();
  }

  /** Drops the turn, whether it is still being signed or already read. */
  again() {
    if (this.state.reading) {
      this.#iris?.stop();
      this.#stoppedAt = Date.now();
    }
    if (this.state.reading || this.#resultBy !== null) this.#unwanted = Date.now() + RESULT_MS;
    this.#resultBy = null;
    this.#set({ reading: false, sendAt: null });
    this.#apply({ t: 'again' });
    this.#post({ t: 'activity', signing: false });
  }

  /** Flow mode: keep the turn on screen instead of sending it. */
  hold() {
    this.#set({ sendAt: null });
  }

  /** The reply has been read. */
  read() {
    this.#hush();
    this.#apply({ t: 'read' });
  }

  async send() {
    const before = this.state.turn;
    this.#apply({ t: 'send' });
    const t = this.state.turn;
    if (t === before || t.phase !== 'saying') return;
    this.#set({ sendAt: null, voiceFailed: false });
    this.#hush();
    this.#correct(t);
    const text = t.draft.trim();
    this.#turnId = ++this.#n;
    const id = `turn-${this.#turnId}`;
    try {
      const audio = this.state.via === 'microphone' ? await this.#o.say(text) : undefined;
      if (audio) await this.#gap();
      // The site may have hung up while the voice was being made.
      if (!this.state.turn.siteListening) return this.#apply({ t: 'said', ok: false });
      this.#sayingBy = Date.now() + 20_000 + text.length * 120;
      this.#post({ t: 'say', id, text, ...(audio && { audio }) });
    } catch {
      this.#set({ voiceFailed: true });
      this.#apply({ t: 'said', ok: false });
    }
  }

  setMode(mode: 'check' | 'flow') {
    this.#set({ mode, sendAt: null });
  }

  setAvatar(on: boolean) {
    this.#set({ avatar: on });
    if (this.state.call === 'ready') this.#iris!.avatar(on);
  }

  dispose() {
    clearInterval(this.#timer);
    this.#post({ t: 'arm', on: false });
    this.#stopPort();
    this.#iris?.close();
    this.#subs.clear();
  }

  /** Waits for a gap: the site has finished talking and has answered our line. Nobody waits longer than ten seconds. */
  async #gap() {
    const until = Date.now() + 10_000;
    const busy = () => this.state.turn.siteSpeaking || this.#lineId !== null || this.#lineAnswerBy !== null;
    while (busy() && Date.now() < until && this.state.turn.siteListening) await new Promise((r) => setTimeout(r, 100));
  }

  #said(ok: boolean) {
    this.#sayingBy = null;
    this.#apply({ t: 'said', ok });
    // Somebody quick is already signing the next thing. Go back to where their hands went up.
    if (this.#handsUp !== null && !this.state.reading) this.#begin(this.#frames(Date.now() - this.#handsUp + DETECT_LAG_MS, 3_000), false);
  }

  /** Camera frames in the last `ms`, but never further back than the last stop. */
  #frames(ms: number, most: number) {
    return Math.round((Math.min(ms, most, Date.now() - this.#stoppedAt) / 1000) * (this.#o.fps ?? 30));
  }

  /** Drops what the avatar signs and what it still has in line, so an old answer never runs into a new one. */
  #hush() {
    if (this.state.avatar) this.#iris?.hushAvatar();
  }

  #open() {
    return this.state.call !== 'off' && this.state.call !== 'ended';
  }

  #correct(t: Turn) {
    if (!this.shareCorrections) return;
    for (const { id, read, text } of t.phrases) if (text.trim() && text.trim() !== read) this.#o.feedback?.(id, text.trim());
  }

  #fromPage(m: FromPage) {
    switch (m.t) {
      case 'hello':
        this.#set({ site: { url: m.url, title: m.title, midCall: m.midCall } });
        // A page that reloaded has forgotten us. Whatever it was listening with is gone.
        if (m.armed === false && this.#open()) {
          this.#ears.clear();
          this.#talks = false;
          this.#apply({ t: 'site-listening', on: false });
          this.#apply({ t: 'site-speaking', on: false });
          if (this.state.turn.phase === 'saying') this.#said(false);
          this.#lineId = null;
          this.#post({ t: 'arm', on: true });
        }
        break;
      case 'listening':
        if (m.on) this.#ears.add(m.via);
        else this.#ears.delete(m.via);
        if (this.#ears.size) this.#set({ via: this.#ears.has('recognition') ? 'recognition' : 'microphone' });
        else this.#lineId = null;
        this.#apply({ t: 'site-listening', on: this.#ears.size > 0 });
        break;
      case 'said':
        if (m.id === `turn-${this.#turnId}`) this.#said(m.ok);
        if (m.id === this.#lineId) {
          this.#lineId = null;
          this.#lineAnswerBy = m.ok ? Date.now() + 5_000 : null;
        }
        this.#activeAt = Date.now();
        break;
      case 'reply':
        this.#talks = true;
        this.#apply({ t: 'reply', id: m.id, text: m.text });
        if (this.state.avatar) this.#iris?.sign(m.text);
        break;
      case 'audio':
        this.#iris?.audio(new Int16Array(m.pcm), m.rate);
        break;
      case 'speaking':
        if (m.on && !this.#talks) {
          this.#talks = true;
          if (this.state.via === 'microphone') void this.#waitingAudio().catch(() => {});
        }
        if (this.#lineAnswerBy !== null) this.#lineAnswerBy = m.on ? Date.now() + 8_000 : null;
        this.#apply({ t: 'site-speaking', on: m.on });
    }
  }

  #fromIris(e: IrisEvent) {
    switch (e.type) {
      case 'state':
        if (e.state === 'ended') {
          this.#iris = undefined;
          if (e.reason === 'network' && this.state.call === 'connecting' && !this.#secondTry) {
            this.#secondTry = true;
            this.#connect();
            return;
          }
          this.#beginWhenReady = false;
          this.#handsUp = this.#unwanted = null;
          this.#weakFor = 0;
          this.#set({ call: 'ended', reason: e.reason, reading: false, avatarSigning: false, weakLink: false });
          if (this.#resultBy || this.state.turn.phase === 'signing') this.#apply({ t: 'done', item: 'none', segments: [] });
          this.#resultBy = null;
          return;
        }
        this.#set({ call: e.state, position: e.state === 'waiting' ? (e.position ?? null) : null });
        if (e.state === 'ready') {
          // Time spent in line is not time spent idle.
          this.#startedAt = this.#activeAt = Date.now();
          // Left alone, the avatar signs everything it hears and is billed for it.
          this.#iris!.avatar(this.state.avatar);
          if (this.#beginWhenReady) this.begin();
          this.#beginWhenReady = false;
        }
        break;
      case 'activity':
        this.#activeAt = Date.now();
        if (e.signing) {
          if (this.typing) break;
          this.#handsUp = Date.now();
          this.#begin(this.#frames(DETECT_LAG_MS, DETECT_LAG_MS), false);
          break;
        }
        this.#handsUp = null;
        if (!this.state.manual) this.finish();
        break;
      case 'delta': {
        this.#activeAt = Date.now();
        if (this.#unwanted === null) this.#apply({ t: 'delta', item: e.item, segments: e.segments });
        break;
      }
      case 'done': {
        this.#activeAt = Date.now();
        if (this.#unwanted !== null) {
          this.#unwanted = null;
          break;
        }
        this.#resultBy = null;
        this.#apply({ t: 'done', item: e.item, segments: e.segments });
        const { phase, missed } = this.state.turn;
        if (this.state.mode === 'flow' && phase === 'checking' && !missed) this.#set({ sendAt: Date.now() + FLOW_DELAY_MS });
        if (phase === 'ready') this.#post({ t: 'activity', signing: false });
        break;
      }
      case 'heard':
        this.#activeAt = Date.now();
        this.#apply({ t: 'reply', id: e.id, text: e.text });
        break;
      case 'link': {
        this.#weakFor = e.limited && e.kbps < WEAK_KBPS ? this.#weakFor + 1 : 0;
        const weakLink = this.#weakFor >= 2;
        if (weakLink !== this.state.weakLink) this.#set({ weakLink });
        break;
      }
      case 'avatar':
        this.#set({ avatarSigning: e.signing });
    }
  }

  #waitingAudio(): Promise<ArrayBuffer> {
    this.#lineAudio ??= this.#o.say(this.#line).catch((e) => {
      this.#lineAudio = undefined;
      throw e;
    });
    return this.#lineAudio;
  }

  #tick() {
    const now = Date.now();
    const { turn, via, call, sendAt } = this.state;
    if (call !== 'off') {
      const line = this.#floor.tick({ phase: turn.phase, siteSpeaking: turn.siteSpeaking, siteListening: turn.siteListening, talks: this.#talks, lineOn: this.#lineId !== null, via, now });
      if (line && this.askToWait)
        void this.#waitingAudio().then(
          (audio) => {
            // The person may have sent the turn while the audio was being made.
            const p = this.state.turn.phase;
            if (p === 'saying' || p === 'ready' || this.state.via !== 'microphone' || !this.state.turn.siteListening) return;
            this.#lineId = `wait-${++this.#n}`;
            this.#post({ t: 'wait', id: this.#lineId, audio });
            this.#apply({ t: 'waited', text: line });
          },
          () => this.#set({ voiceFailed: true }),
        );
    }
    const held = turn.siteListening && !turn.siteSpeaking && (turn.phase === 'signing' || turn.phase === 'checking');
    if (held !== (this.state.heldSince !== null)) this.#set({ heldSince: held ? now : null });
    if (this.#lineAnswerBy !== null && now >= this.#lineAnswerBy) this.#lineAnswerBy = null;
    if (this.#unwanted !== null && now >= this.#unwanted) this.#unwanted = null;
    if (this.#sayingBy !== null && now >= this.#sayingBy) this.#said(false);
    if (sendAt !== null && now >= sendAt && turn.siteListening) void this.send();
    if (this.#resultBy !== null && now >= this.#resultBy) {
      this.#resultBy = null;
      this.#apply({ t: 'done', item: 'none', segments: [] });
    }
    if (this.#iris && call === 'connecting' && now - this.#startedAt > CONNECT_MS) this.#iris.close('network');
    if (this.#iris && call === 'ready') {
      if (now - this.#startedAt > MAX_CALL_MS) this.#iris.close('time');
      else if (now - this.#activeAt > IDLE_MS && !this.state.reading) this.#iris.close('idle');
    }
  }

  #post(m: ToPage) {
    // The waiting line is said many times, so its audio is copied, not handed over.
    this.#o.port.post(m);
  }

  #apply(e: TurnEvent) {
    const turn = reduce(this.state.turn, e);
    if (turn !== this.state.turn) this.#set({ turn });
  }

  #set(p: Partial<ControllerState>) {
    this.state = { ...this.state, ...p };
    for (const cb of this.#subs) cb();
  }
}
