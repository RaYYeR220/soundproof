import { type Rig, SITE, startRig } from './rig';

let rig: Rig;
beforeAll(async () => {
  rig = await startRig();
}, 60_000);
afterAll(() => rig?.close());

test('a strict site with speech recognition hears what was signed and approved', async () => {
  const { site, panel, state, close } = await rig.open(`${SITE}/voice.html`);
  expect(rig.id).toBe('molncodnaliioekajpgjbhbdgiheffma');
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

test('a voice widget in another company’s frame hears it through its microphone, and its answer comes back', async () => {
  const { site, panel, state, close } = await rig.open(`${SITE}/shop.html`);
  const widget = site.frameLocator('iframe');
  await widget.getByRole('button', { name: 'Call' }).click();
  await state.filter({ hasText: 'Sign when you like' }).waitFor();
  expect(await widget.locator('#mic').innerText()).toBe('Soundproof');
  expect(Number(await widget.locator('#peak').innerText())).toBeLessThan(0.05);
  await rig.signed('Is it in stock?');
  await panel.getByRole('button', { name: /^Send to/ }).click();
  await expect.poll(async () => Number(await widget.locator('#peak').innerText()), { timeout: 5_000 }).toBeGreaterThan(0.3);

  await rig.peer('void (loud = 0)');
  await widget.getByRole('button', { name: 'Reply' }).click();
  await state.filter({ hasText: 'is speaking' }).waitFor();
  await expect.poll(() => rig.peer<number>('loud'), { timeout: 5_000 }).toBeGreaterThan(0.2);
  await rig.tell({ type: 'asr.transcript.done', item_id: 'a1', text: 'Yes, two left.' });
  await panel.locator('.sp-log li[data-who=site]', { hasText: 'Yes, two left.' }).waitFor();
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
  expect(await widget.locator('#mic').innerText()).not.toBe('Soundproof');
  await close().catch(() => {});
});

test('a page that reloads mid-session is ready again', async () => {
  const { site, state, close } = await rig.open(`${SITE}/voice.html`);
  await site.reload();
  await site.waitForTimeout(500);
  await site.getByRole('button', { name: 'Talk' }).click();
  await state.filter({ hasText: 'Sign when you like' }).waitFor();
  await close();
});

test('it declines where the rules say so, and starts no session', async () => {
  const before = rig.sessions();
  await rig.context.route('https://www.police.uk/', (r) => r.fulfill({ contentType: 'text/html', body: '<title>Police</title>' }));
  const site = await rig.context.newPage();
  await site.goto('https://www.police.uk/');
  const tab = await rig.background.evaluate(async () => (await chrome.tabs.query({})).find((t) => t.url?.includes('police.uk'))!.id);
  const panel = await rig.context.newPage();
  await panel.goto(`chrome-extension://${rig.id}/panel.html?tab=${tab}`);
  await panel.getByRole('heading', { name: 'Soundproof stays off here' }).waitFor();
  expect(rig.sessions()).toBe(before);
});
