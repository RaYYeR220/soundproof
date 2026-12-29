import { blank, reduce, type Turn, type TurnEvent } from '../../src/turn';

const run = (...events: TurnEvent[]) => events.reduce(reduce, blank());
const seg = (id: string, text: string, status: 'tentative' | 'finalizing' | 'final') => ({ id, text, status });
const delta = (item: string, ...segments: ReturnType<typeof seg>[]): TurnEvent => ({ t: 'delta', item, segments });
const done = (item: string, ...texts: string[]): TurnEvent => ({
  t: 'done', item, segments: texts.map((text, i) => seg(`${item}-${i}`, text, 'final')),
});
const signing: TurnEvent = { t: 'signing' };
const idle: TurnEvent = { t: 'idle' };
const listening: TurnEvent = { t: 'site-listening', on: true };

test('starts with nothing to say', () => {
  expect(blank()).toMatchObject({ phase: 'ready', draft: '', settled: '', live: '', missed: false });
});

test('live text splits into what is locked and what may still change', () => {
  const t = run(signing, delta('a', seg('1', 'My internet stopped', 'final'), seg('2', 'working', 'finalizing'), seg('3', 'this', 'tentative')));
  expect(t).toMatchObject({ phase: 'signing', settled: 'My internet stopped', live: 'working this', draft: '' });
});

test('each update replaces the one before', () => {
  const t = run(signing, delta('a', seg('1', 'Please contact', 'tentative')), delta('a', seg('2', 'My internet', 'tentative')));
  expect(t.live).toBe('My internet');
});

test('live text alone can never be sent', () => {
  const t = run(listening, signing, delta('a', seg('1', 'Hello, everyone!', 'final')), { t: 'send' });
  expect(t.phase).toBe('signing');
});

test('a finished turn is there to check, phrase by phrase', () => {
  const t = run(signing, idle, done('a', 'My internet stopped.', 'It was this morning.'));
  expect(t).toMatchObject({ phase: 'checking', draft: 'My internet stopped. It was this morning.', live: '', settled: '' });
  expect(t.phrases.map((s) => s.id)).toEqual(['a-0', 'a-1']);
});

test('signing on after a pause adds to the turn instead of replacing it', () => {
  const t = run(signing, done('a', 'My internet stopped.'), signing, done('b', 'I restarted it twice.'));
  expect(t.draft).toBe('My internet stopped. I restarted it twice.');
  expect(t.phase).toBe('checking');
});

test('an edit survives late updates and later phrases', () => {
  const t = run(signing, done('a', 'Please contact us.'), { t: 'edit', at: 0, text: 'My internet stopped.' }, delta('a', seg('x', 'Please', 'final')), signing, done('b', 'Twice.'));
  expect(t.draft).toBe('My internet stopped. Twice.');
});

test('signing again starts the turn over', () => {
  const t = run(signing, done('a', 'Please contact us.'), { t: 'again' });
  expect(t).toMatchObject({ phase: 'ready', draft: '', phrases: [] });
});

test('a late result for a turn that was dropped is ignored', () => {
  const t = run(signing, delta('a', seg('1', 'Please', 'tentative')), { t: 'again' }, done('a', 'Please contact us.'));
  expect(t).toMatchObject({ phase: 'ready', draft: '' });
});

test.each([[], ['Captioned by aslcaptions.com'], ['  ']])('nothing readable says so instead of guessing: %j', (...texts) => {
  const t = run(signing, done('a', ...(texts as string[])));
  expect(t).toMatchObject({ missed: true, draft: '', phase: 'ready' });
});

test('invented phrases are cut out of a turn that has real ones', () => {
  expect(run(signing, done('a', 'Where is my order?', 'Captioned by aslcaptions.com')).draft).toBe('Where is my order?');
});

test('a missed phrase after a good one keeps the good one', () => {
  const t = run(signing, done('a', 'Where is my order?'), signing, done('b'));
  expect(t).toMatchObject({ phase: 'checking', draft: 'Where is my order?', missed: true });
});

test('the next try clears the missed notice', () => {
  expect(run(signing, done('a'), signing).missed).toBe(false);
});

test('sending needs text and a site that is listening', () => {
  const ready = run(signing, done('a', 'Where is my order?'));
  expect(reduce(ready, { t: 'send' }).phase).toBe('checking');
  const open = reduce(ready, listening);
  expect(reduce(open, { t: 'send' }).phase).toBe('saying');
  expect(reduce(reduce(open, { t: 'edit', at: 0, text: '  ' }), { t: 'send' }).phase).toBe('checking');
});

test('the text stays when the site stops listening while it is being checked', () => {
  const t = run(listening, signing, done('a', 'Where is my order?'), { t: 'site-listening', on: false });
  expect(t).toMatchObject({ phase: 'checking', draft: 'Where is my order?', siteListening: false });
});

test('a sent turn moves into the conversation with what was signed and what was said', () => {
  const t = run(listening, signing, done('a', 'I want two pizza.'), { t: 'edit', at: 0, text: 'I want two pizzas.' }, { t: 'send' }, { t: 'said', ok: true });
  expect(t).toMatchObject({ phase: 'ready', draft: '' });
  expect(t.log).toEqual([{ who: 'you', text: 'I want two pizzas.' }]);
});

test('a turn that could not be delivered comes back to be sent again', () => {
  const t = run(listening, signing, done('a', 'Hi.'), { t: 'send' }, { t: 'said', ok: false });
  expect(t).toMatchObject({ phase: 'checking', draft: 'Hi.' });
  expect(t.log).toEqual([]);
});

test('a reply grows in place, then the person has time to read it', () => {
  const t = run({ t: 'site-speaking', on: true }, { t: 'reply', id: 'r', text: 'Which' }, { t: 'reply', id: 'r', text: 'Which address is it?' }, { t: 'site-speaking', on: false });
  expect(t.log).toEqual([{ who: 'site', text: 'Which address is it?', id: 'r' }]);
  expect(t.phase).toBe('reading');
});

test('words that land after the voice stopped still get reading time', () => {
  const t = run({ t: 'site-speaking', on: true }, { t: 'site-speaking', on: false }, { t: 'reply', id: 'r', text: 'Which address?' });
  expect(t.phase).toBe('reading');
});

test('reading ends when the person starts signing or says they are done reading', () => {
  const t = run({ t: 'reply', id: 'r', text: 'Which address?' }, { t: 'site-speaking', on: false });
  expect(reduce(t, signing).phase).toBe('signing');
  expect(reduce(t, { t: 'read' }).phase).toBe('ready');
});

test('a reply that lands while the person is signing does not take the turn away', () => {
  const t = run(signing, { t: 'site-speaking', on: true }, { t: 'reply', id: 'r', text: 'Are you still there?' }, { t: 'site-speaking', on: false });
  expect(t.phase).toBe('signing');
  expect(t.log).toHaveLength(1);
});

test('the waiting line shows up in the conversation as ours, not as the person', () => {
  const t = run(signing, { t: 'waited', text: 'One moment, please. I am still signing.' });
  expect(t.log).toEqual([{ who: 'soundproof', text: 'One moment, please. I am still signing.' }]);
  expect(t.phase).toBe('signing');
});

test('hands down with no result yet stays put until the result comes', () => {
  expect(run(signing, idle).phase).toBe('signing');
});

const two = done('a', 'I want two pizza.', 'Now.');

test('what was read is kept next to what was sent, for corrections', () => {
  const t: Turn = run(listening, signing, two, { t: 'edit', at: 0, text: 'I want two pizzas.' });
  expect(t.phrases).toEqual([
    { id: 'a-0', read: 'I want two pizza.', text: 'I want two pizzas.' },
    { id: 'a-1', read: 'Now.', text: 'Now.' },
  ]);
  expect(t.draft).toBe('I want two pizzas. Now.');
});

test('a phrase signed again takes the place of the old one', () => {
  const t = run(signing, two, { t: 'redo', at: 0 }, signing, done('b', 'I want ten pizzas.'));
  expect(t).toMatchObject({ phase: 'checking', draft: 'I want ten pizzas. Now.', redo: null });
});

test('a second try that can’t be read leaves the first one where it was', () => {
  const t = run(signing, two, { t: 'redo', at: 0 }, signing, done('b'));
  expect(t).toMatchObject({ phase: 'checking', draft: 'I want two pizza. Now.', redo: null, missed: true });
});

test('after a second try, signing on adds again', () => {
  const t = run(signing, two, { t: 'redo', at: 0 }, signing, done('b', 'One.'), signing, done('c', 'Thanks.'));
  expect(t.draft).toBe('One. Now. Thanks.');
});

test('phrases can be taken out, down to none', () => {
  const t = run(signing, two, { t: 'remove', at: 0 });
  expect(t).toMatchObject({ phase: 'checking', draft: 'Now.' });
  expect(reduce(t, { t: 'remove', at: 0 })).toMatchObject({ phase: 'ready', draft: '', phrases: [] });
  expect(reduce(t, { t: 'remove', at: 5 })).toBe(t);
});
