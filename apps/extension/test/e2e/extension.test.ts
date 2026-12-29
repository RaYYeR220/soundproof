import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { type BrowserContext, chromium, type Page, type Worker } from 'playwright';

const here = import.meta.dirname;
const SITE = 'http://127.0.0.1:4621';
const EXTENSION = path.resolve(here, '../../.output/chrome-mv3-test');

let servers: Server[];
let context: BrowserContext;
let background: Worker;
let id: string;
let peer: Page;
let minted = 0;

/** 0.4 s of a loud tone, standing in for the voice our server makes. */
function voice(): Buffer {
  const n = 6_400;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16_000, 24); b.writeUInt32LE(32_000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin((i * 2 * Math.PI * 440) / 16_000) * 26_000, 44 + i * 2);
  return b;
}

const serve = (port: number) =>
  new Promise<Server>((ok) => {
    const s = createServer(async (req, res) => {
      const url = req.url!.split('?')[0]!;
      if (url === '/api/session') {
        minted++;
        return res.setHeader('content-type', 'application/json').end(JSON.stringify({ client_secret: 'test', ice_servers: [] }));
      }
      if (url === '/api/say') return res.setHeader('content-type', 'audio/wav').end(voice());
      const file = await readFile(path.join(here, 'sites', url)).catch(() => null);
      if (!file) return res.writeHead(404).end();
      res.setHeader('content-type', url.endsWith('.js') ? 'text/javascript' : 'text/html');
      // The strictest thing a real site does: only its own scripts, no blobs.
      if (url === '/voice.html') res.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; media-src 'none'");
      res.end(file);
    }).listen(port, () => ok(s));
  });

beforeAll(async () => {
  servers = await Promise.all([serve(4621), serve(4622)]);
  context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`,
      '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns',
    ],
  });
  background = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  id = new URL(background.url()).host;
  peer = await context.newPage();
  await peer.goto(`${SITE}/peer.html`);
  await context.route('https://api.sign-speak.com/v1/realtime/calls**', async (route) => {
    const r = route.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'location' };
    if (r.method() === 'POST')
      return route.fulfill({ status: 201, headers: { ...headers, location: '/v1/realtime/calls/one' }, body: await peer.evaluate((sdp) => (window as any).eval('answer')(sdp), r.postData()!) });
    if (r.method() === 'PATCH') await peer.evaluate((f) => (window as any).eval('candidates')(f), r.postData()!);
    return route.fulfill({ status: 204, headers });
  });
  await background.evaluate(() => chrome.storage.local.set({ consent: true }));
}, 60_000);
afterAll(async () => {
  await context?.close();
  servers?.forEach((s) => s.close());
});

const tell = (event: object) => peer.evaluate((e) => (window as any).eval('tell')(e), event);
const got = () => peer.evaluate(() => (window as any).eval('got') as { type: string }[]);

async function open(url: string) {
  const site = await context.newPage();
  await site.goto(url);
  const tab = await background.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)!.id, url);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${id}/panel.html?tab=${tab}`);
  const state = panel.locator('.sp-state strong');
  await state.filter({ hasText: 'Ready' }).waitFor();
  return { site, panel, state, close: async () => (await panel.close(), await site.close()) };
}
async function signed(text: string) {
  await tell({ type: 'sign_activity_detection.activity', state: 'signing' });
  await tell({ type: 'slr.transcript.done', item_id: text, segments: [{ id: 'seg_1', text }] });
  await tell({ type: 'sign_activity_detection.activity', state: 'idle' });
}

test('a strict site with speech recognition hears what was signed and approved', async () => {
  const { site, panel, state, close } = await open(`${SITE}/voice.html`);
  expect(id).toBe('molncodnaliioekajpgjbhbdgiheffma');
  await site.getByRole('button', { name: 'Talk' }).click();
  await state.filter({ hasText: 'Sign when you like' }).waitFor();
  await signed('Red running shoes.');
  await panel.locator('#sp-draft').waitFor();
  expect(await site.locator('#heard').innerText()).toBe('');
  await panel.locator('#sp-draft').fill('Red running shoes, size 9.');
  await panel.getByRole('button', { name: /^Send to/ }).click();
  await site.locator('#heard', { hasText: 'Red running shoes, size 9.' }).waitFor();
  await panel.locator('.sp-log li[data-who=site]', { hasText: 'Results for Red running shoes, size 9.' }).waitFor();
  await close();
});

test('a voice widget in another company’s frame hears it through its microphone, and its answer comes back', async () => {
  const { site, panel, state, close } = await open(`${SITE}/shop.html`);
  const widget = site.frameLocator('iframe');
  await widget.getByRole('button', { name: 'Call' }).click();
  await state.filter({ hasText: 'Sign when you like' }).waitFor();
  expect(await widget.locator('#mic').innerText()).toBe('Soundproof');
  expect(Number(await widget.locator('#peak').innerText())).toBeLessThan(0.05);
  await signed('Is it in stock?');
  await panel.getByRole('button', { name: /^Send to/ }).click();
  await expect.poll(async () => Number(await widget.locator('#peak').innerText()), { timeout: 5_000 }).toBeGreaterThan(0.3);

  await peer.evaluate(() => void (window as any).eval('loud = 0'));
  await widget.getByRole('button', { name: 'Reply' }).click();
  await state.filter({ hasText: 'is speaking' }).waitFor();
  await expect.poll(() => peer.evaluate(() => (window as any).eval('loud') as number), { timeout: 5_000 }).toBeGreaterThan(0.2);
  await tell({ type: 'asr.transcript.done', item_id: 'a1', text: 'Yes, two left.' });
  await panel.locator('.sp-log li[data-who=site]', { hasText: 'Yes, two left.' }).waitFor();
  await close();
});

test('closing the panel gives the site its real microphone back', async () => {
  const { site, close, panel } = await open(`${SITE}/shop.html`);
  await panel.close();
  const widget = site.frameLocator('iframe');
  await site.waitForTimeout(300);
  await widget.getByRole('button', { name: 'Call' }).click();
  await widget.locator('#mic', { hasText: /./ }).waitFor();
  expect(await widget.locator('#mic').innerText()).not.toBe('Soundproof');
  await close().catch(() => {});
});

test('a page that reloads mid-session is ready again', async () => {
  const { site, state, close } = await open(`${SITE}/voice.html`);
  await site.reload();
  await site.waitForTimeout(500);
  await site.getByRole('button', { name: 'Talk' }).click();
  await state.filter({ hasText: 'Sign when you like' }).waitFor();
  await close();
});

test('it declines where the rules say so, and starts no session', async () => {
  const before = minted;
  await context.route('https://www.police.uk/', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Police</title>' }));
  const site = await context.newPage();
  await site.goto('https://www.police.uk/');
  const tab = await background.evaluate(async () => (await chrome.tabs.query({})).find((t) => t.url?.includes('police.uk'))!.id);
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${id}/panel.html?tab=${tab}`);
  await panel.getByRole('heading', { name: 'Soundproof stays off here' }).waitFor();
  expect(minted).toBe(before);
  expect((await got()).filter((m) => m.type === 'slr.start').length).toBeGreaterThan(0);
});
