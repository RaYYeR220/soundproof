# Soundproof

**If a site takes voice, it takes ASL.**

Sign to a website that only listens. Soundproof reads your ASL with Sign-Speak's IRIS 5, shows you the English, and when you approve it the site hears it through its own microphone. The answer comes back as text and, if you like, in ASL. The site changes nothing.

![Google Translate with the Soundproof panel next to it. The panel shows the signed question, "What time does the library close today?", and Google shows it in Spanish.](docs/media/translate.png)

*Google Translate as Google made it. The question was signed.*

[Try it in the browser](https://soundproof-seven.vercel.app/try) · [Five minutes for judges](JUDGES.md) · [What we claim, and what we don't](docs/CLAIMS.md)

## Why

Voice agents answer the support line, search boxes have a microphone, assistants wait for a spoken word. We looked at 50 websites and products in December 2026: 37 offered an AI voice agent or a voice feature. Most of them also let you type, and typing works. It is just not the language people choose. When 23 Deaf and hard of hearing people tried Alexa with ASL and with a well-made touch screen, the two were about equally usable, and [all 23 picked ASL as their favourite](https://link.springer.com/chapter/10.1007/978-3-032-31285-3_4).

Nobody is going to rebuild those 37 sites. So Soundproof sits where the browser hands a site its microphone.

## Does it work?

<!-- agent -->
A stock ElevenLabs voice agent, in the vendor's own widget. 5 calls on 2026-12-29, counted from the vendor's transcripts. In each call three sentences are signed; the plain microphone gets none of them by nature.

|  | Calls | Sentences the agent got | Times it talked into the silence |
| --- | --- | --- | --- |
| A plain microphone, which hears silence | 1 | 0 of 3 | 3 |
| Soundproof, waiting line off | 2 | 6 of 6 | 9 |
| **Soundproof** | 2 | 6 of 6 | 0 |
<!-- /agent -->

**An agent that hears silence fills it.** While you sign, a voice agent hears nothing. In the calls without the waiting line it kept talking into the pause, and in one of them it announced a booking nobody had agreed to. Hands that stay up mean "I'm not done" in ASL. Soundproof says that out loud for you: *"One moment please, I'm not done yet."*

<!-- compat -->
**All 9 public sites we tried took the approved text**, unmodified, on 2026-12-29, with the extension as it is downloaded. 4 of them needed one reload after the first click on the icon, because they look for speech recognition while loading.

| Site | Listens through | We sent | What the site shows |
| --- | --- | --- | --- |
| [Google Search](https://www.google.com/?hl=en) | speech recognition | "What time does the library close today?" | "what time does the library close today" |
| [Google Translate](https://translate.google.com/?sl=en&tl=es&hl=en) | speech recognition | "Where is the train station?" | "Where is the train station?" |
| [Perplexity dictation](https://www.perplexity.ai/) | microphone | "How long does a passport renewal take?" | "How long does a passport renewal take?" |
| [Bing Translator](https://www.bing.com/translator?from=en&to=es&setlang=en) | microphone | "Where is the train station?" | "where is the train station" |
| [Brave Search](https://search.brave.com/) | microphone | "What time does the library close today?" | "What time does the library close today?" |
| [dictation.io](https://dictation.io/speech) | speech recognition | "Please move my appointment to Thursday." | "Please move my appointment to Thursday." |
| [Speechnotes](https://speechnotes.co/dictate/) | speech recognition | "Please move my appointment to Thursday." | "Please move my appointment to Thursday." |
| [Chrome Web Speech demo](https://www.google.com/intl/en/chrome/demos/speech.html) | speech recognition | "My internet stopped working this morning." | "My internet stopped working this morning." |
| [MDN speech color changer](https://mdn.github.io/dom-examples/web-speech-api/speech-color-changer/) | speech recognition | "Teal." | "Teal.." |

Left out: DeepL Translator (speech needs an account), Bing search (shows no microphone in the Chromium this script runs; took a stand-in microphone in Chrome in an early test, Dec 27), YouTube search (shows no microphone in the Chromium this script runs), ChatGPT dictation (turns automated browsers away; took a stand-in microphone in Chrome in an early test, Dec 27).
<!-- /compat -->

Both tables are written by `pnpm results` from [`eval/results`](eval/results). How they were made, and the targets we set before the first call: [`eval/agent`](eval/agent/README.md), [`eval/compat`](eval/compat/run.ts).

## How it works

![A support call. On the left an avatar signs the site's answer, with the same words as text above it. Below it is what the caller signed.](docs/media/agent.png)

*The site's spoken answer, as text and in ASL. Both signers are Sign-Speak's avatars.*


```mermaid
flowchart LR
  you([You sign]) --> cam[Camera]
  cam --> iris["IRIS 5, one realtime call:<br/>signing to English, speech to text, avatar"]
  iris --> check{{You check the English}}
  check -- approve --> page
  subgraph page [Inside the unchanged site]
    mic["getUserMedia"]
    rec["SpeechRecognition"]
    out["Web Audio, WebRTC, audio elements,<br/>speechSynthesis"]
  end
  mic --> site[The site's own voice code]
  rec --> site
  site --> out
  out -- what the site says --> iris
  iris --> answer([Text, and ASL if you want it])
```

- **In.** The page half replaces `getUserMedia` and `SpeechRecognition` with stand-ins. A site that takes sound gets a microphone that speaks your approved text. A site that uses the browser's recogniser gets the text itself, exactly as you approved it.
- **Out.** What the site plays is picked up from Web Audio, WebRTC, audio elements and `speechSynthesis`, written down by the same Sign-Speak call, and signed by the avatar when that is on.
- **In between.** Signing is noticed by itself (Sign Activity Detection), or you press a button. English settles phrase by phrase. Each phrase can be corrected, signed again or removed. Nothing is sent before you approve it, unless you switch on "Send by itself", and unfinished guesses are never sent at all. The one thing Soundproof says on its own is the waiting line. It is shown on screen, goes only to sites that talk back, and can be switched off.

| | |
|---|---|
| [`packages/core`](packages/core) | The library: page half, controller, realtime client, server helper. `npm i soundproof` |
| [`packages/panel`](packages/panel) | The signing panel, in React |
| [`apps/extension`](apps/extension) | Chrome extension. Runs only on the tab where you click it |
| [`apps/web`](apps/web) | The demo, two voice sites that know nothing about signing, and the API that holds the keys |
| [`eval`](eval) | The runs behind the numbers above |

## Put it in your own page

```ts
// Before your voice code loads.
import { attach, openIris } from 'soundproof';

const camera = await navigator.mediaDevices.getUserMedia({ video: true });
const soundproof = attach({
  connect: () => openIris({ camera, mint: () => fetch('/api/session', { method: 'POST' }).then((r) => r.json()) }),
  say: (text) => fetch('/api/say', { method: 'POST', body: JSON.stringify({ text }) }).then((r) => r.arrayBuffer()),
});
soundproof.start();
```

```ts
// On your server. The key stays here.
import { signSpeak } from 'soundproof/server';

const iris = signSpeak(process.env.SIGN_SPEAK_API_KEY!);
export const session = async () => Response.json(await iris.mint());
export const say = async (req: Request) => new Response(await iris.speak((await req.json()).text));
```

## Run it

```sh
pnpm install
echo "SIGN_SPEAK_API_KEY=..." > apps/web/.env.local   # and VENICE_API_KEY for the two demo sites
pnpm --filter web dev                                 # http://localhost:4610/try
pnpm --filter extension build                         # load apps/extension/.output/chrome-mv3 as unpacked
pnpm test
```

## Limits

- **English only.** IRIS 5 turns ASL into English. A site that asks the browser for another language gets a proper "language not supported" error, not English in disguise.
- **Chrome and Edge** on a computer. The library needs `RTCPeerConnection`, Web Audio and a camera.
- **Not measured on people.** Our runs use Sign-Speak's avatar as the signer. They show that signing gets to the site and back. They do not show how well IRIS 5 reads you. No Deaf person has tested this yet, and we would rather say so than let you guess.
- **Your video goes to Sign-Speak.** They may keep it and train on it. We store no video and no text.
- **Not for** emergencies, police, medical questions, or loan and credit applications. The extension stays off on sites that are plainly for those.

MIT
