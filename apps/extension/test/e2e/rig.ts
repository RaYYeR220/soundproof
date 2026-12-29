import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { type BrowserContext, chromium, type Page, type Worker } from 'playwright';

/** Chromium with the test build of the extension, and a WebRTC stand-in for Sign-Speak that the caller scripts. */
export interface Rig {
  context: BrowserContext;
  background: Worker;
  id: string;
  sessions(): number;
  /** Sends one Sign-Speak event to the extension. */
  tell(event: object): Promise<unknown>;
  /** Runs an expression inside the stand-in. */
  peer<T>(expression: string): Promise<T>;
  signed(text: string): Promise<void>;
  open(url: string): Promise<{ site: Page; panel: Page; state: ReturnType<Page['locator']>; close(): Promise<void> }>;
  close(): Promise<void>;
}

export const SITE = 'http://127.0.0.1:4621';
const here = import.meta.dirname;
const EXTENSION = path.resolve(here, '../../.output/chrome-mv3-test');

/** 0.4 s of a loud tone, standing in for the voice our server makes. */
function tone(): Buffer {
  const n = 6_400;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16_000, 24); b.writeUInt32LE(32_000, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.sin((i * 2 * Math.PI * 440) / 16_000) * 26_000, 44 + i * 2);
  return b;
}

export async function startRig(o: { voice?: (text: string) => Promise<Buffer>; args?: string[] } = {}): Promise<Rig> {
  let minted = 0;
  const serve = (port: number) =>
    new Promise<Server>((ok) => {
      const s = createServer(async (req, res) => {
        const url = req.url!.split('?')[0]!;
        if (url === '/api/session') {
          minted++;
          return res.setHeader('content-type', 'application/json').end(JSON.stringify({ client_secret: 'test', ice_servers: [] }));
        }
        if (url === '/api/say') {
          let body = '';
          for await (const part of req) body += part;
          const sound = o.voice ? await o.voice(JSON.parse(body).text) : tone();
          return res.setHeader('content-type', 'audio/mpeg').end(sound);
        }
        const file = await readFile(path.join(here, 'sites', url)).catch(() => null);
        if (!file) return res.writeHead(404).end();
        res.setHeader('content-type', url.endsWith('.js') ? 'text/javascript' : 'text/html');
        // The strictest thing a real site does: only its own scripts, no blobs.
        if (url === '/voice.html') res.setHeader('content-security-policy', "default-src 'none'; script-src 'self'; media-src 'none'");
        res.end(file);
      }).listen(port, () => ok(s));
    });
  const servers = await Promise.all([serve(4621), serve(4622)]);

  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    locale: 'en-US',
    viewport: { width: 1280, height: 900 },
    args: [
      `--disable-extensions-except=${EXTENSION}`, `--load-extension=${EXTENSION}`,
      '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns',
      ...(o.args ?? []),
    ],
  });
  const background = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(background.url()).host;
  const standIn = await context.newPage();
  await standIn.goto(`${SITE}/peer.html`);
  const peer = <T>(expression: string) => standIn.evaluate(expression) as Promise<T>;
  await context.route('https://api.sign-speak.com/v1/realtime/calls**', async (route) => {
    const r = route.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'location' };
    if (r.method() === 'POST')
      return route.fulfill({ status: 201, headers: { ...headers, location: '/v1/realtime/calls/one' }, body: await peer(`answer(${JSON.stringify(r.postData())})`) });
    if (r.method() === 'PATCH') await peer(`candidates(${JSON.stringify(r.postData())})`);
    return route.fulfill({ status: 204, headers });
  });
  await background.evaluate(() => chrome.storage.local.set({ consent: true }));

  const tell = (event: object) => peer(`tell(${JSON.stringify(event)})`);
  return {
    context, background, id, peer, tell,
    sessions: () => minted,
    async signed(text) {
      await tell({ type: 'sign_activity_detection.activity', state: 'signing' });
      await tell({ type: 'slr.transcript.done', item_id: text, segments: [{ id: 'seg_1', text }] });
      await tell({ type: 'sign_activity_detection.activity', state: 'idle' });
    },
    async open(url) {
      const site = await context.newPage();
      await site.goto(url, { waitUntil: 'domcontentloaded' });
      const tab = await background.evaluate(async (u) => (await chrome.tabs.query({})).find((t) => t.url === u)!.id, site.url());
      const panel = await context.newPage();
      await panel.goto(`chrome-extension://${id}/panel.html?tab=${tab}`);
      const state = panel.locator('.sp-state strong');
      await state.filter({ hasText: 'Ready' }).waitFor();
      return { site, panel, state, close: async () => (await panel.close(), await site.close()) };
    },
    async close() {
      await context.close();
      servers.forEach((s) => s.close());
    },
  };
}
