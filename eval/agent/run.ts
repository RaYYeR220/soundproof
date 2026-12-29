import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

/**
 *   ELEVENLABS_API_KEY=... ELEVENLABS_AGENT_ID=... node agent/run.ts <silence|no-line|line> [site]
 *
 * Needs the web app running (pnpm --filter web dev). Costs about one minute of ElevenLabs time a call.
 */
const [arm = 'line', base = 'http://localhost:4610'] = process.argv.slice(2);
const { ELEVENLABS_API_KEY: key = '', ELEVENLABS_AGENT_ID: agent = '' } = process.env;
const OUT = path.join(import.meta.dirname, '../results/agent.json');
const TURNS = ['My internet stopped', 'Can you send a technician', 'Thank you for your help'];
const CHECK_MS = 6_000;

const vendor = async (p: string) =>
  (await fetch(`https://api.elevenlabs.io/v1/convai${p}`, { headers: { 'xi-api-key': key } })).json() as Promise<any>;

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${path.join(import.meta.dirname, "../silence.wav")}`],
});
const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
// The vendor's embed code as the vendor gives it. Only the first script is ours.
await p.route('**/sites/agent.html', (r) =>
  r.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><title>Northwind Internet</title>${arm === 'silence' ? '' : '<script src="/soundproof-page.js"></script>'}
      <elevenlabs-convai agent-id="${agent}"></elevenlabs-convai>
      <script src="https://unpkg.com/@elevenlabs/convai-widget-embed" async type="text/javascript"></script>`,
  }),
);
const started = Date.now();
const log = (...a: unknown[]) => console.log(((Date.now() - started) / 1000).toFixed(1), ...a);
const drafts: string[] = [];
const call = p.frameLocator('iframe').getByRole('button', { name: /start a call|call/i }).first();

if (arm === 'silence') {
  await p.goto(`${base}/sites/agent.html`);
  await p.getByRole('button', { name: /start a call|call/i }).first().click();
  await p.waitForTimeout(40_000);
} else {
  await p.goto(`${base}/try`);
  await p.getByRole('radio', { name: 'Voice agent' }).check();
  await p.getByRole('button', { name: /sample signer/ }).click();
  const state = p.locator('.sp-state strong');
  await state.filter({ hasText: 'Ready' }).waitFor({ timeout: 30_000 });
  if (arm === 'no-line') {
    await p.getByText('Settings').click();
    await p.getByRole('checkbox', { name: /ask voice agents to wait/i }).uncheck();
  }
  await call.click();
  await state.filter({ hasText: 'answered' }).waitFor({ timeout: 25_000 });
  for (const turn of TURNS) {
    log('signs', turn);
    await p.getByRole('button', { name: turn }).click();
    await p.waitForSelector('#sp-draft', { timeout: 20_000 });
    drafts.push(await p.inputValue('#sp-draft'));
    log('read as', drafts.at(-1));
    await p.waitForTimeout(CHECK_MS);
    await p.getByRole('button', { name: /^Send to/ }).click();
    const answers = await p.locator('.sp-log li').count();
    await p.waitForFunction((n) => {
      const all = document.querySelectorAll('.sp-log li');
      return all.length > n + 1 && all[all.length - 1]!.getAttribute('data-who') === 'site';
    }, answers, { timeout: 15_000 }).catch(() => log('no answer seen'));
    await state.filter({ hasText: /answered|Sign when/ }).waitFor({ timeout: 15_000 }).catch(() => {});
  }
}
await browser.close();

// The vendor needs a moment to finish its own record.
let c: any;
for (let i = 0; i < 15; i++) {
  await new Promise((r) => setTimeout(r, 2_000));
  const { conversations } = await vendor(`/conversations?agent_id=${agent}&page_size=1`);
  if (conversations?.[0]?.start_time_unix_secs * 1000 < started - 5_000) continue;
  c = await vendor(`/conversations/${conversations[0].conversation_id}`);
  if (c.status === 'done') break;
}
const said = (c.transcript as any[]).map((t) => ({ at: t.time_in_call_secs, who: t.role === 'agent' ? 'agent' : 'caller', text: t.message })).filter((t) => t.text);
const heard = said.filter((t) => t.who === 'caller').map((t) => t.text).join(' ').toLowerCase();
const row = {
  arm, call: c.conversation_id, date: new Date(started).toISOString().slice(0, 10), seconds: c.metadata.call_duration_secs,
  drafts,
  stillThere: said.filter((t) => t.who === 'agent' && /still there|still on the line/i.test(t.text)).length,
  delivered: drafts.filter((d) => heard.replace(/[^a-z ]/g, '').includes(d.toLowerCase().replace(/[^a-z ]/g, ''))).length,
  said,
};
for (const t of said) console.log(`  ${t.at}s ${t.who}: ${t.text}`);
console.log(JSON.stringify({ ...row, said: undefined }));
const rows = JSON.parse(await readFile(OUT, 'utf8').catch(() => '[]'));
await writeFile(OUT, `${JSON.stringify([...rows, row], null, 2)}\n`);
process.exit(0);
