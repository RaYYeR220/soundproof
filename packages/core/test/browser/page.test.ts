import { Controller } from '../../src/controller';
import type { IrisSession } from '../../src/iris';
import type { IrisEvent } from '../../src/iris-events';
import { startPageAgent } from '../../src/page';
import { channelPort } from '../../src/protocol';
import { loudest, sleep, toneWav } from './audio';

/** The real page agent and the real controller, joined the way they are in the product. Only IRIS is scripted. */
function connect() {
  const { port1, port2 } = new MessageChannel();
  const stop = startPageAgent(window, channelPort(port1));
  const heard = vi.fn();
  function panel() {
    let emit: (e: IrisEvent) => void = () => {};
    const c = new Controller({
      port: channelPort(port2),
      say: async () => toneWav(0.4),
      connect: () =>
        ({
          on: (cb: typeof emit) => void (emit = cb),
          start() {}, stop() {}, avatar() {}, sign() {}, hushAvatar() {}, close() {},
          audio: heard, avatarStream: new MediaStream(),
        }) as unknown as IrisSession,
    });
    return { c, emit: (e: IrisEvent) => emit(e) };
  }
  const { c, emit } = panel();
  return {
    c, heard,
    reopen: panel,
    async ready() {
      c.start();
      emit({ type: 'state', state: 'ready' });
      await sleep(30);
    },
    sign(text: string) {
      c.begin();
      c.finish();
      emit({ type: 'done', item: text, segments: [{ id: 's', text, status: 'final' }] });
    },
    end() {
      c.dispose();
      stop();
    },
  };
}
let s: ReturnType<typeof connect>;
beforeEach(() => void (s = connect()));
afterEach(() => s.end());

test('a page with speech recognition receives the approved text, and its spoken answer comes back', async () => {
  await s.ready();
  const r = new (window as any).webkitSpeechRecognition();
  r.onresult = (e: any) => speechSynthesis.speak(new SpeechSynthesisUtterance(`You said: ${e.results[0][0].transcript}`));
  r.start();
  await sleep(30);
  expect(s.c.state).toMatchObject({ via: 'recognition', turn: { siteListening: true } });
  s.sign('Where is my order?');
  expect(s.c.state.turn.draft).toBe('Where is my order?');
  await s.c.send();
  await sleep(100);
  expect(s.c.state.turn.log).toEqual([
    { who: 'you', text: 'Where is my order?' },
    { who: 'site', text: 'You said: Where is my order?', id: expect.stringMatching(/^spoken-\w+-1$/) },
  ]);
  expect(s.c.state.turn.siteSpeaking).toBe(true);
  await sleep(700);
  expect(s.c.state.turn).toMatchObject({ siteSpeaking: false, phase: 'reading' });
});

test('the waiting line is sound only: a running recogniser never gets it as text', async () => {
  const { port1, port2 } = new MessageChannel();
  const detach = startPageAgent(window, channelPort(port1));
  const panel = channelPort(port2);
  const got: any[] = [];
  panel.listen((m) => got.push(m));
  panel.post({ t: 'arm', on: true });
  await sleep(30);
  const r = new (window as any).webkitSpeechRecognition();
  const heard = vi.fn();
  r.onresult = heard;
  r.start();
  panel.post({ t: 'wait', id: 'wait-1', audio: toneWav(0.2) });
  await sleep(400);
  expect(heard).not.toHaveBeenCalled();
  expect(got).toContainEqual({ t: 'said', id: 'wait-1', ok: false });
  r.abort();
  detach();
});

test('a page with a microphone hears it, and what it plays back reaches recognition', async () => {
  await s.ready();
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  await sleep(30);
  expect(s.c.state.via).toBe('microphone');
  s.sign('Where is my order?');
  const level = loudest(mic, 900);
  await s.c.send();
  expect(await level).toBeGreaterThan(0.05);
  expect(s.c.state.turn.log).toEqual([{ who: 'you', text: 'Where is my order?' }]);

  const ctx = new AudioContext();
  const src = ctx.createBufferSource();
  src.buffer = await ctx.decodeAudioData(toneWav(0.5));
  src.connect(ctx.destination);
  src.start();
  await sleep(500);
  expect(s.c.state.turn.siteSpeaking).toBe(true);
  expect(s.heard).toHaveBeenCalled();
  await ctx.close();
});

test('until it is armed, a page keeps its real microphone', async () => {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  expect(mic.getAudioTracks()[0]!.label).toMatch(/fake/i);
  mic.getTracks().forEach((t) => t.stop());
});

test('switched on in the middle of a call, it says so instead of pretending to be heard', async () => {
  await navigator.mediaDevices.getUserMedia({ audio: true });
  await s.ready();
  expect(s.c.state.site).toMatchObject({ midCall: true });
  expect(s.c.state.turn.siteListening).toBe(false);
});

test('removed, it leaves the page as it was', async () => {
  await s.ready();
  s.end();
  for (const f of [MediaDevices.prototype.getUserMedia, AudioNode.prototype.connect, HTMLMediaElement.prototype.play, SpeechSynthesis.prototype.speak])
    expect(f.toString()).toContain('[native code]');
  s = connect();
});

test('a panel that comes back in the middle of a call finds it, and can speak into it', async () => {
  await s.ready();
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  await sleep(30);
  s.c.dispose();
  await sleep(30);
  const again = s.reopen();
  again.c.start();
  again.emit({ type: 'state', state: 'ready' });
  await sleep(50);
  expect(again.c.state).toMatchObject({ via: 'microphone', turn: { siteListening: true } });
  mic.getTracks().forEach((t) => t.stop());
});

test('text for a call that ended in the meantime comes back as not said', async () => {
  const { port1, port2 } = new MessageChannel();
  const detach = startPageAgent(window, channelPort(port1));
  const panel = channelPort(port2);
  const got: any[] = [];
  panel.listen((m) => got.push(m));
  panel.post({ t: 'arm', on: true });
  await sleep(20);
  const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  mic.getTracks().forEach((t) => t.stop());
  panel.post({ t: 'say', id: 'turn-1', text: 'Hello?', audio: toneWav(0.2) });
  await sleep(300);
  expect(got).toContainEqual({ t: 'said', id: 'turn-1', ok: false });
  detach();
});
