# What we learned about the Sign-Speak API

Notes for the people who build it, from building Soundproof with it in the last days of December 2026. Everything here was seen in our own runs. Where we compared, we say how.

## What made this product possible

- **One realtime call does three jobs.** Signing in, speech to text and the avatar share a session. That is why a site's spoken answer can come back in ASL without a second service.
- **Sign Activity Detection is the feature to shout about.** It turns "press, sign, press" into "just sign". It noticed 5 of 5 of our sample phrases within about two seconds.
- **`/feedback` takes a segment id.** We made review work phrase by phrase so that a correction lands on exactly the segment it belongs to.
- **Errors have codes.** Waiting room, credits and quota could each get their own sentence on our screen.

## What cost us time

1. **Chrome starts the call too thin to read hands.** The browser opens at a few hundred kbit/s and climbs slowly. With the same six clips, one call at a time: untouched, the video averaged 82 kbit/s and **0 of 6** phrases were noticed, with no error and nothing billed. After raising the start bitrate in the answer SDP (`x-google-start-bitrate`), **6 of 6** were noticed and 5 of 6 read right. If your server sent that line in its answer, every web developer would get it for free. Our code: [`iris.ts`](../packages/core/src/iris.ts).
2. **More than 64 network addresses in one request, and the call dies.** `PATCH` answers `At most 64 candidates per request` and drops them all. A Windows laptop with a VPN and two virtual adapters gathered 75 in its first batch, and the call failed twenty seconds later with no hint why. Taking the first 64 would save people. So would one line in the browser example: `bundlePolicy: 'max-bundle'` cut our 75 to 27.
3. **A canvas source with VP8 returns nothing at all.** Five runs out of five, silently. The same canvas over H.264 worked both times we tried, and so did a webcam over VP8.
4. **An unfinished speech item swallows the next one.** When an `asr.transcript` item never got its `done`, speech eleven seconds later arrived under the same `item_id` and replaced its text. We tell them apart by the gap in `start`.
5. **`asr` with `slg` signs everything it hears, unasked.** It makes sense for a counter kiosk. It surprised us, because the avatar bills by the minute. `slg.disable` right after admission fixes it. A session option would be kinder.
6. **Weak video produces confident sentences.** We saw "Captioned by aslcaptions.com" and "Hello, everyone!" from clips that said neither. We filter the known ones and never send unfinished text, but a "nothing readable" result would be more honest.
7. **Realtime has no `hint`.** In batch mode a hint fixed "round" to "router" for us. In a support call we know what the site just asked, which is the best hint there is.
8. **A browser that crashes keeps its place.** Two live sessions fit in an account. After our test browsers were killed without hanging up, new calls waited more than 30 seconds for a place. A shorter timeout after the connection dies would help small teams.

## Small things

- `GET /usage` wants a Unix `start_time`. An ISO date gets a 400 that doesn't say so.
- The docs could show the whole browser example with trickle ICE. Waiting for all candidates cost us 2.5 of 6 seconds.
