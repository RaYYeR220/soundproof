# Soundproof for Chrome

Click the icon on any tab, press the page's own microphone or call button, and sign. The panel opens at the side with your camera, the English to check, and what the site answers.

## Install

From the site: [soundproof-seven.vercel.app/install](https://soundproof-seven.vercel.app/install) has the ZIP and the four steps.

From source:

```sh
pnpm install
pnpm --filter extension build
```

Then open `chrome://extensions`, switch on Developer mode, choose "Load unpacked" and pick `apps/extension/.output/chrome-mv3`.

## What it can touch

| Permission | Why |
|---|---|
| `activeTab` | It runs on the tab where you click the icon, and nowhere else |
| `scripting` | Puts the stand-in microphone into that page |
| `sidePanel`, `storage` | The panel, and your settings |
| Access to one site | Only if you tick "Always be ready" on it. Chrome asks you by name, and you can take it back |

No key is inside. The panel asks the server in [`apps/web`](../web) for a session. To use your own Sign-Speak account, open Settings in the panel.

## Tests

```sh
pnpm --filter extension test       # unit
pnpm --filter extension test:e2e   # the build people download, in real Chrome, with a real click on the icon
```
