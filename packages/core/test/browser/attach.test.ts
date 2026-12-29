import { attach } from '../../src/attach';
import type { IrisSession } from '../../src/iris';
import type { IrisEvent } from '../../src/iris-events';
import { sleep } from './audio';

test('a page can add signing to itself, and take it away again', async () => {
  const native = [navigator.mediaDevices.getUserMedia, (window as any).webkitSpeechRecognition, RTCPeerConnection];
  let emit: (e: IrisEvent) => void = () => {};
  const c = attach({
    say: async () => new ArrayBuffer(0),
    connect: () =>
      ({ on: (cb: typeof emit) => void (emit = cb), start() {}, stop() {}, avatar() {}, close() {}, audio() {} }) as unknown as IrisSession,
  });
  c.start();
  emit({ type: 'state', state: 'ready' });
  await sleep(30);
  let heard = '';
  const r = new (window as any).webkitSpeechRecognition();
  r.onresult = (e: any) => (heard = e.results[0][0].transcript);
  r.start();
  await sleep(30);
  c.begin();
  c.finish();
  emit({ type: 'done', item: 'i', segments: [{ id: 's', text: 'Hello.', status: 'final' }] });
  await c.send();
  await sleep(50);
  expect(heard).toBe('Hello.');
  c.dispose();
  expect([navigator.mediaDevices.getUserMedia, (window as any).webkitSpeechRecognition, RTCPeerConnection]).toEqual(native);
});
