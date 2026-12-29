import { type Rig, SITE, startRig } from './rig';

let rig: Rig;
beforeAll(async () => {
  rig = await startRig();
}, 60_000);
afterAll(() => rig?.close());

const ours = (page: import('playwright').Page) =>
  page.evaluate(async () => (await navigator.mediaDevices.enumerateDevices()).some((d) => d.label === 'Microphone'));

test('one click on the icon is all it takes, and a page nobody clicked on is left alone', async () => {
  const [site, other] = [await rig.context.newPage(), await rig.context.newPage()];
  await site.goto(`${SITE}/search.html`);
  await other.goto(`${SITE}/shop.html`);
  await rig.background.evaluate(() => chrome.storage.local.set({ consent: true }));
  expect(await ours(site)).toBe(false);
  await rig.click(site);
  await expect.poll(() => ours(site), { timeout: 8_000 }).toBe(true);
  expect(await ours(other)).toBe(false);
  await site.reload();
  await expect.poll(() => ours(site), { timeout: 8_000 }).toBe(true);
  await rig.background.evaluate(() => chrome.storage.local.remove('consent'));
  await site.close();
  await other.close();
});

test('a click that came too early asks for another one', async () => {
  const site = await rig.context.newPage();
  await site.goto(`${SITE}/search.html`);
  await site.waitForTimeout(600);
  await rig.background.evaluate(() => chrome.storage.local.set({ consent: true }));
  const tab = await rig.background.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]!.id);
  const panel = await rig.context.newPage();
  await panel.goto(`chrome-extension://${rig.id}/panel.html?tab=${tab}`);
  await panel.getByRole('heading', { name: 'Click the icon once more' }).waitFor();
  await panel.close();
  await site.close();
});

test('going to another site ends it there, and says what to do', async () => {
  const { site, panel, close } = await rig.open(`${SITE}/search.html`);
  await rig.context.route('https://elsewhere.test/', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Elsewhere</title>' }));
  await site.goto('https://elsewhere.test/');
  await panel.getByRole('heading', { name: "You're on another site now" }).waitFor();
  expect(await ours(site)).toBe(false);
  await close();
});

test('a strict site with speech recognition hears what was signed and approved', async () => {
  const { site, panel, state, close } = await rig.open(`${SITE}/voice.html`);
  expect(rig.id).toBe('molncodnaliioekajpgjbhbdgiheffma');
  // This page picked its recogniser while loading, before the click. The panel offers the way out.
  await panel.getByRole('button', { name: 'Reload the page' }).click();
  await site.waitForTimeout(1_000);
  await site.getByRole('button', { name: 'Talk' }).click();
  await state.filter({ hasText: 'Sign when you like' }).waitFor();
  await rig.signed('Red running shoes.');
  await panel.locator('.sp-phrase textarea').waitFor();
  expect(await site.locator('#heard').innerText()).toBe('');
  await panel.locator('.sp-phrase textarea').fill('Red running shoes, size 9.');
  await panel.getByRole('button', { name: /^Send to/ }).click();
  await site.locator('#heard', { hasText: 'Red running shoes, size 9.' }).waitFor();
  await panel.locator('.sp-log li[data-who=site]', { hasText: 'Results for Red running shoes, size 9.' }).waitFor();
  await close();
});

test('a search box that opens the microphone too gets the search and nothing else', async () => {
  const { site, panel, state, close } = await rig.open(`${SITE}/search.html`);
  await site.getByRole('button', { name: 'Talk' }).click();
  await state.filter({ hasText: 'Sign when you like' }).waitFor();
  await rig.signed('Library hours.');
  await panel.locator('.sp-phrase textarea').waitFor();
  // Longer than any voice agent is left without a word.
  await site.waitForTimeout(6_500);
  await panel.getByRole('button', { name: /^Send to/ }).click();
  await site.locator('#heard', { hasText: 'Library' }).waitFor();
  expect(await site.locator('#heard').innerText()).toBe('[Library hours.]');
  await close();
});

test('closing the panel gives the site its real microphone back', async () => {
  const { site, close, panel } = await rig.open(`${SITE}/shop.html`);
  await panel.close();
  const widget = site.frameLocator('iframe');
  await site.waitForTimeout(300);
  await widget.getByRole('button', { name: 'Call' }).click();
  await widget.locator('#mic', { hasText: /./ }).waitFor();
  expect(await widget.locator('#mic').innerText()).not.toBe('Microphone');
  await close().catch(() => {});
});

test('a page that reloads mid-session is ready again, every time', async () => {
  const { site, state, close } = await rig.open(`${SITE}/voice.html`);
  for (let i = 0; i < 6; i++) {
    await site.reload();
    await state.filter({ hasNotText: 'Sign when you like' }).waitFor();
    await site.waitForTimeout(500);
    await site.getByRole('button', { name: 'Talk' }).click();
    await state.filter({ hasText: 'Sign when you like' }).waitFor();
  }
  await close();
});

test('it declines where the rules say so, and starts no session', async () => {
  const before = rig.sessions();
  await rig.context.route('https://www.police.uk/', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Police</title>' }));
  const site = await rig.context.newPage();
  await site.goto('https://www.police.uk/');
  await site.bringToFront();
  const tab = await rig.background.evaluate(async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0]!.id);
  await rig.background.evaluate(() => chrome.storage.local.remove('consent'));
  await rig.click(site);
  await rig.background.evaluate(() => chrome.storage.local.set({ consent: true }));
  const panel = await rig.context.newPage();
  await panel.goto(`chrome-extension://${rig.id}/panel.html?tab=${tab}`);
  await panel.getByRole('heading', { name: 'Soundproof stays off here' }).waitFor();
  expect(rig.sessions()).toBe(before);
});
