import { eventReader, readEvent } from '../../src/iris-events';
import { raiseStartBitrate, sdpFragments } from '../../src/iris';

test('reads a live update and a result the way the API sends them', () => {
  expect(readEvent({ type: 'slr.transcript.delta', item_id: 'i', model: 'iris.5.glance', text: 'a b', segments: [{ id: 's1', start: 0, end: 1, status: 'final', text: 'a' }, { id: 's2', start: 1, end: 2, status: 'tentative', text: 'b' }] })).toEqual({
    type: 'delta', item: 'i', segments: [{ id: 's1', text: 'a', status: 'final' }, { id: 's2', text: 'b', status: 'tentative' }],
  });
  expect(readEvent({ type: 'slr.transcript.done', item_id: 'i', confidence: 0.6, text: 'Hi.', segments: [{ id: 's1', start: 0, end: 1, text: 'Hi.' }] })).toEqual({
    type: 'done', item: 'i', segments: [{ id: 's1', text: 'Hi.', status: 'final' }],
  });
});

test('an update without segments still has its text', () => {
  expect(readEvent({ type: 'slr.transcript.delta', item_id: 'i', text: 'Hi', segments: [] })).toMatchObject({ segments: [{ text: 'Hi', status: 'tentative' }] });
});

test('nothing recognised is an empty result, not an error', () => {
  expect(readEvent({ type: 'slr.transcript.done', item_id: 'i', confidence: null, text: '', segments: [] })).toEqual({ type: 'done', item: 'i', segments: [] });
});

test.each([
  [{ type: 'session.waiting', queue_position: 2 }, { type: 'state', state: 'waiting', position: 2 }],
  [{ type: 'session.admitted', session: {} }, { type: 'state', state: 'ready' }],
  [{ type: 'session.ended', reason: 'hung_up' }, { type: 'state', state: 'ended', reason: 'hung-up' }],
  [{ type: 'session.ended', reason: 'expired' }, { type: 'state', state: 'ended', reason: 'time' }],
  [{ type: 'session.ended', reason: 'worker_error' }, { type: 'state', state: 'ended', reason: 'server' }],
  [{ type: 'error', fatal: true, error: { code: 'insufficient_credits' } }, { type: 'state', state: 'ended', reason: 'budget' }],
  [{ type: 'error', error: { code: 'invalid_event' } }, null],
  [{ type: 'sign_activity_detection.activity', state: 'signing' }, { type: 'activity', signing: true }],
  [{ type: 'slr.started' }, null],
])('%j', (raw, want) => expect(readEvent(raw)).toEqual(want));

test('the start bitrate is raised for video only', () => {
  const sdp = ['a=rtpmap:111 opus/48000/2', 'a=fmtp:111 minptime=10', 'a=rtpmap:102 H264/90000', 'a=fmtp:102 packetization-mode=1', ''].join('\r\n');
  const out = raiseStartBitrate(sdp);
  expect(out).toContain('a=fmtp:111 minptime=10\r\n');
  expect(out).toContain('a=fmtp:102 packetization-mode=1;x-google-min-bitrate=600;x-google-start-bitrate=1800');
});

test('an answer that was never closed is not overwritten by the next one', () => {
  // Recorded on Dec 29: both came as one item, eleven seconds apart.
  const read = eventReader();
  const heard = (text: string, start: number, end: number, item = 'item_3cec') =>
    read({ type: 'asr.transcript.delta', item_id: item, text, segments: [{ id: 's', text, start, end }] });
  const ids = [
    heard('How can I', 3.54, 3.84), heard('how can I help?', 3.54, 4.44),
    heard('T', 15.18, 15.24), heard('Take your time.', 15.18, 16.08),
    heard('You', 24.6, 24.66, 'item_a166'),
  ].map((e) => (e as { id: string }).id);
  expect(ids).toEqual(['item_3cec', 'item_3cec', 'item_3cec@15.18', 'item_3cec@15.18', 'item_a166']);
});

test('75 network addresses go out in requests the server accepts, none lost', () => {
  const all = Array.from({ length: 75 }, (_, i) => ({ candidate: `candidate:${i} 1 udp 1 10.0.0.${i} 9 typ host`, sdpMid: i < 40 ? '0' : '1' }));
  const bodies = sdpFragments((mid) => (mid === '0' ? 'audio' : 'video'), [...all, null]);
  const count = (s: string) => s.match(/a=candidate/g)?.length ?? 0;
  expect(bodies.map(count)).toEqual([50, 25]);
  expect(bodies[0]).toMatch(/^m=audio 9 UDP\/TLS\/RTP\/SAVPF 0\r\na=mid:0\r\na=candidate:0 .*\r\n/);
  expect(bodies[0]).toContain('\r\nm=video 9 UDP/TLS/RTP/SAVPF 0\r\na=mid:1\r\na=candidate:40 ');
  expect(bodies[1]).toMatch(/a=candidate:74 .*\r\na=end-of-candidates\r\n$/);
  expect(sdpFragments(() => 'audio', [null])).toEqual(['a=end-of-candidates\r\n']);
  expect(sdpFragments(() => 'audio', [])).toEqual([]);
});
