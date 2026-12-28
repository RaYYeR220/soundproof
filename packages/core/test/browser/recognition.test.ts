import { installRecognition } from '../../src/recognition';
import { sleep } from './audio';

let armed = true;
let heard: [boolean, string][] = [];
let kit: ReturnType<typeof installRecognition>;
let native: unknown;

beforeEach(() => {
  native = (window as any).webkitSpeechRecognition;
  armed = true;
  heard = [];
  kit = installRecognition(window, { active: () => armed }, (on, lang) => heard.push([on, lang]));
});
afterEach(() => kit.uninstall());

const NAMES = ['start', 'audiostart', 'soundstart', 'speechstart', 'result', 'nomatch', 'speechend', 'soundend', 'audioend', 'error', 'end'];
function make(props: Record<string, unknown> = {}) {
  const r = new (window as any).webkitSpeechRecognition();
  Object.assign(r, props);
  const seen: string[] = [];
  const events: any[] = [];
  for (const n of NAMES)
    r.addEventListener(n, (e: any) => {
      seen.push(n);
      events.push(e);
    });
  return { r, seen, results: () => events.filter((e) => e.type === 'result'), events };
}

test('one turn fires the events a real recogniser fires, in order', async () => {
  const { r, seen, results } = make();
  r.start();
  await sleep(0);
  kit.hub.activity(true);
  expect(kit.hub.final('Where is my order?')).toBe(true);
  await sleep(0);
  expect(seen).toEqual(['start', 'audiostart', 'soundstart', 'speechstart', 'speechend', 'soundend', 'audioend', 'result', 'end']);
  const e = results()[0];
  expect(e.resultIndex).toBe(0);
  expect(e.results.length).toBe(1);
  expect(e.results[0].isFinal).toBe(true);
  expect(e.results[0][0].transcript).toBe('Where is my order?');
  expect(e.results[0][0].confidence).toBeGreaterThan(0);
  expect(e.results.item(0).item(0).transcript).toBe('Where is my order?');
});

test('handlers set as properties work, with the recogniser as this', async () => {
  const { r } = make();
  let self: unknown;
  let text = '';
  r.onresult = function (this: unknown, e: any) {
    self = this;
    text = [...e.results].map((x: any) => x[0].transcript).join('');
  };
  r.start();
  kit.hub.final('Yes');
  await sleep(0);
  expect(self).toBe(r);
  expect(text).toBe('Yes');
});

test('continuous keeps listening and the results add up', async () => {
  const { r, seen, results } = make({ continuous: true });
  r.start();
  kit.hub.final('First.');
  kit.hub.final('Second.');
  await sleep(0);
  expect(seen).not.toContain('end');
  expect(results().map((e) => e.resultIndex)).toEqual([0, 1]);
  expect([...results()[1].results].map((x: any) => x[0].transcript).join('')).toBe('First. Second.');
});

test('interim text goes only to sites that asked for it, and the final replaces it', async () => {
  const quiet = make();
  quiet.r.start();
  kit.hub.interim('My int');
  expect(quiet.results()).toHaveLength(0);
  quiet.r.abort();

  const { r, results } = make({ interimResults: true, continuous: true });
  r.start();
  kit.hub.interim('My int');
  kit.hub.interim('My internet stopped');
  kit.hub.final('My internet stopped working.');
  expect(results().map((e) => [e.results.length, e.results[0].isFinal, e.results[0][0].transcript])).toEqual([
    [1, false, 'My int'],
    [1, false, 'My internet stopped'],
    [1, true, 'My internet stopped working.'],
  ]);
});

test('starting twice throws what the browser throws', () => {
  const { r } = make();
  r.start();
  expect(() => r.start()).toThrow(expect.objectContaining({ name: 'InvalidStateError' }));
});

test('a site that stops while the person is still signing gets the answer, then the end', async () => {
  const { r, seen, results } = make();
  r.start();
  kit.hub.activity(true);
  r.stop();
  await sleep(30);
  expect(seen).not.toContain('end');
  expect(kit.hub.listening).toBe(true);
  kit.hub.final('Tomorrow morning.');
  await sleep(0);
  expect(results()[0].results[0][0].transcript).toBe('Tomorrow morning.');
  expect(seen.at(-1)).toBe('end');
});

test('stopping while nobody is signing ends without a result', async () => {
  const { r, seen } = make();
  r.start();
  r.stop();
  await sleep(0);
  expect(seen).toEqual(['start', 'audiostart', 'audioend', 'end']);
  expect(kit.hub.final('late')).toBe(false);
});

test('a dropped turn lets a stopped recogniser end', async () => {
  const { r, seen } = make();
  r.start();
  kit.hub.activity(true);
  r.stop();
  kit.hub.activity(false);
  await sleep(0);
  expect(seen.at(-1)).toBe('end');
  expect(seen).not.toContain('result');
});

test('abort ends at once with no result', async () => {
  const { r, seen } = make();
  r.start();
  kit.hub.activity(true);
  r.abort();
  await sleep(0);
  expect(seen).not.toContain('result');
  expect(seen.at(-1)).toBe('end');
  expect(kit.hub.listening).toBe(false);
});

test('a language we cannot deliver is refused the standard way', async () => {
  const { r, seen, events } = make({ lang: 'fr-FR' });
  r.start();
  await sleep(0);
  expect(seen).toEqual(['error', 'end']);
  expect(events[0].error).toBe('language-not-supported');
  expect(heard).toEqual([]);
});

test('waiting never turns into a no-speech error', async () => {
  vi.useFakeTimers();
  const { r, seen } = make();
  r.start();
  await vi.advanceTimersByTimeAsync(60_000);
  vi.useRealTimers();
  expect(seen).toEqual(['start', 'audiostart']);
});

test('the site can start again from its own end handler', async () => {
  const { r, seen } = make();
  let left = 1;
  r.onend = () => left-- > 0 && r.start();
  r.start();
  kit.hub.final('One');
  await sleep(0);
  await sleep(0);
  expect(seen.filter((n) => n === 'start')).toHaveLength(2);
  expect(kit.hub.listening).toBe(true);
});

test('listening is reported with the language', async () => {
  const { r } = make({ lang: 'en-GB' });
  r.start();
  kit.hub.final('Hi');
  await sleep(0);
  expect(heard).toEqual([[true, 'en-GB'], [false, 'en-GB']]);
});

test('both names are replaced and put back', () => {
  expect((window as any).SpeechRecognition).toBe((window as any).webkitSpeechRecognition);
  expect((window as any).webkitSpeechRecognition).not.toBe(native);
  kit.uninstall();
  expect((window as any).webkitSpeechRecognition).toBe(native);
});

test('switched off, the real recogniser does the work', async () => {
  armed = false;
  const { r } = make({ lang: 'en-US', continuous: true });
  const real = vi.spyOn((native as any).prototype, 'start').mockImplementation(function (this: any) {
    expect(this.lang).toBe('en-US');
    expect(this.continuous).toBe(true);
    this.dispatchEvent(new Event('start'));
  });
  const started = vi.fn();
  r.onstart = started;
  r.start();
  expect(real).toHaveBeenCalledOnce();
  expect(started).toHaveBeenCalledOnce();
  expect(heard).toEqual([]);
  real.mockRestore();
});
