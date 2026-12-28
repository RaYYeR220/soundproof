/**
 * Everything a site hears goes through one bus. Sites often ask for the microphone more than once
 * (a level meter and a recorder, say), and every stream they get has to carry the same speech.
 */
export interface MicBus {
  /** A new live track fed by the bus. */
  track(): MediaStreamTrack;
  /** Says encoded audio into every track. Resolves when it has been said or cancelled. */
  play(audio: ArrayBuffer): Promise<void>;
  /** Stops the current phrase and drops the queued ones. */
  cancel(): void;
  readonly speaking: boolean;
  /** True for the bus's own audio context, so the reply tap can ignore it. */
  owns(ctx: BaseAudioContext): boolean;
}

export function createMicBus(): MicBus {
  let ctx: AudioContext | undefined;
  let out: GainNode | undefined;
  let current: AudioBufferSourceNode | undefined;
  let queue: Promise<void> = Promise.resolve();
  let generation = 0;
  let pending = 0;

  function open(): { ctx: AudioContext; out: GainNode } {
    if (!ctx || !out) {
      ctx = new AudioContext();
      out = ctx.createGain();
      roomTone(ctx).connect(out);
    }
    // A context made before the first click starts suspended; the next request usually follows one.
    if (ctx.state === 'suspended') void ctx.resume();
    return { ctx, out };
  }

  async function say(audio: ArrayBuffer, mine: number) {
    if (mine !== generation) return;
    const { ctx, out } = open();
    // decodeAudioData takes the buffer away from its owner, so give it a copy.
    const buffer = await ctx.decodeAudioData(audio.slice(0));
    if (mine !== generation) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(out);
    current = src;
    await new Promise<void>((done) => {
      src.onended = () => done();
      src.start();
    });
    if (current === src) current = undefined;
  }

  return {
    track() {
      const { ctx, out } = open();
      const dest = ctx.createMediaStreamDestination();
      out.connect(dest);
      return dest.stream.getAudioTracks()[0]!;
    },
    play(audio) {
      const mine = generation;
      pending++;
      const turn = queue.then(() => say(audio, mine)).finally(() => pending--);
      queue = turn.catch(() => {});
      return turn;
    },
    cancel() {
      generation++;
      current?.stop();
    },
    get speaking() {
      return pending > 0;
    },
    owns: (c) => c === ctx,
  };
}

/**
 * A destination with no source sends no packets at all over WebRTC, and some agents read that as a
 * dead line. A real microphone is never perfectly silent, so neither is this one (about -86 dBFS).
 */
export function roomTone(ctx: AudioContext): AudioNode {
  const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * 0.00008;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.start();
  return src;
}
