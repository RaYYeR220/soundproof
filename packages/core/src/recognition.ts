import type { Gate } from './mic.ts';

/** Where approved text goes in, on its way to whatever recogniser the site has running. */
export interface RecognitionHub {
  /** The person started a turn, or dropped it without sending anything. */
  activity(signing: boolean): void;
  interim(text: string): void;
  /** Delivers approved text. False when the site was not listening. */
  final(text: string): boolean;
  readonly listening: boolean;
}

interface Alternative {
  transcript: string;
  confidence: number;
}
type Result = Alternative[] & { isFinal: boolean; item(i: number): Alternative };
type Results = Result[] & { item(i: number): Result };

const withItem = <T>(list: T[]) => Object.assign(list, { item: (i: number) => list[i] });
const result = (transcript: string, isFinal: boolean): Result =>
  Object.assign(withItem([{ transcript, confidence: isFinal ? 0.95 : 0.5 }]), { isFinal }) as Result;

const EVENTS = [
  'start', 'audiostart', 'soundstart', 'speechstart', 'result', 'nomatch',
  'speechend', 'soundend', 'audioend', 'error', 'end',
] as const;

/** Replaces the browser's speech recogniser with one that hears signing. */
export function installRecognition(
  w: Window & typeof globalThis,
  gate: Gate,
  on: (listening: boolean, lang: string) => void,
): { hub: RecognitionHub; uninstall(): void } {
  const g = w as any;
  const Native = g.SpeechRecognition ?? g.webkitSpeechRecognition;
  let running: Recogniser | undefined;
  let signing = false;

  class Recogniser extends w.EventTarget {
    lang = '';
    continuous = false;
    interimResults = false;
    maxAlternatives = 1;
    grammars: unknown = g.webkitSpeechGrammarList ? new g.webkitSpeechGrammarList() : null;

    #handlers: Record<string, ((e: Event) => unknown) | null> = {};
    #state: 'idle' | 'listening' | 'stopping' = 'idle';
    #speech = false;
    #finals: Result[] = [];
    #real: any;

    constructor() {
      super();
      for (const name of EVENTS) {
        this.addEventListener(name, (e) => this.#handlers[name]?.call(this, e));
        Object.defineProperty(this, `on${name}`, {
          get: () => this.#handlers[name] ?? null,
          set: (f) => (this.#handlers[name] = typeof f === 'function' ? f : null),
          enumerable: true,
        });
      }
    }

    start() {
      if (this.#state !== 'idle')
        throw new w.DOMException("Failed to execute 'start' on 'SpeechRecognition': recognition has already started.", 'InvalidStateError');
      if (!gate.active() && Native) return this.#delegate();
      const lang = this.lang || w.document.documentElement.lang || 'en-US';
      if (!/^en\b/i.test(lang)) {
        // IRIS turns ASL into English. Handing English to a French recogniser would be a lie.
        w.queueMicrotask(() => {
          this.#fire('error', { error: 'language-not-supported', message: 'Soundproof delivers English.' });
          this.#fire('end');
        });
        return;
      }
      running?.abort();
      running = this;
      this.#state = 'listening';
      this.#finals = [];
      this.#speech = false;
      this.#fire('start');
      this.#fire('audiostart');
      on(true, lang);
      this.#reported = lang;
      if (signing) this.speech(true);
    }
    #reported = '';

    /** A turn in progress is finished first: the person should not lose what they are saying. */
    stop() {
      if (this.#real) return this.#real.stop();
      if (this.#state !== 'listening') return;
      this.#state = 'stopping';
      if (!signing) this.#finish();
    }

    abort() {
      if (this.#real) return this.#real.abort();
      if (this.#state !== 'idle') this.#finish();
    }

    speech(started: boolean) {
      if (this.#speech === started) return;
      this.#speech = started;
      if (started) {
        this.#fire('soundstart');
        this.#fire('speechstart');
      } else {
        this.#fire('speechend');
        this.#fire('soundend');
      }
    }

    interim(text: string) {
      if (!this.interimResults) return;
      this.speech(true);
      this.#results([...this.#finals, result(this.#join(text), false)]);
    }

    final(text: string) {
      this.speech(true);
      this.speech(false);
      const r = result(this.#join(text), true);
      const ends = !this.continuous || this.#state === 'stopping';
      if (ends) this.#audioEnd();
      this.#finals.push(r);
      this.#results([...this.#finals]);
      if (ends) this.#finish();
    }

    /** A dropped turn has nothing to deliver. */
    dropped() {
      this.speech(false);
      if (this.#state === 'stopping') this.#finish();
    }

    // Chrome puts the space between continuous results into the later one.
    #join(text: string) {
      return this.#finals.length ? ` ${text}` : text;
    }

    #results(list: Result[]) {
      this.#fire('result', { resultIndex: this.#finals.length - (list.at(-1)!.isFinal ? 1 : 0), results: withItem(list) as Results });
    }

    #audioOver = false;
    #audioEnd() {
      if (this.#audioOver) return;
      this.#audioOver = true;
      this.#fire('audioend');
    }

    #finish() {
      if (this.#state === 'idle') return;
      this.speech(false);
      this.#audioEnd();
      this.#audioOver = false;
      this.#state = 'idle';
      if (running === this) running = undefined;
      on(false, this.#reported);
      // Sites restart from the end handler, so the state has to be clean before it fires.
      w.queueMicrotask(() => this.#fire('end'));
    }

    #delegate() {
      const real = (this.#real = new Native());
      for (const k of ['lang', 'continuous', 'interimResults', 'maxAlternatives'] as const) real[k] = this[k];
      for (const name of EVENTS)
        real.addEventListener(name, (e: any) => {
          if (name === 'end') this.#real = undefined;
          this.#fire(name, { results: e.results, resultIndex: e.resultIndex, error: e.error, message: e.message });
        });
      real.start();
    }

    #fire(type: string, props: Record<string, unknown> = {}) {
      this.dispatchEvent(Object.assign(new w.Event(type), props));
    }
  }

  const names = ['SpeechRecognition', 'webkitSpeechRecognition'];
  const before = names.map((n) => Object.getOwnPropertyDescriptor(g, n));
  for (const n of names) Object.defineProperty(g, n, { value: Recogniser, configurable: true, writable: true });

  return {
    hub: {
      activity(now) {
        signing = now;
        if (now) running?.speech(true);
        else running?.dropped();
      },
      interim: (text) => running?.interim(text),
      final(text) {
        signing = false;
        if (!running) return false;
        running.final(text);
        return true;
      },
      get listening() {
        return !!running;
      },
    },
    uninstall() {
      names.forEach((n, i) => (before[i] ? Object.defineProperty(g, n, before[i]!) : delete g[n]));
    },
  };
}
