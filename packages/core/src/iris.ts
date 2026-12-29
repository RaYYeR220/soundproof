import { roomTone } from './bus.ts';
import { eventReader, type IrisEvent } from './iris-events.ts';
import { type EndReason, reasonFor } from './reasons.ts';
import { ownConnections } from './reply.ts';

const API = 'https://api.sign-speak.com';
const METER_MS = 2_000;
/** Sign-Speak refuses more than 64 at once, and a laptop with a VPN easily has 75. */
const CANDIDATES = 50;

export interface Mint {
  client_secret: string;
  ice_servers: RTCIceServer[];
}

/** Thrown by `mint` when the server says why there is no session to be had. */
export class NoSession extends Error {
  constructor(readonly reason: EndReason) {
    super(reason);
  }
}

export interface IrisSession {
  on(cb: (e: IrisEvent) => void): void;
  /** Starts reading. `preroll` includes frames from just before now. */
  start(preroll?: number): void;
  stop(): void;
  /** What the site said out loud, to be written down (and signed, with the avatar on). */
  audio(pcm: Int16Array, rate: number): void;
  avatar(on: boolean): void;
  sign(text: string): void;
  hushAvatar(): void;
  readonly avatarStream: MediaStream;
  close(reason?: EndReason): void;
}

/** One realtime call: signing in, English out; the site's speech in, text and a signing avatar out. */
export function openIris(o: { mint(): Promise<Mint>; camera: MediaStream }): IrisSession {
  const listeners: ((e: IrisEvent) => void)[] = [];
  const emit = (e: IrisEvent) => listeners.forEach((cb) => cb(e));
  const avatarStream = new MediaStream();
  const ctx = new AudioContext();
  const siteAudio = ctx.createMediaStreamDestination();
  roomTone(ctx).connect(siteAudio);
  const read = eventReader();
  let playAt = 0;
  let pc: RTCPeerConnection | undefined;
  let events: RTCDataChannel | undefined;
  let call: { url: URL; secret: string } | undefined;
  let ended = false;
  let meter: ReturnType<typeof setInterval> | undefined;

  const send = (type: string, more: object = {}) => {
    if (events?.readyState === 'open') events.send(JSON.stringify({ type, event_id: crypto.randomUUID(), ...more }));
  };

  /** Only two calls fit in an account, so every one that was opened has to be closed. */
  function hangUp() {
    if (call) void fetch(call.url, { method: 'DELETE', headers: { authorization: `Bearer ${call.secret}` }, keepalive: true }).catch(() => {});
  }

  function end(reason: EndReason) {
    if (ended) return;
    ended = true;
    window.removeEventListener('pagehide', leave);
    clearInterval(meter);
    hangUp();
    pc?.close();
    void ctx.close();
    emit({ type: 'state', state: 'ended', reason });
  }

  // A closed tab that says nothing keeps its place, and only two calls fit in an account.
  const leave = () => end('hung-up');
  window.addEventListener('pagehide', leave);

  async function connect() {
    emit({ type: 'state', state: 'connecting' });
    const { client_secret: secret, ice_servers } = await o.mint();
    if (ended) return;
    // One transport for everything: a third of the addresses to try, and one thing that can fail.
    pc = new RTCPeerConnection({ iceServers: ice_servers, bundlePolicy: 'max-bundle' });
    ownConnections.add(pc);
    events = pc.createDataChannel('sign-speak-events');
    events.onmessage = (m) => {
      const e = read(JSON.parse(m.data));
      if (e?.type === 'state' && e.state === 'ended') return end(e.reason);
      if (e) emit(e);
    };
    pc.ontrack = (e) => {
      if (e.track.kind === 'video') avatarStream.addTrack(e.track);
    };
    pc.onconnectionstatechange = () => {
      if (pc!.connectionState === 'failed') end('network');
    };
    // The API reads the first media section as audio and the second as video.
    for (const t of siteAudio.stream.getAudioTracks()) pc.addTrack(t, siteAudio.stream);
    const camera = pc.addTransceiver(o.camera.getVideoTracks()[0]!, { streams: [o.camera] });
    preferH264(camera);
    void keepResolution(camera.sender);
    let before = 0;
    meter = setInterval(async () => {
      const now = await sent(camera.sender);
      if (before && !ended) emit({ type: 'link', kbps: Math.round(((now.bytes - before) * 8) / METER_MS), limited: now.limited });
      before = now.bytes;
    }, METER_MS);

    const pending: (RTCIceCandidate | null)[] = [];
    const trickle = () => {
      if (!call) return;
      const kindOf = (mid: string) => pc!.getTransceivers().find((t) => t.mid === mid)?.receiver.track.kind ?? 'audio';
      for (const body of sdpFragments(kindOf, pending.splice(0)))
        void fetch(call.url, {
          method: 'PATCH',
          headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/trickle-ice-sdpfrag' },
          body,
        }).catch(() => {});
    };
    pc.onicecandidate = ({ candidate }) => {
      pending.push(candidate);
      trickle();
    };
    await pc.setLocalDescription(await pc.createOffer());
    const res = await fetch(`${API}/v1/realtime/calls`, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/sdp' },
      body: pc.localDescription!.sdp,
    });
    if (res.status !== 201) throw new NoSession(reasonFor((await res.json().catch(() => null))?.error?.code));
    call = { url: new URL(res.headers.get('location')!, API), secret };
    // Given up while the call was being placed: it exists now, so it has to be ended now.
    if (ended) return hangUp();
    await pc.setRemoteDescription({ type: 'answer', sdp: raiseStartBitrate(await res.text()) });
    trickle();
  }

  // Let the caller attach its listener before the first event.
  queueMicrotask(() => connect().catch((e) => end(e instanceof NoSession ? e.reason : 'network')));

  return {
    on: (cb) => void listeners.push(cb),
    start: (preroll = 0) => send('slr.start', { preroll_frames: preroll }),
    stop: () => send('slr.stop'),
    audio(pcm, rate) {
      if (ended) return;
      void ctx.resume();
      const buffer = ctx.createBuffer(1, pcm.length, rate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < pcm.length; i++) data[i] = pcm[i]! / 32_768;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(siteAudio);
      // Pieces arrive a little unevenly; a short lead keeps them back to back.
      playAt = Math.max(playAt, ctx.currentTime + 0.12);
      src.start(playAt);
      playAt += buffer.duration;
    },
    avatar: (on) => send(on ? 'slg.enable' : 'slg.disable'),
    sign: (text) => send('slg.render', { text }),
    hushAvatar: () => send('slg.cancel'),
    avatarStream,
    close: (reason = 'hung-up') => end(reason),
  };
}

/** A person at rest takes almost no bandwidth, so a low number alone says nothing. */
async function sent(sender: RTCRtpSender) {
  for (const s of (await sender.getStats()).values())
    if (s.type === 'outbound-rtp') return { bytes: s.bytesSent as number, limited: s.qualityLimitationReason === 'bandwidth' };
  return { bytes: 0, limited: false };
}

/** With VP8 and a canvas source we saw whole sessions return nothing at all. H.264 never did that. */
function preferH264(t: RTCRtpTransceiver) {
  const codecs = RTCRtpReceiver.getCapabilities('video')?.codecs ?? [];
  const h264 = (c: { mimeType: string }) => c.mimeType === 'video/H264';
  if (codecs.some(h264)) t.setCodecPreferences?.([...codecs.filter(h264), ...codecs.filter((c) => !h264(c))]);
}

/** Fingers matter more than smoothness: under pressure drop frames, not pixels. */
async function keepResolution(sender: RTCRtpSender) {
  const p = sender.getParameters() as RTCRtpSendParameters & { degradationPreference?: string };
  p.degradationPreference = 'maintain-resolution';
  await sender.setParameters(p).catch(() => {});
}

/**
 * Chrome starts a call at about 300 kbit/s and climbs for half a minute. The first sentence would be
 * sent as mush, so ask it to start where a hand is legible.
 */
export function raiseStartBitrate(sdp: string): string {
  const video = new Set([...sdp.matchAll(/^a=rtpmap:(\d+) (?:H264|VP8)\//gm)].map((m) => m[1]));
  return sdp.replace(/^a=fmtp:(\d+) .*$/gm, (line, pt) =>
    video.has(pt) ? `${line};x-google-min-bitrate=600;x-google-start-bitrate=1800;x-google-max-bitrate=3500` : line,
  );
}

type Candidate = Pick<RTCIceCandidate, 'candidate' | 'sdpMid'>;

/** Network addresses the way WHIP wants them, in requests small enough for the server. */
export function sdpFragments(kindOf: (mid: string) => string, candidates: (Candidate | null)[], most = CANDIDATES): string[] {
  const real = candidates.filter((c): c is Candidate => !!c?.candidate);
  const out: string[] = [];
  for (let i = 0; i < real.length; i += most) {
    const byMid = new Map<string, string[]>();
    for (const c of real.slice(i, i + most)) byMid.set(c.sdpMid!, [...(byMid.get(c.sdpMid!) ?? []), `a=${c.candidate}`]);
    out.push([...byMid].flatMap(([mid, lines]) => [`m=${kindOf(mid)} 9 UDP/TLS/RTP/SAVPF 0`, `a=mid:${mid}`, ...lines, '']).join('\r\n'));
  }
  if (real.length < candidates.length) out.push(`${out.pop() ?? ''}a=end-of-candidates\r\n`);
  return out;
}
