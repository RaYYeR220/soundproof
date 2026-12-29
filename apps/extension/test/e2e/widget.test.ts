import { type Rig, SITE, startRig } from './rig';

// The person allows the widget's company by name in a Chrome dialog no script can press. This build has that yes.
let rig: Rig;
beforeAll(async () => {
  rig = await startRig({ build: 'test' });
}, 60_000);
afterAll(() => rig?.close());

test('a voice widget in another company’s frame hears it through its microphone, and its answer comes back', async () => {
  const { site, panel, state, close } = await rig.open(`${SITE}/shop.html`);
  const widget = site.frameLocator('iframe');
  await widget.getByRole('button', { name: 'Call' }).click();
  await state.filter({ hasText: 'Sign when you like' }).waitFor();
  expect(await widget.locator('#mic').innerText()).toBe('Microphone');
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
