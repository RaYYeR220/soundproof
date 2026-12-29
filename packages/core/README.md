# soundproof

Let people sign ASL to a page that takes voice.

`soundproof` stands in for the two things a voice page asks the browser for: the microphone and the speech recogniser. It reads signing with [Sign-Speak's](https://sign-speak.com) IRIS 5, gives the person the English to check, and hands the approved text to the voice code you already have. What your page says comes back as text, and as signing if the person wants it.

You need a Sign-Speak API key, a server to keep it on, and a page that runs in Chrome or Edge on a computer.

## On the page

Call `attach` before your voice code loads. Many voice libraries look up the microphone once, at the start.

```ts
import { attach, openIris } from 'soundproof';

const camera = await navigator.mediaDevices.getUserMedia({ video: true });
const soundproof = attach({
  connect: () => openIris({ camera, mint: () => fetch('/api/session', { method: 'POST' }).then((r) => r.json()) }),
  say: (text) => fetch('/api/say', { method: 'POST', body: JSON.stringify({ text }) }).then((r) => r.arrayBuffer()),
});

soundproof.subscribe(() => render(soundproof.state));
soundproof.start();
```

## On the server

```ts
import { signSpeak } from 'soundproof/server';

const iris = signSpeak(process.env.SIGN_SPEAK_API_KEY!);
export const session = async () => Response.json(await iris.mint());
export const say = async (req: Request) => new Response(await iris.speak((await req.json()).text));
```

Put your own limits in front of both. Each session costs credits for as long as it is open.

## The controller

`attach` returns a `Controller`. Draw your panel from `state`, and call these from its buttons.

| | |
|---|---|
| `start()` | Opens the call to Sign-Speak |
| `begin()`, `finish()` | Start and end a turn by hand. Without them, moving hands start it and resting hands end it |
| `edit(i, text)`, `redo(i)`, `remove(i)` | Correct a phrase, sign it again, or drop it |
| `again()` | Start the whole turn over |
| `send()` | Gives the approved English to the page |
| `hold()` | In `flow` mode, stops a turn that is about to send itself |
| `setMode('check' \| 'flow')` | Wait for `send()`, or send after a short countdown |
| `setAvatar(on)` | Sign the page's answers |
| `dispose()` | Hangs up and puts the browser back as it was |

While someone is signing or checking, a voice agent hears nothing and tends to talk into the pause. After a few quiet seconds the controller says "One moment please, I'm not done yet." for them. It goes only to pages that have spoken first and that listen through a microphone. Change the words with the `waitingLine` option, or set `soundproof.askToWait = false` to switch it off.

## Before you ship

- People's video goes to Sign-Speak, which may keep it and train on it. Ask first, and link [their terms](https://www.sign-speak.com/legal/customer) and [privacy policy](https://www.sign-speak.com/legal/privacy).
- Their terms rule out some uses, among them medical emergencies, police, and deciding on loans.
- Show the English before anything acts on it. IRIS 5 gets words wrong, and only the person who signed can tell.

A complete panel, a Chrome extension built on this library, and the runs behind our numbers are in [the repository](https://github.com/RaYYeR220/soundproof).

MIT
