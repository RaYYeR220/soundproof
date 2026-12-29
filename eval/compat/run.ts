import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import type { Page } from 'playwright';
import { startRig } from '../../apps/extension/test/e2e/rig.ts';
import { LEFT_OUT, SITES, type Site } from './sites.ts';

/**
 * Does approved text reach voice sites nobody changed? Uses the build people download, and its icon is
 * clicked the way they click it. The recognition result is written by this
 * script, so the table is about delivery. Reading ASL is measured elsewhere.
 *
 *   SIGN_SPEAK_API_KEY=... pnpm compat [parts of site names] [--shots folder]
 */
const { values: { shots }, positionals: only } = parseArgs({ allowPositionals: true, options: { shots: { type: 'string' } } });
const OUT = path.join(import.meta.dirname, '../results/compat.json');

const voices = new Map<string, Buffer>();
async function voice(text: string): Promise<Buffer> {
  const have = voices.get(text);
  if (have) return have;
  const res = await fetch('https://api.sign-speak.com/v1/audio/speech', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.SIGN_SPEAK_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ input: text, voice: 'default-female' }),
  });
  if (!res.ok) throw new Error(`voice ${res.status}`);
  const sound = Buffer.from(await res.arrayBuffer());
  voices.set(text, sound);
  return sound;
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
/** Share of the words that arrived, in order. A site's own recogniser may spell one differently. */
function arrived(want: string, got: string): number {
  const have = plain(got);
  let at = 0;
  const hits = plain(want).filter((w) => {
    const i = have.indexOf(w, at);
    if (i >= 0) at = i + 1;
    return i >= 0;
  });
  return hits.length / plain(want).length;
}

/** The phrase as the site shows it, without what was on the page before. */
function shown(want: string, got: string): string {
  const [a, b] = plain(want);
  const at = got.toLowerCase().search(new RegExp(`\\b${a}\\b${b ? `\\W+${b}\\b` : ''}`));
  return at < 0 ? got : got.slice(at).trim();
}

const read = (s: Site, p: Page) => s.result(p).then((r) => r?.trim() ?? '', () => '');
async function wait(s: Site, p: Page, ms: number): Promise<string> {
  const until = Date.now() + ms;
  let got = '';
  while (Date.now() < until) {
    got = await read(s, p);
    if (arrived(s.phrase, got) >= 0.8) return got;
    await p.waitForTimeout(250);
  }
  return got;
}

const rig = await startRig({ voice });
rig.context.setDefaultTimeout(12_000);
const rows: object[] = [];
for (const s of SITES.filter((x) => !only.length || only.some((o) => x.name.toLowerCase().includes(o.toLowerCase())))) {
  const row: Record<string, unknown> = { site: s.name, url: s.url, takes: s.takes, phrase: s.phrase };
  const before = new Set(rig.context.pages());
  let site: Page | undefined;
  let words = async () => '';
  try {
    const { site: p, panel, state } = await rig.open(s.url, s.first?.bind(s));
    site = p;
    words = () => state.innerText({ timeout: 500 });
    await p.bringToFront();
    await p.waitForTimeout(3_000);
    const heard = () => state.filter({ hasText: /Sign when you like|answered/ }).waitFor({ timeout: 7_000 });
    await s.start(p);
    // Some sites pick their recogniser while loading, before the click on our icon. The panel offers a reload.
    row.reloaded = await heard().then(() => false, () => true);
    if (row.reloaded) {
      await panel.getByRole('button', { name: 'Reload the page' }).click();
      await p.waitForLoadState('load', { timeout: 8_000 }).catch(() => {});
      await p.waitForTimeout(3_000);
      await s.start(p);
      await heard();
    }
    await rig.signed(s.phrase);
    await panel.getByRole('button', { name: /^Send to/ }).click();
    await state.filter({ hasText: /Waiting for|Ready|speaking/ }).waitFor({ timeout: 15_000 });
    // The site's own recogniser runs a little behind the sound.
    if (s.finish) await p.waitForTimeout(1_500).then(() => s.finish!(p)).catch(() => {});
    row.got = await wait(s, p, 10_000);
    row.words = arrived(s.phrase, row.got as string);
    row.works = (row.words as number) >= 0.8;
    row.got = shown(s.phrase, row.got as string);
  } catch (e) {
    row.works = false;
    row.why = (e as Error).message.split('\n')[0]!.slice(0, 160);
    row.panel = await words().catch(() => '');
  }
  if (shots) await site?.screenshot({ path: path.join(shots, `${s.name}.png`) }).catch(() => {});
  for (const p of rig.context.pages()) if (!before.has(p)) await p.close();
  console.log(JSON.stringify(row));
  rows.push(row);
}
await rig.close();
if (!only.length) {
  await mkdir(path.dirname(OUT), { recursive: true });
  await writeFile(OUT, `${JSON.stringify({ date: new Date().toISOString().slice(0, 10), rows, leftOut: LEFT_OUT }, null, 2)}\n`);
}
process.exit(0);
