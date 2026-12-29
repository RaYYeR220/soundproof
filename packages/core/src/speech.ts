import type { Gate } from './mic.ts';

/** Reading pace for the pretend utterance, so sites that wait for `end` keep their timing. */
const MS_PER_WORD = 60;

/**
 * Sites that speak through the browser hand us the reply as exact text, so nothing has to be
 * recognised. The utterance is not played: the reply is read on screen or watched in ASL.
 */
export function installSpeechTap(w: Window & typeof globalThis, gate: Gate, on: (text: string) => void, onSpeaking: (on: boolean) => void = () => {}) {
  const proto = w.SpeechSynthesis?.prototype;
  if (!proto) return () => {};
  const native = { speak: proto.speak, cancel: proto.cancel };
  const state = ['speaking', 'pending'].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)!] as const);
  const queue: SpeechSynthesisUtterance[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  const fire = (u: SpeechSynthesisUtterance, type: string, extra: object = {}) =>
    u.dispatchEvent(new w.SpeechSynthesisEvent(type, { utterance: u, ...extra } as SpeechSynthesisEventInit));

  function next() {
    const u = queue[0];
    if (!u) return;
    fire(u, 'start');
    onSpeaking(true);
    on(u.text);
    timer = setTimeout(() => {
      timer = undefined;
      queue.shift();
      if (!queue.length) onSpeaking(false);
      fire(u, 'end');
      next();
    }, 200 + u.text.split(/\s+/).length * MS_PER_WORD);
  }

  proto.speak = function (u) {
    if (!gate.active()) return native.speak.call(this, u);
    queue.push(u);
    if (queue.length === 1) w.queueMicrotask(next);
  };
  proto.cancel = function () {
    clearTimeout(timer);
    timer = undefined;
    const dropped = queue.splice(0);
    if (dropped.length) onSpeaking(false);
    for (const u of dropped)
      u.dispatchEvent(new w.SpeechSynthesisErrorEvent('error', { utterance: u, error: 'canceled' }));
    native.cancel.call(this);
  };
  for (const [k, d] of state)
    Object.defineProperty(proto, k, {
      ...d,
      get() {
        return queue.length > (k === 'pending' ? 1 : 0) || d.get!.call(this);
      },
    });

  return () => {
    clearTimeout(timer);
    proto.speak = native.speak;
    proto.cancel = native.cancel;
    for (const [k, d] of state) Object.defineProperty(proto, k, d);
  };
}
