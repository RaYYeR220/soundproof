import { installSpeechTap } from '../../src/speech';
import { sleep } from './audio';

let undo = () => {};
let armed = true;
let said: string[] = [];
let speaking: boolean[] = [];
beforeEach(() => {
  armed = true;
  said = [];
  speaking = [];
  undo = installSpeechTap(window, { active: () => armed }, (t) => said.push(t), (on) => speaking.push(on));
});
afterEach(() => undo());

function utter(text: string) {
  const u = new SpeechSynthesisUtterance(text);
  const seen: string[] = [];
  for (const n of ['start', 'end', 'error']) u.addEventListener(n, () => seen.push(n));
  speechSynthesis.speak(u);
  return seen;
}

test('a spoken reply arrives as text and the site still gets start and end', async () => {
  const seen = utter('Your order ships tomorrow.');
  expect(speechSynthesis.speaking).toBe(true);
  await sleep(1200);
  expect(said).toEqual(['Your order ships tomorrow.']);
  expect(seen).toEqual(['start', 'end']);
  expect(speechSynthesis.speaking).toBe(false);
});

test('queued replies stay in order', async () => {
  utter('One.');
  utter('Two.');
  await sleep(1500);
  expect(said).toEqual(['One.', 'Two.']);
  expect(speaking).toEqual([true, true, false]);
});

test('cancel ends the current reply the way the browser does', async () => {
  const seen = utter('A long reply that the site changes its mind about.');
  await sleep(30);
  speechSynthesis.cancel();
  await sleep(30);
  expect(seen).toEqual(['start', 'error']);
  expect(speaking).toEqual([true, false]);
  expect(speechSynthesis.speaking).toBe(false);
});

test('switched off, the browser speaks as usual', () => {
  armed = false;
  const real = vi.spyOn(SpeechSynthesis.prototype, 'speak');
  undo();
  const spy = vi.fn();
  SpeechSynthesis.prototype.speak = spy;
  undo = installSpeechTap(window, { active: () => armed }, (t) => said.push(t));
  utter('Hello');
  expect(spy).toHaveBeenCalledOnce();
  expect(said).toEqual([]);
  undo();
  real.mockRestore();
});
