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
const TURNS = ['Internet stopped', 'Send a technician', 'Thank you'];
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
const link: string[] = [];
await p.exposeFunction('soundproofLink', (line: string) => link.push(`${((Date.now() - started) / 1000).toFixed(0)}s ${line}`));
await p.addInitScript(() => {
  if (window !== window.top) return;
  const Native = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Native {
    constructor(c?: RTCConfiguration) {
      super(c);
      let before = 0;
      const t = setInterval(async () => {
        if (this.connectionState === 'closed') return clearInterval(t);
        for (const s of (await this.getStats()).values())
          if (s.type === 'outbound-rtp' && s.kind === 'video') {
            (window as any).soundproofLink(`${Math.round(((s.bytesSent - before) * 8) / 2000)}kbps ${s.framesPerSecond}fps ${s.qualityLimitationReason}`);
            before = s.bytesSent;
          }
      }, 2000);
    }
  };
});
/** Hangs up like a person closing the tab. A browser that just dies keeps its place at Sign-Speak. */
async function leave() {
  await p.close().catch(() => {});
  await new Promise((r) => setTimeout(r, 1_000));
  await browser.close();
}
const call = p.frameLocator('iframe').getByRole('button', { name: /start a call|call/i }).first();

try {
  if (arm === 'silence') {
    // Signing at a plain microphone is silence, so silence is what this arm sends.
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
      await p.getByRole('switch', { name: /ask voice agents to wait/i }).uncheck();
    }
    await call.click();
    await state.filter({ hasText: 'answered' }).waitFor({ timeout: 25_000 });
    for (const turn of TURNS) {
      log('signs', turn);
      await p.getByRole('button', { name: turn }).click();
      const draft = p.locator('.sp-phrase textarea, #sp-draft').first();
      await draft.waitFor({ timeout: 20_000 });
      drafts.push(await draft.inputValue());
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
} catch (e) {
  console.log('stopped:', (e as Error).message.split('\n')[0]);
  console.log(link.slice(-12).join('\n'));
  await p.screenshot({ path: 'stopped.png' }).catch(() => {});
  await leave();
  process.exit(1);
}
await leave();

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
  /** The vendor writes a silent caller turn as "...". This counts how often the agent spoke into one. */
  intoSilence: said.filter((t, i) => t.who === 'agent' && said[i - 1]?.who === 'caller' && !/[a-z]/i.test(said[i - 1]!.text)).length,
  delivered: drafts.filter((d) => heard.replace(/[^a-z ]/g, '').includes(d.toLowerCase().replace(/[^a-z ]/g, ''))).length,
  said,
};
for (const t of said) console.log(`  ${t.at}s ${t.who}: ${t.text}`);
console.log(JSON.stringify({ ...row, said: undefined }));
const rows = JSON.parse(await readFile(OUT, 'utf8').catch(() => '[]'));
await writeFile(OUT, `${JSON.stringify([...rows, row], null, 2)}\n`);
process.exit(0);
