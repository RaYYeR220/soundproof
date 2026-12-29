import { readFile, writeFile } from 'node:fs/promises';

/** Writes the result tables into README.md, so no number in it is typed by hand. */
const json = async (f) => JSON.parse(await readFile(new URL(`../eval/results/${f}.json`, import.meta.url), 'utf8'));
const table = (head, rows) => [head, head.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');
const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);

const calls = await json('agent');
const ARMS = {
  silence: 'A plain microphone, which hears silence',
  'no-line': 'Soundproof, waiting line off',
  line: '**Soundproof**',
};
const agent = [
  `A stock ElevenLabs voice agent, in the vendor's own widget. ${calls.length} calls on ${calls[0].date}, counted from the vendor's transcripts. In each call three sentences are signed; the plain microphone gets none of them by nature.`,
  '',
  table(
    ['', 'Calls', 'Sentences the agent got', 'Times it talked into the silence'],
    Object.entries(ARMS).map(([arm, name]) => {
      const rows = calls.filter((c) => c.arm === arm);
      return [name, rows.length, `${sum(rows, 'delivered')} of ${rows.length * 3}`, sum(rows, 'intoSilence')];
    }),
  ),
].join('\n');

const { rows, leftOut, date } = await json('compat');
const took = rows.filter((r) => r.works);
const quoted = (s) => (s ? `"${s.replace(/\s+/g, ' ').trim().slice(0, 80)}"` : 'nothing arrived');
const compat = [
  `**${took.length === rows.length ? `All ${rows.length}` : `${took.length} of ${rows.length}`} public sites we tried took the approved text**, unmodified, on ${date}, with the extension as it is downloaded. ${took.filter((r) => r.reloaded).length} of them needed one reload after the first click on the icon, because they look for speech recognition while loading.`,
  '',
  table(
    ['Site', 'Listens through', 'We sent', 'What the site shows'],
    rows.map((r) => [`[${r.site}](${r.url})`, r.takes === 'recognition' ? 'speech recognition' : 'microphone', `"${r.phrase}"`, quoted(r.got)]),
  ),
  '',
  `Left out: ${leftOut.map((l) => `${l.name} (${l.why})`).join(', ')}.`,
].join('\n');

const file = new URL('../README.md', import.meta.url);
let text = await readFile(file, 'utf8');
for (const [name, body] of Object.entries({ agent, compat }))
  text = text.replace(new RegExp(`<!-- ${name} -->[\\s\\S]*?<!-- /${name} -->`), `<!-- ${name} -->\n${body}\n<!-- /${name} -->`);
await writeFile(file, text);
