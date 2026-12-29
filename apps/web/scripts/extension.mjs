import { copyFile, readdir } from 'node:fs/promises';

/** The download on /install is always the extension this site was built with. */
const from = new URL('../../extension/.output/', import.meta.url);
const zip = (await readdir(from)).find((f) => f.endsWith('-chrome.zip'));
await copyFile(new URL(zip, from), new URL('../public/soundproof-extension.zip', import.meta.url));
