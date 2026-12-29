import { createMicBus } from '../../src/bus';
import { installReplyTap, type ReplyTap } from '../../src/reply';
import { sleep, toneWav } from './audio';

const bus = createMicBus();
let tap: ReplyTap;
let peak = 0;
let speaking: boolean[] = [];

beforeEach(() => {
  peak = 0;
  speaking = [];
  tap = installReplyTap(window, bus);
  tap.onAudio((pcm) => {
    for (const s of pcm) peak = Math.max(peak, Math.abs(s));
  });
  tap.onSpeaking((on) => speaking.push(on));
});
afterEach(() => tap.uninstall());

async function tone(ctx: AudioContext, to: AudioNode, seconds = 0.4) {
  const src = ctx.createBufferSource();
  src.buffer = await ctx.decodeAudioData(toneWav(seconds));
  src.connect(to);
  src.start();
}

test('hears a site that plays through Web Audio', async () => {
  const ctx = new AudioContext();
  await tone(ctx, ctx.destination);
  await sleep(600);
  expect(peak).toBeGreaterThan(5_000);
  await ctx.close();
});

test('still hears it when the site puts a gain node in between', async () => {
  const ctx = new AudioContext();
  const gain = ctx.createGain();
  gain.connect(ctx.destination);
  await tone(ctx, gain);
  await sleep(600);
  expect(peak).toBeGreaterThan(5_000);
  await ctx.close();
});

test('hears a remote WebRTC track, the way voice agents answer', async () => {
  const ctx = new AudioContext();
  const out = ctx.createMediaStreamDestination();
  const a = new RTCPeerConnection();
  const b = new RTCPeerConnection();
  a.onicecandidate = (e) => e.candidate && b.addIceCandidate(e.candidate);
  b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate);
  a.addTrack(out.stream.getAudioTracks()[0]!, out.stream);
  await a.setLocalDescription(await a.createOffer());
  await b.setRemoteDescription(a.localDescription!);
  await b.setLocalDescription(await b.createAnswer());
  await a.setRemoteDescription(b.localDescription!);
  while (b.connectionState !== 'connected') await sleep(30);
  await tone(ctx, out, 1);
  await sleep(1300);
  expect(peak).toBeGreaterThan(3_000);
  a.close();
  b.close();
  await ctx.close();
});

test('hears an audio element, on the page or not', async () => {
  const el = new Audio(URL.createObjectURL(new Blob([toneWav(0.5)], { type: 'audio/wav' })));
  await el.play();
  await sleep(800);
  expect(peak).toBeGreaterThan(5_000);
});

test('does not hear our own speech', async () => {
  bus.track();
  await bus.play(toneWav(0.4));
  await sleep(200);
  expect(peak).toBeLessThan(50);
  expect(speaking).toEqual([]);
});

test('reports speaking once per reply, and quiet only after a real pause', async () => {
  const ctx = new AudioContext();
  await tone(ctx, ctx.destination, 0.3);
  await sleep(600);
  await tone(ctx, ctx.destination, 0.3);
  await sleep(450);
  expect(speaking).toEqual([true]);
  await sleep(900);
  expect(speaking).toEqual([true, false]);
  await ctx.close();
});

test('uninstall puts the browser functions back', () => {
  const patched = AudioNode.prototype.connect;
  tap.uninstall();
  expect(AudioNode.prototype.connect).not.toBe(patched);
  expect(AudioNode.prototype.connect.toString()).toContain('[native code]');
  expect(HTMLMediaElement.prototype.play.toString()).toContain('[native code]');
});

test('hears it on a site whose content policy refuses the worklet', async () => {
  const refuse = vi.spyOn(AudioWorklet.prototype, 'addModule').mockRejectedValue(new DOMException('blocked', 'AbortError'));
  const ctx = new AudioContext();
  await tone(ctx, ctx.destination);
  await sleep(700);
  expect(refuse).toHaveBeenCalled();
  expect(peak).toBeGreaterThan(5_000);
  refuse.mockRestore();
  await ctx.close();
});

/** ElevenLabs' widget plays its agent this way, and only sets autoplay. */
async function throughElement(label?: string) {
  const ctx = new AudioContext();
  const out = ctx.createMediaStreamDestination();
  if (label) Object.defineProperty(out.stream.getAudioTracks()[0], 'label', { value: label });
  const el = new Audio();
  el.autoplay = true;
  el.srcObject = out.stream;
  await sleep(200);
  await tone(ctx, out, 0.6);
  await sleep(900);
  el.srcObject = null;
  await ctx.close();
}

test('hears an audio element that plays a stream made in the page', async () => {
  await throughElement();
  expect(peak).toBeGreaterThan(5_000);
  expect(speaking[0]).toBe(true);
});

test('does not take the person’s own microphone for an answer', async () => {
  await throughElement('Soundproof');
  expect(peak).toBe(0);
});
