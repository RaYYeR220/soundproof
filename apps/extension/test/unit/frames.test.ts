import { type FrameLink, framesPort } from '../../lib/frames';
import { pack, unpack } from '../../lib/wire';

function frame(hub: ReturnType<typeof framesPort>, frameId: number) {
  const got: any[] = [];
  let message = (_: any) => {};
  let close = () => {};
  hub.add({ frameId, post: (m) => got.push(m), onMessage: (cb) => (message = cb), onClose: (cb) => (close = cb) } satisfies FrameLink);
  return { got, send: (m: any) => message(m), close: () => close() };
}
function setup() {
  const hub = framesPort();
  const out: any[] = [];
  hub.port.listen((m) => out.push(m));
  return { hub, out };
}
const hello = (over = {}) => ({ t: 'hello', url: 'https://a.test/', title: 'A', armed: true, midCall: false, ...over });

test('frames that arrive late are switched on too', () => {
  const { hub } = setup();
  const top = frame(hub, 0);
  hub.port.post({ t: 'arm', on: true });
  const widget = frame(hub, 7);
  expect([top.got.at(-1), widget.got.at(-1)]).toEqual([{ t: 'arm', on: true }, { t: 'arm', on: true }]);
});

test('approved text goes only to the frame that is listening', () => {
  const { hub, out } = setup();
  const [top, widget] = [frame(hub, 0), frame(hub, 7)];
  widget.send({ t: 'listening', via: 'microphone', on: true });
  hub.port.post({ t: 'say', id: 'turn-1', text: 'Hi.', audio: new Uint8Array([1, 2, 255]).buffer });
  expect(top.got).toEqual([{ t: 'arm', on: false }]);
  expect(widget.got.at(-1)).toEqual({ t: 'say', id: 'turn-1', text: 'Hi.', audio: 'AQL/' });
  expect(out).toEqual([{ t: 'listening', via: 'microphone', on: true }]);
});

test('nobody listening: the text comes back as not said', () => {
  const { hub, out } = setup();
  frame(hub, 0);
  hub.port.post({ t: 'say', id: 'turn-1', text: 'Hi.' });
  expect(out).toEqual([{ t: 'said', id: 'turn-1', ok: false }]);
});

test('another frame can’t switch off the one that is listening', () => {
  const { hub, out } = setup();
  const [top, widget] = [frame(hub, 0), frame(hub, 7)];
  widget.send({ t: 'listening', via: 'microphone', on: true });
  top.send({ t: 'listening', via: 'recognition', on: false });
  expect(out).toHaveLength(1);
});

test('a widget that disappears is no longer listening or speaking', () => {
  const { hub, out } = setup();
  const widget = frame(hub, 7);
  widget.send({ t: 'listening', via: 'microphone', on: true });
  widget.send({ t: 'speaking', on: true });
  widget.close();
  expect(out.slice(2)).toEqual([
    { t: 'listening', via: 'recognition', on: false },
    { t: 'listening', via: 'microphone', on: false },
    { t: 'speaking', on: false },
  ]);
  expect(hub.count()).toBe(0);
});

test('text on its way into a widget that disappears is not lost', () => {
  const { hub, out } = setup();
  const widget = frame(hub, 7);
  widget.send({ t: 'listening', via: 'microphone', on: true });
  hub.port.post({ t: 'say', id: 'turn-1', text: 'Hi.' });
  hub.port.post({ t: 'say', id: 'turn-2', text: 'Hi.' });
  widget.send({ t: 'said', id: 'turn-1', ok: true });
  widget.close();
  expect(out.filter((m) => m.t === 'said')).toEqual([{ t: 'said', id: 'turn-1', ok: true }, { t: 'said', id: 'turn-2', ok: false }]);
});

test('a frame that reloaded is not closed by its old link', () => {
  const { hub } = setup();
  const before = frame(hub, 0);
  const after = frame(hub, 0);
  before.close();
  hub.port.post({ t: 'arm', on: true });
  expect(after.got.at(-1)).toEqual({ t: 'arm', on: true });
});

test('only the page itself names the site, but a microphone in use counts anywhere', () => {
  const { hub, out } = setup();
  const [top, ad] = [frame(hub, 0), frame(hub, 3)];
  ad.send(hello({ title: 'Ad' }));
  top.send(hello());
  ad.send(hello({ title: 'Widget', midCall: true }));
  expect(out.map((m) => m.title)).toEqual(['A', 'Widget']);
});

test('a frame that forgot us is switched on again', () => {
  const { hub } = setup();
  hub.port.post({ t: 'arm', on: true });
  const top = frame(hub, 0);
  top.send(hello({ armed: false }));
  expect(top.got).toEqual([{ t: 'arm', on: true }, { t: 'arm', on: true }]);
});

test('answers from two frames keep apart', () => {
  const { hub, out } = setup();
  frame(hub, 0).send({ t: 'reply', id: 'spoken-1', text: 'One' });
  frame(hub, 7).send({ t: 'reply', id: 'spoken-1', text: 'Two' });
  expect(out.map((m) => m.id)).toEqual(['0-spoken-1', '7-spoken-1']);
});

test('sound survives the trip, whatever its size', () => {
  const pcm = Uint8Array.from({ length: 200_000 }, (_, i) => i % 256).buffer;
  const back = unpack(JSON.parse(JSON.stringify(pack({ t: 'audio', pcm, rate: 16_000 }))));
  expect(new Uint8Array(back.pcm)).toEqual(new Uint8Array(pcm));
  expect(unpack(pack({ t: 'arm', on: true }))).toEqual({ t: 'arm', on: true });
});
