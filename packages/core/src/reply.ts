import type { MicBus } from './bus.ts';
import { DEVICE_LABEL } from './mic.ts';

/** Listens to whatever the site says out loud, without changing what it plays. */
export interface ReplyTap {
  /** Mono 16-bit audio at 16 kHz, in 100 ms pieces, only while something is audible or just was. */
  onAudio(cb: (pcm: Int16Array, rate: number) => void): void;
  onSpeaking(cb: (speaking: boolean) => void): void;
  uninstall(): void;
}

const RATE = 16_000;
const FRAME = RATE / 10;
const LOUD = 0.006;
/** Pauses inside a sentence are shorter than this. */
const PAUSE_MS = 700;

/** Our own calls to Sign-Speak carry the avatar and echo nothing the site said. */
export const ownConnections = new WeakSet<RTCPeerConnection>();

const WORKLET = `registerProcessor('soundproof-tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${FRAME}); this.n = 0; }
  process([input]) {
    const ch = input[0];
    const len = ch ? ch.length : 128;
    for (let i = 0; i < len; i++) {
      let s = 0;
      if (ch) { for (const c of input) s += c[i]; s /= input.length; }
      this.buf[this.n++] = s;
      if (this.n === ${FRAME}) { this.port.postMessage(this.buf.slice()); this.n = 0; }
    }
    return true;
  }
});`;

export function installReplyTap(w: Window & typeof globalThis, bus: MicBus): ReplyTap {
  const native = {
    // The two overloads of connect() confuse call(); every use below passes a node.
    connect: w.AudioNode.prototype.connect as (this: AudioNode, to: AudioNode, ...rest: number[]) => AudioNode,
    play: w.HTMLMediaElement.prototype.play,
    PeerConnection: w.RTCPeerConnection,
  };
  const audio: ((pcm: Int16Array, rate: number) => void)[] = [];
  const speakingCbs: ((on: boolean) => void)[] = [];
  let ctx: AudioContext | undefined;
  let sink: Promise<AudioNode> | undefined;
  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  let speaking = false;
  let gone = false;
  const pumps = new Set<HTMLAudioElement>();

  // Everything we tap ends up in one 16 kHz context: the browser resamples between contexts for us.
  function open(): Promise<AudioNode> {
    return (sink ??= (async () => {
      ctx = new w.AudioContext({ sampleRate: RATE });
      const node = await worklet(ctx).catch(() => processor(ctx!));
      // The graph is pulled only if it ends somewhere; this end is silent.
      const mute = ctx.createGain();
      mute.gain.value = 0;
      native.connect.call(node, mute);
      native.connect.call(mute, ctx.destination);
      return node;
    })());
  }

  async function worklet(c: AudioContext): Promise<AudioNode> {
    const url = w.URL.createObjectURL(new w.Blob([WORKLET], { type: 'text/javascript' }));
    try {
      await c.audioWorklet.addModule(url);
    } finally {
      w.URL.revokeObjectURL(url);
    }
    const node = new w.AudioWorkletNode(c, 'soundproof-tap', { numberOfOutputs: 1 });
    node.port.onmessage = (e: MessageEvent<Float32Array>) => hear(e.data);
    return node;
  }

  /** Sites with a strict content policy refuse the worklet. This older node needs no script of its own. */
  function processor(c: AudioContext): AudioNode {
    const node = c.createScriptProcessor(1024, 1, 1);
    const buf = new Float32Array(FRAME);
    let n = 0;
    node.onaudioprocess = (e) => {
      for (const s of e.inputBuffer.getChannelData(0)) {
        buf[n++] = s;
        if (n === FRAME) {
          hear(buf.slice());
          n = 0;
        }
      }
    };
    return node;
  }

  function hear(frame: Float32Array) {
    if (gone) return;
    let sum = 0;
    for (const s of frame) sum += s * s;
    if (Math.sqrt(sum / frame.length) > LOUD) {
      clearTimeout(quietTimer);
      quietTimer = undefined;
      if (!speaking) set(true);
    } else if (speaking && !quietTimer) {
      quietTimer = setTimeout(() => {
        quietTimer = undefined;
        set(false);
      }, PAUSE_MS);
    }
    if (!speaking) return;
    const pcm = new Int16Array(frame.length);
    for (let i = 0; i < frame.length; i++) pcm[i] = Math.max(-1, Math.min(1, frame[i]!)) * 32_767;
    for (const cb of audio) cb(pcm, RATE);
  }

  function set(on: boolean) {
    speaking = on;
    for (const cb of speakingCbs) cb(on);
  }

  const tapped = new WeakSet<MediaStreamTrack>();
  async function tapStream(stream: MediaStream) {
    // The same track can reach us twice: from its connection and from the element that plays it.
    const fresh = stream.getAudioTracks().filter((t) => !tapped.has(t) && t.label !== DEVICE_LABEL);
    if (!fresh.length || gone) return;
    for (const t of fresh) tapped.add(t);
    stream = new w.MediaStream(fresh);
    const node = await open();
    // Chrome keeps a remote WebRTC track silent in Web Audio until some media element plays it.
    const pump = new w.Audio();
    pump.muted = true;
    pumps.add(pump);
    pump.srcObject = stream;
    void native.play.call(pump).catch(() => {});
    if (ctx!.state === 'suspended') void ctx!.resume();
    native.connect.call(ctx!.createMediaStreamSource(stream), node);
  }

  // Web Audio: whatever reaches the speakers also reaches a stream we listen to.
  const taps = new WeakMap<BaseAudioContext, MediaStreamAudioDestinationNode>();
  w.AudioNode.prototype.connect = function (this: AudioNode, to: any, ...rest: any[]) {
    const c = this.context;
    if (to === c.destination && c !== ctx && !bus.owns(c) && 'createMediaStreamDestination' in c) {
      let tap = taps.get(c);
      if (!tap) {
        tap = (c as AudioContext).createMediaStreamDestination();
        taps.set(c, tap);
        void tapStream(tap.stream);
      }
      native.connect.call(this, tap);
    }
    return native.connect.call(this, to, ...rest);
  } as AudioNode['connect'];

  // WebRTC: the way hosted voice agents answer.
  w.RTCPeerConnection = new Proxy(native.PeerConnection, {
    construct(Target, args) {
      const pc = new Target(...(args as [RTCConfiguration?]));
      pc.addEventListener('track', (e) => {
        if (e.track.kind === 'audio' && !ownConnections.has(pc)) void tapStream(new w.MediaStream([e.track]));
      });
      return pc;
    },
  });

  // Media elements that play a stream, with play() or with autoplay.
  const srcObject = Object.getOwnPropertyDescriptor(w.HTMLMediaElement.prototype, 'srcObject')!;
  Object.defineProperty(w.HTMLMediaElement.prototype, 'srcObject', {
    ...srcObject,
    set(this: HTMLMediaElement, s: MediaProvider | null) {
      srcObject.set!.call(this, s);
      if (s instanceof w.MediaStream && !pumps.has(this as HTMLAudioElement))
        this.addEventListener('playing', () => !this.muted && this.srcObject === s && void tapStream(s), { once: true });
    },
  });

  // Media elements with a file or a media source.
  const seen = new WeakSet<HTMLMediaElement>();
  w.HTMLMediaElement.prototype.play = function () {
    const started = native.play.call(this);
    if (!seen.has(this) && !this.srcObject) {
      seen.add(this);
      const capture = (this as any).captureStream as (() => MediaStream) | undefined;
      // Cross-origin media without CORS refuses to be captured. It keeps playing, we just can't read it.
      void started.then(() => capture && tapStream(capture.call(this))).catch(() => seen.delete(this));
    }
    return started;
  };

  return {
    onAudio: (cb) => void audio.push(cb),
    onSpeaking: (cb) => void speakingCbs.push(cb),
    uninstall() {
      gone = true;
      clearTimeout(quietTimer);
      w.AudioNode.prototype.connect = native.connect as AudioNode['connect'];
      w.HTMLMediaElement.prototype.play = native.play;
      Object.defineProperty(w.HTMLMediaElement.prototype, 'srcObject', srcObject);
      w.RTCPeerConnection = native.PeerConnection;
      for (const p of pumps) p.srcObject = null;
      void ctx?.close();
    },
  };
}
