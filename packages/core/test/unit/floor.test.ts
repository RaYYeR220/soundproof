import { Floor, type FloorInput } from '../../src/floor';

const LINE = 'One moment please.';
const make = () => new Floor({ quietMs: 4000, maxPerTurn: 3, line: LINE });
const at = (now: number, more: Partial<FloorInput> = {}): FloorInput => ({
  phase: 'signing', siteSpeaking: false, siteListening: true, talks: true, lineOn: false, via: 'microphone', now, ...more,
});

test('speaks once the site has waited four seconds, not before', () => {
  const f = make();
  expect(f.tick(at(0))).toBeNull();
  expect(f.tick(at(3900))).toBeNull();
  expect(f.tick(at(4000))).toBe(LINE);
});

test('never talks over the site, and counts from when the site stopped', () => {
  const f = make();
  f.tick(at(0, { siteSpeaking: true }));
  expect(f.tick(at(9000, { siteSpeaking: true }))).toBeNull();
  expect(f.tick(at(12_900))).toBeNull();
  expect(f.tick(at(13_000))).toBe(LINE);
});

test('thinking first does not cost the person the line: the wait counts from the last word, not from the hands', () => {
  const f = make();
  f.tick(at(0, { phase: 'reading', siteSpeaking: true }));
  f.tick(at(100, { phase: 'reading' }));
  for (let t = 200; t < 3500; t += 100) expect(f.tick(at(t, { phase: 'ready' }))).toBeNull();
  expect(f.tick(at(3500))).toBeNull();
  expect(f.tick(at(4000))).toBe(LINE);
});

test('hands that go up after a long pause get the line at once', () => {
  const f = make();
  f.tick(at(0, { phase: 'ready', siteSpeaking: true }));
  for (let t = 100; t <= 6000; t += 100) expect(f.tick(at(t, { phase: 'ready' }))).toBeNull();
  expect(f.tick(at(6100))).toBe(LINE);
});

test.each(['signing', 'checking', 'reading'] as const)('waits with the person while %s', (phase) => {
  const f = make();
  f.tick(at(0, { phase }));
  expect(f.tick(at(4000, { phase }))).toBe(LINE);
});

test.each(['ready', 'saying'] as const)('says nothing while %s', (phase) => {
  const f = make();
  f.tick(at(0, { phase }));
  expect(f.tick(at(60_000, { phase }))).toBeNull();
});

test('says nothing to a site that takes text, or one that is not listening', () => {
  const a = make();
  a.tick(at(0, { via: 'recognition' }));
  expect(a.tick(at(9000, { via: 'recognition' }))).toBeNull();
  const b = make();
  b.tick(at(0, { siteListening: false }));
  expect(b.tick(at(9000, { siteListening: false }))).toBeNull();
});

test('leaves the agent time to answer the line: the wait starts when the line is over', () => {
  const f = make();
  f.tick(at(0));
  expect(f.tick(at(4000))).toBe(LINE);
  for (let t = 4100; t <= 6500; t += 100) expect(f.tick(at(t, { lineOn: true }))).toBeNull();
  expect(f.tick(at(10_400))).toBeNull();
  expect(f.tick(at(10_500))).toBe(LINE);
});

test('says nothing to a site that has never said a word: search and dictation would write it down', () => {
  const f = make();
  f.tick(at(0, { talks: false }));
  expect(f.tick(at(60_000, { talks: false }))).toBeNull();
});

test('three times a turn at most, with the wait starting over each time', () => {
  const f = make();
  const said: number[] = [];
  for (let t = 0; t <= 60_000; t += 100) if (f.tick(at(t))) said.push(t);
  expect(said).toEqual([4000, 8000, 12_000]);
});

test('a sent turn gives the next one its own three', () => {
  const f = make();
  for (let t = 0; t <= 20_000; t += 100) f.tick(at(t));
  f.tick(at(20_100, { phase: 'saying' }));
  f.tick(at(21_000));
  expect(f.tick(at(25_000))).toBe(LINE);
});

test('switched off it stays silent', () => {
  const f = new Floor({ quietMs: 4000, maxPerTurn: 0, line: LINE });
  f.tick(at(0));
  expect(f.tick(at(9000))).toBeNull();
});
