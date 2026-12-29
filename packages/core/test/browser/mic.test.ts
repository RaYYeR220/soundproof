import { createMicBus } from '../../src/bus';
import { installMic } from '../../src/mic';
import { loudest, sleep, toneWav } from './audio';

const md = navigator.mediaDevices;
let undo = () => {};
let heard: boolean[] = [];
let armed = true;
let bus = createMicBus();

beforeEach(() => {
  heard = [];
  armed = true;
  bus = createMicBus();
  undo = installMic(window, bus, { active: () => armed }, (on) => heard.push(on)).uninstall;
});
afterEach(() => undo());

test('two microphone requests both hear one phrase', async () => {
  const a = await md.getUserMedia({ audio: true });
  const b = await md.getUserMedia({ audio: true });
  const levels = Promise.all([loudest(a, 700), loudest(b, 700)]);
  await bus.play(toneWav());
  for (const level of await levels) expect(level).toBeGreaterThan(0.05);
});

test('stays close to silent until something is said', async () => {
  expect(await loudest(await md.getUserMedia({ audio: true }), 300)).toBeLessThan(0.001);
});

test('stopping one stream leaves the other one live', async () => {
  const a = await md.getUserMedia({ audio: true });
  const b = await md.getUserMedia({ audio: true });
  a.getTracks().forEach((t) => t.stop());
  const level = loudest(b, 700);
  await bus.play(toneWav());
  expect(await level).toBeGreaterThan(0.05);
});

test('phrases are said one after another, never on top of each other', async () => {
  await md.getUserMedia({ audio: true });
  const t0 = performance.now();
  await Promise.all([bus.play(toneWav(0.3)), bus.play(toneWav(0.3))]);
  expect(performance.now() - t0).toBeGreaterThan(550);
});

test('cancel stops the phrase and everything queued behind it', async () => {
  await md.getUserMedia({ audio: true });
  const t0 = performance.now();
  const both = Promise.all([bus.play(toneWav(3)), bus.play(toneWav(3))]);
  await sleep(150);
  expect(bus.speaking).toBe(true);
  bus.cancel();
  await both;
  expect(performance.now() - t0).toBeLessThan(1500);
  expect(bus.speaking).toBe(false);
});

test('a camera request in the same call goes to the real camera', async () => {
  const s = await md.getUserMedia({ audio: true, video: true });
  expect(s.getVideoTracks()[0]!.label).toMatch(/fake/i);
  expect(s.getAudioTracks()[0]!.label).toBe('Microphone');
});

test('a camera-only request is not touched', async () => {
  const s = await md.getUserMedia({ video: true });
  expect(s.getAudioTracks()).toHaveLength(0);
  expect(heard).toEqual([]);
});

test('a refused camera reaches the site as the browser reported it', async () => {
  await expect(
    md.getUserMedia({ audio: true, video: { deviceId: { exact: 'no-such-camera' } } }),
  ).rejects.toMatchObject({ name: 'OverconstrainedError' });
  expect(heard).toEqual([]);
});

test('switched off, the site gets the real microphone', async () => {
  armed = false;
  const s = await md.getUserMedia({ audio: true });
  expect(s.getAudioTracks()[0]!.label).not.toBe('Microphone');
  expect(heard).toEqual([]);
});

test('reports listening from the first stream to the last stopped track, clones included', async () => {
  const a = await md.getUserMedia({ audio: true });
  const b = await md.getUserMedia({ audio: true });
  const copy = b.getAudioTracks()[0]!.clone();
  expect(heard).toEqual([true]);
  a.getTracks().forEach((t) => t.stop());
  b.getTracks().forEach((t) => t.stop());
  expect(heard).toEqual([true]);
  copy.stop();
  copy.stop();
  expect(heard).toEqual([true, false]);
});

test('sites that look before they ask find a microphone and a granted permission', async () => {
  const mics = (await md.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  expect(mics[0]!.label).toBe('Microphone');
  const p = await navigator.permissions.query({ name: 'microphone' as PermissionName });
  expect(p.state).toBe('granted');
});

test('constraints meant for a real microphone do not break the site', async () => {
  const s = await md.getUserMedia({ audio: { echoCancellation: true, deviceId: { exact: 'soundproof' } } });
  await s.getAudioTracks()[0]!.applyConstraints({ noiseSuppression: true });
});

test('the old callback form works too', async () => {
  const old = (navigator as any).webkitGetUserMedia?.bind(navigator);
  if (!old) return;
  const s = await new Promise<MediaStream>((ok, no) => old({ audio: true }, ok, no));
  expect(s.getAudioTracks()[0]!.label).toBe('Microphone');
});

test('uninstall puts the browser functions back', () => {
  const patched = MediaDevices.prototype.getUserMedia;
  undo();
  expect(MediaDevices.prototype.getUserMedia).not.toBe(patched);
  expect(MediaDevices.prototype.getUserMedia.toString()).toContain('[native code]');
});
