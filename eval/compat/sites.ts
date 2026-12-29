import type { Page } from 'playwright';

export interface Site {
  name: string;
  url: string;
  /** How the site takes voice. */
  takes: 'recognition' | 'microphone';
  phrase: string;
  /** Before anything else: the cookie question. */
  first?(p: Page): Promise<unknown>;
  /** What a visitor clicks to start talking. */
  start(p: Page): Promise<unknown>;
  /** Some sites wait for a click when the person has finished. */
  finish?(p: Page): Promise<unknown>;
  /** What the site made of it, read from the page itself. */
  result(p: Page): Promise<string | null | undefined>;
}

const button = (name: RegExp) => (p: Page) => p.getByRole('button', { name }).first().click();
/** Everything typed into the page, whatever kind of box it uses. */
const typed = (p: Page) =>
  p.evaluate(() => [...document.querySelectorAll<HTMLTextAreaElement>('textarea, [contenteditable=true]')].map((e) => e.value ?? e.innerText).join(' '));
const query = (key: string) => async (p: Page) => new URL(p.url()).searchParams.get(key);
/** Cookie questions: always the answer that shares least. */
const reject = (p: Page) =>
  p.getByRole('button', { name: /^reject|only necessary/i }).first().click({ timeout: 4_000 }).then(() => p.waitForTimeout(1_500), () => {});

export const SITES: Site[] = [
  {
    name: 'Google Search', url: 'https://www.google.com/?hl=en', takes: 'recognition',
    phrase: 'What time does the library close today?',
    first: reject,
    start: (p) => p.getByRole('button', { name: /search by voice/i }).first().click(),
    result: query('q'),
  },
  {
    name: 'Google Translate', url: 'https://translate.google.com/?sl=en&tl=es&hl=en', takes: 'recognition',
    phrase: 'Where is the train station?',
    first: reject,
    start: (p) => p.getByRole('button', { name: /translate by voice/i }).first().click(),
    result: (p) => p.locator('textarea').first().inputValue(),
  },
  {
    name: 'Perplexity dictation', url: 'https://www.perplexity.ai/', takes: 'microphone',
    phrase: 'How long does a passport renewal take?',
    start: button(/^dictation$/i),
    finish: button(/stop|done|finish|submit|dictation/i),
    result: typed,
  },
  {
    name: 'Bing Translator', url: 'https://www.bing.com/translator?from=en&to=es&setlang=en', takes: 'microphone',
    phrase: 'Where is the train station?',
    start: (p) => p.locator('#tta_mic, .tta_mic, [aria-label*="speak to translate" i], [title*="speak to translate" i]').locator('visible=true').first().click(),
    result: typed,
  },
  {
    name: 'Brave Search', url: 'https://search.brave.com/', takes: 'microphone',
    phrase: 'What time does the library close today?',
    start: button(/start voice input/i),
    // The button pulses, and at this width another one sits on top of it, so it is pressed directly.
    finish: (p) => p.getByRole('button', { name: /^send$/i }).last().evaluate((b: HTMLElement) => b.click()),
    result: query('q'),
  },
  {
    name: 'dictation.io', url: 'https://dictation.io/speech', takes: 'recognition',
    phrase: 'Please move my appointment to Thursday.',
    start: (p) => p.locator('.btn-mic').first().click(),
    result: (p) => p.locator('.ql-editor').innerText(),
  },
  {
    name: 'Speechnotes', url: 'https://speechnotes.co/dictate/', takes: 'recognition',
    phrase: 'Please move my appointment to Thursday.',
    start: (p) => p.locator('#start_button, #mic, .mic').first().click(),
    result: (p) => p.locator('#results_box, #final_textarea, textarea').first().inputValue(),
  },
  {
    name: 'Chrome Web Speech demo', url: 'https://www.google.com/intl/en/chrome/demos/speech.html', takes: 'recognition',
    phrase: 'My internet stopped working this morning.',
    start: (p) => p.locator('#start_button').click(),
    result: (p) => p.locator('#final_span').innerText(),
  },
  {
    name: 'MDN speech color changer', url: 'https://mdn.github.io/dom-examples/web-speech-api/speech-color-changer/', takes: 'recognition',
    phrase: 'Teal.',
    start: button(/start recognition/i),
    result: (p) => p.locator('.output').innerText(),
  },
];

/** Looked at and left out: nothing to press in a browser that is not signed in. */
export const LEFT_OUT = [
  { name: 'DeepL Translator', why: 'speech needs an account' },
  { name: 'Bing search', why: 'shows no microphone in the Chromium this script runs; took a stand-in microphone in Chrome in an early test, Dec 27' },
  { name: 'YouTube search', why: 'shows no microphone in the Chromium this script runs' },
  { name: 'ChatGPT dictation', why: 'turns automated browsers away; took a stand-in microphone in Chrome in an early test, Dec 27' },
];
