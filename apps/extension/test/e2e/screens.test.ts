import { type Rig, SITE, startRig } from './rig';

// Pictures for the README, made only when asked: SHOTS=folder pnpm test:e2e
const folder = process.env.SHOTS;

test.runIf(folder)('takes pictures of the extension', async () => {
  const rig: Rig = await startRig();
  const shot = async (page: import('playwright').Page, name: string, width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${folder}/${name}.png` });
  };
  const welcome = await rig.context.newPage();
  await welcome.goto(`chrome-extension://${rig.id}/welcome.html`);
  await shot(welcome, 'welcome', 1280, 900);
  await welcome.getByRole('button', { name: /agree/i }).click();
  await shot(welcome, 'welcome-done', 1280, 900);
  await welcome.goto(`chrome-extension://${rig.id}/options.html`);
  await shot(welcome, 'options', 900, 700);
  const { site, panel, state } = await rig.open(`${SITE}/voice.html`);
  await shot(panel, 'panel-ready', 380, 860);
  await site.getByRole('button', { name: 'Talk' }).click();
  await state.filter({ hasText: 'Sign when you like' }).waitFor();
  await rig.tell({ type: 'sign_activity_detection.activity', state: 'signing' });
  await rig.tell({ type: 'slr.transcript.done', item_id: 'a', segments: [{ id: 'seg_1', text: 'I need running shoes.' }, { id: 'seg_2', text: 'Size nine, red.' }] });
  await rig.tell({ type: 'sign_activity_detection.activity', state: 'idle' });
  await shot(panel, 'panel-check', 380, 860);
  await panel.getByRole('button', { name: /^Send to/ }).click();
  await panel.locator('.sp-answer').waitFor();
  await shot(panel, 'panel-answer', 380, 860);
  await rig.close();
}, 60_000);
