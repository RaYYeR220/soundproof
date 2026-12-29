import type { ControllerState } from 'soundproof';
import { blank } from 'soundproof';
import { answerOnStage, byTurn } from '../src/panel';
import { cameraProblem, canResume, guide, headline, label } from '../src/words';

const state = (turn: Partial<ControllerState['turn']> = {}, over: Partial<ControllerState> = {}): ControllerState => ({
  turn: { ...blank(), ...turn }, call: 'ready', position: null, reason: null, site: null, via: null, mode: 'check',
  avatar: false, avatarSigning: false, reading: false, manual: false, heldSince: null, sendAt: null, voiceFailed: false, weakLink: false, ...over,
});
const you = { who: 'you' as const, text: 'Hi.' };
const site = { who: 'site' as const, id: 'a', text: 'Hello.' };

test.each<[string, ControllerState]>([
  ['Not connected', state({}, { call: 'off' })],
  ['Connecting', state({}, { call: 'connecting' })],
  ["You're number 3 in line", state({}, { call: 'waiting', position: 3 })],
  ['Ready. Start the call on Acme', state()],
  ['Ready. Sign when you like', state({ siteListening: true })],
  ['Signing. Acme is waiting', state({ phase: 'signing', siteListening: true }, { reading: true })],
  ['Signing', state({ phase: 'signing' }, { reading: true })],
  ['Reading your signing', state({ phase: 'signing', siteListening: true })],
  ['Check your English. Acme is waiting', state({ phase: 'checking', draft: 'Hi.', siteListening: true })],
  ["Check your English. Acme isn't listening yet", state({ phase: 'checking', draft: 'Hi.' })],
  ['Sending to Acme', state({ phase: 'saying', draft: 'Hi.' })],
  ['Waiting for Acme to answer', state({ log: [site, you] })],
  ['Acme is speaking', state({ siteSpeaking: true, log: [you] })],
  ['Acme answered. Sign when you like', state({ phase: 'reading', siteListening: true, log: [you, site] })],
  ["I couldn't read that. Please sign it again", state({ missed: true, siteListening: true })],
  ['Acme already has your real microphone. End its call and start it again', state({}, { site: { url: '', title: '', midCall: true } })],
  ['The connection was lost. Your text is still here', state({}, { call: 'ended', reason: 'network' })],
])('%s', (words, s) => expect(headline(s, 'Acme')).toBe(words));

test('text waiting to be checked stays in the headline even when the call is over', () => {
  expect(headline(state({ phase: 'checking', draft: 'Hi.' }, { call: 'ended', reason: 'time' }), 'Acme')).toMatch(/^Check your English/);
});

const phrase = (read: string, text = read) => ({ id: read, read, text });

test.each<[string, RegExp, ControllerState, boolean?]>([
  ['a dead voice comes first', /voice for this site/, state({}, { voiceFailed: true, weakLink: true })],
  ['then the connection', /connection is thin/, state({}, { weakLink: true }), true],
  ['then the light', /Turn on a light/, state({ siteListening: true }), true],
  ['no call yet, no complaints about light', /^$/, state({}, { call: 'off' }), true],
  ['where to start', /Turn to Acme/, state()],
  ['how to sign', /Just start/, state({ siteListening: true })],
  ['how to stop, by hand', /I'm done/, state({ phase: 'signing' }, { reading: true, manual: true })],
  ['how to stop, by itself', /Rest your hands/, state({ phase: 'signing' }, { reading: true })],
  ['sending into a gap', /As soon as Acme stops talking/, state({ phase: 'saying', siteSpeaking: true })],
  ['sending out loud', /next gap/, state({ phase: 'saying', siteListening: true }, { via: 'microphone' })],
  ['sending text', /^$/, state({ phase: 'saying', siteListening: true }, { via: 'recognition' })],
  ['checking', /Change a word/, state({ phase: 'checking' })],
  ['checking after a miss', /couldn't read the last part/, state({ phase: 'checking', missed: true })],
])('guide: %s', (_, words, s, dark = false) => expect(guide(s, 'Acme', dark)).toMatch(words));

test('the English is labelled for what it is', () => {
  expect(label(state())).toBe('Your English');
  expect(label(state({ phase: 'signing', live: 'Please' }))).toBe('First guess, still reading');
  expect(label(state({ phase: 'checking', phrases: [phrase('Two pizza.')] }))).toBe('Check it before it goes');
  expect(label(state({ phase: 'checking', phrases: [phrase('Two pizza.', 'Two pizzas.')] }))).toBe('Corrected by you');
  expect(label(state({ log: [you, site] }))).toBe('You signed');
});

test('an answer written down in pieces is shown as one', () => {
  expect(byTurn([site, { ...site, id: 'b', text: 'How can I help?' }, you, site])).toEqual([
    { who: 'site', text: 'Hello. How can I help?' },
    { who: 'you', text: 'Hi.' },
    { who: 'site', text: 'Hello.' },
  ]);
});

test('the waiting line and its reply do not push the answer off the stage', () => {
  const line = { who: 'soundproof' as const, text: "One moment please, I'm not done yet." };
  const patience = { who: 'site' as const, id: 'p', text: 'Take your time.' };
  expect(answerOnStage([site, you])).toBeNull();
  expect(answerOnStage([you, site, line, patience, line, patience])).toBe('Hello.');
  expect(answerOnStage([you, line, patience])).toBe('Take your time.');
  expect(answerOnStage([you, site, { ...site, id: 'b', text: 'How can I help?' }])).toBe('Hello. How can I help?');
});

test('a used-up budget can’t be resumed, a lost connection can', () => {
  expect([canResume('budget'), canResume('visitor-cap'), canResume('network'), canResume(null)]).toEqual([false, false, true, true]);
});

test.each([['NotAllowedError', 'blocked'], ['NotFoundError', "can't find"], ['NotReadableError', 'Another app'], ['Boom', "didn't start"]])(
  'camera: %s', (name, words) => expect(cameraProblem(Object.assign(new Error(), { name }))).toContain(words),
);
