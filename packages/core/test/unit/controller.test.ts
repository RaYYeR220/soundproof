import { Controller, WAITING_LINE } from '../../src/controller';
import type { IrisSession } from '../../src/iris';
import type { IrisEvent } from '../../src/iris-events';
import type { FromPage, ToPage } from '../../src/protocol';

function setup(over: { say?: (t: string) => Promise<ArrayBuffer>; via?: 'microphone' | 'recognition'; talks?: boolean } = {}) {
  let fromPage: (m: FromPage) => void = () => {};
  let emit: (e: IrisEvent) => void = () => {};
  const sent: ToPage[] = [];
  const iris = {
    on: (cb: typeof emit) => void (emit = cb),
    start: vi.fn(), stop: vi.fn(), audio: vi.fn(), avatar: vi.fn(), sign: vi.fn(), hushAvatar: vi.fn(),
    avatarStream: {} as MediaStream,
    close: vi.fn((reason = 'hung-up') => emit({ type: 'state', state: 'ended', reason })),
  };
  const say = vi.fn(over.say ?? (async () => new ArrayBuffer(8)));
  const feedback = vi.fn();
  const connect = vi.fn(() => iris as unknown as IrisSession);
  const c = new Controller({
    port: { post: (m) => void sent.push(m as ToPage), listen: (cb) => ((fromPage = cb), () => {}) },
    connect, say, feedback,
  });
  c.start();
  emit({ type: 'state', state: 'ready' });
  if (over.via === 'microphone' && over.talks !== false) {
    fromPage({ t: 'speaking', on: true });
    fromPage({ t: 'speaking', on: false });
  }
  fromPage({ t: 'listening', via: over.via ?? 'recognition', on: true });
  return {
    c, iris, say, sent, feedback, connect,
    page: (m: FromPage) => fromPage(m),
    emit: (e: IrisEvent) => emit(e),
    said: () => sent.filter((m) => m.t === 'say'),
    waits: () => sent.filter((m) => m.t === 'wait'),
    signed(...texts: string[]) {
      c.begin();
      c.finish();
      emit({ type: 'done', item: `i${Math.random()}`, segments: texts.map((text, i) => ({ id: `s${i}`, text, status: 'final' })) });
    },
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test('arms the page, and keeps the avatar quiet unless it is on', () => {
  const s = setup();
  expect(s.sent[0]).toEqual({ t: 'arm', on: true });
  expect(s.iris.avatar).toHaveBeenLastCalledWith(false);
});

test('a site with its own recogniser gets text, and no voice is made', async () => {
  const s = setup();
  s.signed('Where is my order?');
  expect(s.said()).toEqual([]);
  await s.c.send();
  expect(s.said()).toEqual([{ t: 'say', id: 'turn-1', text: 'Where is my order?' }]);
  expect(s.say).not.toHaveBeenCalled();
  s.page({ t: 'said', id: 'turn-1', ok: true });
  expect(s.c.state.turn.log).toEqual([{ who: 'you', text: 'Where is my order?' }]);
});

test('a site with a microphone gets the voice', async () => {
  const s = setup({ via: 'microphone' });
  s.signed('Where is my order?');
  await s.c.send();
  expect(s.said()[0]).toMatchObject({ text: 'Where is my order?', audio: expect.any(ArrayBuffer) });
});

test('no voice, no lost turn', async () => {
  const s = setup({ via: 'microphone', say: async () => Promise.reject(new Error('down')) });
  s.signed('Where is my order?');
  await s.c.send();
  expect(s.c.state).toMatchObject({ voiceFailed: true, turn: { phase: 'checking', draft: 'Where is my order?' } });
});

test('nothing is sent twice', async () => {
  const s = setup();
  s.signed('Yes.');
  await Promise.all([s.c.send(), s.c.send()]);
  expect(s.said()).toHaveLength(1);
});

test('detected signing starts reading with the frames from before it was detected', () => {
  const s = setup();
  s.emit({ type: 'activity', signing: true });
  expect(s.iris.start).toHaveBeenCalledWith(45);
  expect(s.sent).toContainEqual({ t: 'activity', signing: true });
  s.emit({ type: 'activity', signing: false });
  expect(s.iris.stop).toHaveBeenCalledOnce();
});

test('frames of the previous phrase are not read twice', async () => {
  const s = setup();
  s.signed('First.');
  await vi.advanceTimersByTimeAsync(600);
  s.emit({ type: 'activity', signing: true });
  expect(s.iris.start).toHaveBeenLastCalledWith(18);
});

test('a person who started by hand also ends by hand', () => {
  const s = setup();
  s.c.begin();
  s.emit({ type: 'activity', signing: true });
  s.emit({ type: 'activity', signing: false });
  expect(s.iris.start).toHaveBeenCalledOnce();
  expect(s.iris.stop).not.toHaveBeenCalled();
  s.c.finish();
  expect(s.iris.stop).toHaveBeenCalledOnce();
});

test('Flow sends a finished turn by itself after a moment, and only once', async () => {
  const s = setup();
  s.c.setMode('flow');
  s.signed('Yes.');
  await vi.advanceTimersByTimeAsync(2_300);
  expect(s.said()).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(600);
  expect(s.said()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(s.said()).toHaveLength(1);
});

test('Flow can be stopped by holding, editing or signing on', async () => {
  for (const act of [(c: Controller) => c.hold(), (c: Controller) => c.edit(0, 'No.'), (c: Controller) => c.begin()]) {
    const s = setup();
    s.c.setMode('flow');
    s.signed('Yes.');
    act(s.c);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(s.said()).toHaveLength(0);
  }
});

test('invented or empty text is never sent, not even in Flow', async () => {
  for (const texts of [[], ['Captioned by aslcaptions.com']]) {
    const s = setup();
    s.c.setMode('flow');
    s.signed(...texts);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(s.said()).toHaveLength(0);
    expect(s.c.state.turn.missed).toBe(true);
  }
});

test('Flow waits for a site that stopped listening', async () => {
  const s = setup();
  s.c.setMode('flow');
  s.signed('Yes.');
  s.page({ t: 'listening', via: 'recognition', on: false });
  await vi.advanceTimersByTimeAsync(6_000);
  expect(s.said()).toHaveLength(0);
  s.page({ t: 'listening', via: 'recognition', on: true });
  await vi.advanceTimersByTimeAsync(400);
  expect(s.said()).toHaveLength(1);
});

test('a voice agent left waiting hears one line, shown on screen too', async () => {
  const s = setup({ via: 'microphone' });
  s.c.begin();
  await vi.advanceTimersByTimeAsync(5_400);
  expect(s.waits()).toEqual([expect.objectContaining({ id: 'wait-1' })]);
  expect(s.c.state.turn.log).toEqual([{ who: 'soundproof', text: WAITING_LINE }]);
  expect(s.c.state.turn.phase).toBe('signing');
});

test('switched off, it never speaks for the person', async () => {
  const s = setup({ via: 'microphone' });
  s.c.askToWait = false;
  s.c.begin();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(s.waits()).toHaveLength(0);
});

test('the next line waits for the agent to answer the first', async () => {
  const s = setup({ via: 'microphone' });
  s.c.begin();
  await vi.advanceTimersByTimeAsync(9_000);
  expect(s.waits()).toHaveLength(1);
  s.page({ t: 'said', id: 'wait-1', ok: true });
  await vi.advanceTimersByTimeAsync(4_600);
  expect(s.waits()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(800);
  expect(s.waits()).toHaveLength(2);
});

test('a call that ends in the middle of the line does not silence the next call', async () => {
  const s = setup({ via: 'microphone' });
  s.c.begin();
  await vi.advanceTimersByTimeAsync(5_400);
  s.page({ t: 'listening', via: 'microphone', on: false });
  s.page({ t: 'listening', via: 'microphone', on: true });
  await vi.advanceTimersByTimeAsync(5_400);
  expect(s.waits()).toHaveLength(2);
});

test('a page that reloads while the text is on its way gives the text back', async () => {
  const s = setup();
  s.signed('Where is my order?');
  await s.c.send();
  expect(s.c.state.turn.phase).toBe('saying');
  s.page({ t: 'hello', url: 'https://x.test/', title: 'X', armed: false, midCall: false });
  expect(s.c.state.turn).toMatchObject({ phase: 'checking', draft: 'Where is my order?' });
});

test('the waiting line stays out of a site that takes text', async () => {
  const s = setup();
  s.c.begin();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(s.waits()).toHaveLength(0);
});

test('a search box that opens the microphone next to its recogniser never gets the waiting line', async () => {
  // Google Search does this. The line became the search.
  const s = setup({ via: 'recognition' });
  s.page({ t: 'listening', via: 'microphone', on: true });
  expect(s.c.state.via).toBe('recognition');
  s.page({ t: 'speaking', on: true });
  s.page({ t: 'speaking', on: false });
  s.c.begin();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(s.waits()).toHaveLength(0);
});

test('dictation through a microphone never gets the waiting line', async () => {
  const s = setup({ via: 'microphone', talks: false });
  s.c.begin();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(s.waits()).toHaveLength(0);
});

test('the site listens as long as one of its ears is open', () => {
  const s = setup({ via: 'recognition' });
  s.page({ t: 'listening', via: 'microphone', on: true });
  s.page({ t: 'listening', via: 'recognition', on: false });
  expect(s.c.state).toMatchObject({ via: 'microphone', turn: { siteListening: true } });
  s.page({ t: 'listening', via: 'microphone', on: false });
  expect(s.c.state.turn.siteListening).toBe(false);
});

test('the reply is written down, and signed when the avatar is on', () => {
  const s = setup();
  s.c.setAvatar(true);
  s.page({ t: 'reply', id: 'spoken-1', text: 'It ships tomorrow.' });
  expect(s.iris.sign).toHaveBeenCalledWith('It ships tomorrow.');
  expect(s.c.state.turn.log).toEqual([{ who: 'site', text: 'It ships tomorrow.', id: 'spoken-1' }]);
  expect(s.c.state.turn.phase).toBe('reading');
});

test('starting to sign stops the avatar', () => {
  const s = setup();
  s.c.setAvatar(true);
  s.emit({ type: 'avatar', signing: true });
  s.c.begin();
  expect(s.iris.hushAvatar).toHaveBeenCalledOnce();
});

test('a reading that never arrives ends as not readable', async () => {
  const s = setup();
  s.c.begin();
  s.c.finish();
  await vi.advanceTimersByTimeAsync(15_500);
  expect(s.c.state.turn).toMatchObject({ phase: 'ready', missed: true });
});

test('an unused call closes itself, and signing opens a new one', async () => {
  const s = setup();
  await vi.advanceTimersByTimeAsync(121_000);
  expect(s.iris.close).toHaveBeenCalledWith('idle');
  expect(s.c.state).toMatchObject({ call: 'ended', reason: 'idle' });
  s.c.begin();
  expect(s.connect).toHaveBeenCalledTimes(2);
  s.emit({ type: 'state', state: 'ready' });
  expect(s.iris.start).toHaveBeenCalledOnce();
});

test('a page that reloads is switched on again and starts from not listening', () => {
  const s = setup();
  s.sent.length = 0;
  s.page({ t: 'hello', url: 'https://x.test/', title: 'X', armed: false, midCall: false });
  expect(s.sent).toEqual([{ t: 'arm', on: true }]);
  expect(s.c.state.turn.siteListening).toBe(false);
  s.page({ t: 'hello', url: 'https://x.test/', title: 'X', armed: true, midCall: false });
  expect(s.sent).toHaveLength(1);
});

test('a call that never came up is tried once more, then the person is told', async () => {
  const s = setup();
  s.emit({ type: 'state', state: 'ended', reason: 'network' });
  expect(s.c.state).toMatchObject({ call: 'ended', reason: 'network' });
  expect(s.connect).toHaveBeenCalledTimes(1);
  s.c.start();
  s.emit({ type: 'state', state: 'ended', reason: 'network' });
  expect(s.connect).toHaveBeenCalledTimes(3);
  expect(s.c.state.call).toBe('connecting');
  s.emit({ type: 'state', state: 'ended', reason: 'network' });
  expect(s.c.state.call).toBe('ended');
  expect(s.connect).toHaveBeenCalledTimes(3);
});

test('a call that hangs while connecting is given up on, and what the person wanted is remembered', async () => {
  const s = setup();
  s.iris.close('hung-up');
  s.c.begin();
  await vi.advanceTimersByTimeAsync(14_500);
  expect(s.connect).toHaveBeenCalledTimes(3);
  s.emit({ type: 'state', state: 'ready' });
  expect(s.c.state).toMatchObject({ call: 'ready', reading: true });
});

test('time in line is not time idle, and does not shorten the call', async () => {
  const s = setup();
  s.iris.close('hung-up');
  s.c.start();
  s.emit({ type: 'state', state: 'waiting', position: 3 });
  await vi.advanceTimersByTimeAsync(300_000);
  s.emit({ type: 'state', state: 'ready' });
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.c.state.call).toBe('ready');
});

test('a site that hangs up while the voice is being made gets nothing, and the text stays', async () => {
  let made = (_: ArrayBuffer) => {};
  const s = setup({ via: 'microphone', say: (t) => (t.startsWith('One moment') ? Promise.resolve(new ArrayBuffer(8)) : new Promise((ok) => (made = ok))) });
  s.signed('Where is my order?');
  void s.c.send();
  s.page({ t: 'listening', via: 'microphone', on: false });
  made(new ArrayBuffer(8));
  await vi.advanceTimersByTimeAsync(10);
  expect(s.said()).toHaveLength(0);
  expect(s.c.state.turn).toMatchObject({ phase: 'checking', draft: 'Where is my order?' });
});

test('text sent during the waiting line waits until the agent has answered the line', async () => {
  const s = setup({ via: 'microphone' });
  s.signed('My internet stopped.');
  await vi.advanceTimersByTimeAsync(5_400);
  expect(s.waits()).toHaveLength(1);
  void s.c.send();
  await vi.advanceTimersByTimeAsync(1_000);
  s.page({ t: 'said', id: 'wait-1', ok: true });
  await vi.advanceTimersByTimeAsync(1_500);
  s.page({ t: 'speaking', on: true });
  await vi.advanceTimersByTimeAsync(2_000);
  expect(s.said()).toHaveLength(0);
  s.page({ t: 'speaking', on: false });
  await vi.advanceTimersByTimeAsync(200);
  expect(s.said()).toHaveLength(1);
});

test('an agent that never answers the line does not hold the text back for long', async () => {
  const s = setup({ via: 'microphone' });
  s.signed('My internet stopped.');
  await vi.advanceTimersByTimeAsync(5_400);
  s.page({ t: 'said', id: 'wait-1', ok: true });
  void s.c.send();
  await vi.advanceTimersByTimeAsync(4_000);
  expect(s.said()).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1_500);
  expect(s.said()).toHaveLength(1);
});

test('nothing is said over an agent that is talking', async () => {
  const s = setup({ via: 'microphone' });
  s.signed('My internet stopped.');
  s.page({ t: 'speaking', on: true });
  void s.c.send();
  await vi.advanceTimersByTimeAsync(3_000);
  expect(s.said()).toHaveLength(0);
  s.page({ t: 'speaking', on: false });
  await vi.advanceTimersByTimeAsync(200);
  expect(s.said()).toHaveLength(1);
});

test('a site that never confirms does not hold the text forever', async () => {
  const s = setup();
  s.signed('Hello?');
  await s.c.send();
  await vi.advanceTimersByTimeAsync(22_000);
  expect(s.c.state.turn).toMatchObject({ phase: 'checking', draft: 'Hello?' });
  s.page({ t: 'said', id: 'turn-1', ok: true });
  expect(s.c.state.turn.phase).toBe('checking');
});

test('signing that starts while the last text is on its way is read from where the hands went up', async () => {
  const s = setup();
  await vi.advanceTimersByTimeAsync(5_000);
  s.signed('First.');
  await vi.advanceTimersByTimeAsync(5_000);
  await s.c.send();
  s.emit({ type: 'activity', signing: true });
  expect(s.c.state.reading).toBe(false);
  await vi.advanceTimersByTimeAsync(1_000);
  s.page({ t: 'said', id: 'turn-1', ok: true });
  expect(s.c.state).toMatchObject({ reading: true, manual: false, turn: { phase: 'signing' } });
  expect(s.iris.start).toHaveBeenLastCalledWith(75);
});

test('hands that came down again while the text was on its way start nothing', async () => {
  const s = setup();
  s.signed('First.');
  await s.c.send();
  s.emit({ type: 'activity', signing: true });
  s.emit({ type: 'activity', signing: false });
  s.page({ t: 'said', id: 'turn-1', ok: true });
  expect(s.c.state.reading).toBe(false);
});

test('starting over before the first guess throws that reading away, also in Flow', async () => {
  const s = setup();
  s.c.setMode('flow');
  s.c.begin();
  s.c.again();
  s.emit({ type: 'delta', item: 'late', segments: [{ id: 'x', text: 'Never mind', status: 'tentative' }] });
  s.emit({ type: 'done', item: 'late', segments: [{ id: 'x', text: 'Never mind.', status: 'final' }] });
  await vi.advanceTimersByTimeAsync(6_000);
  expect(s.said()).toHaveLength(0);
  expect(s.c.state.turn).toMatchObject({ phase: 'ready', draft: '' });
  s.signed('What I meant.');
  expect(s.c.state.turn.draft).toBe('What I meant.');
});

test('hands on the keyboard are not signing', () => {
  const s = setup();
  s.signed('Two pizza.');
  s.c.typing = true;
  s.emit({ type: 'activity', signing: true });
  expect(s.c.state).toMatchObject({ reading: false, turn: { phase: 'checking' } });
  s.c.typing = false;
  s.emit({ type: 'activity', signing: true });
  expect(s.c.state.reading).toBe(true);
});

test('unfinished text never leaves the panel, not even in Flow', () => {
  const s = setup();
  s.c.setMode('flow');
  s.c.begin();
  s.emit({ type: 'delta', item: 'a', segments: [{ id: 'x', text: 'My internet', status: 'final' }, { id: 'y', text: 'stopped wor', status: 'tentative' }] });
  expect(JSON.stringify(s.sent)).not.toContain('My internet');
});

test('an answer still in line to be signed is dropped when the person takes a turn', async () => {
  const s = setup();
  s.c.setAvatar(true);
  s.page({ t: 'reply', id: 'a', text: 'Hi. How can I help?' });
  // The first sentence is over and the second has not started: nothing is being signed at this moment.
  s.emit({ type: 'avatar', signing: true });
  s.emit({ type: 'avatar', signing: false });
  s.signed('My internet stopped.');
  expect(s.iris.hushAvatar).toHaveBeenCalledTimes(1);
  await s.c.send();
  expect(s.iris.hushAvatar).toHaveBeenCalledTimes(2);
});

test('losing the call keeps the English that was already read', () => {
  const s = setup();
  s.signed('Where is my order?');
  s.emit({ type: 'state', state: 'ended', reason: 'network' });
  expect(s.c.state).toMatchObject({ call: 'ended', reason: 'network', turn: { phase: 'checking', draft: 'Where is my order?' } });
});

test('one phrase can be signed again while the others stay', () => {
  const s = setup();
  s.signed('Two pizza.', 'Now.');
  s.c.redo(0);
  expect(s.c.state).toMatchObject({ reading: true, turn: { phase: 'signing', redo: 0 } });
  s.c.finish();
  s.emit({ type: 'done', item: 'again', segments: [{ id: 'n', text: 'Ten pizzas.', status: 'final' }] });
  expect(s.c.state.turn.draft).toBe('Ten pizzas. Now.');
});

test('every corrected phrase is reported against its own reading', async () => {
  const s = setup();
  s.c.shareCorrections = true;
  s.signed('Two pizza.', 'Now.', 'Tanks.');
  s.c.edit(0, 'Two pizzas.');
  s.c.edit(2, 'Thanks.');
  await s.c.send();
  expect(s.feedback.mock.calls).toEqual([['s0', 'Two pizzas.'], ['s2', 'Thanks.']]);
});

test('a thin connection is named once it lasts, and forgotten once it recovers', () => {
  const s = setup();
  const seen = [80, 900, 80, 90, 85, 1500].map((kbps) => (s.emit({ type: 'link', kbps, limited: true }), s.c.state.weakLink));
  expect(seen).toEqual([false, false, false, true, true, false]);
});

test('a person at rest is not a thin connection', () => {
  const s = setup();
  for (let i = 0; i < 4; i++) s.emit({ type: 'link', kbps: 3, limited: false });
  expect(s.c.state.weakLink).toBe(false);
});

test('corrections leave the machine only when the person allows it', async () => {
  const s = setup();
  s.signed('Two pizza.');
  s.c.edit(0, 'Two pizzas.');
  await s.c.send();
  expect(s.feedback).not.toHaveBeenCalled();
  s.page({ t: 'said', id: 'turn-1', ok: true });
  s.c.shareCorrections = true;
  s.signed('Two pizza.');
  s.c.edit(0, 'Two pizzas.');
  await s.c.send();
  expect(s.feedback).toHaveBeenCalledWith('s0', 'Two pizzas.');
});
