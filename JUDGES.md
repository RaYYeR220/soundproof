# Five minutes with Soundproof

You need Chrome or Edge on a computer. No account, no install.

1. **Open [soundproof-seven.vercel.app/try](https://soundproof-seven.vercel.app/try).** Agree and allow the camera, or choose the sample signer if you'd rather not be on camera.
2. **Start the call** on the page on the right. It is an ordinary voice page. It knows nothing about signing.
3. **Sign.** For example: my internet stopped working this morning. Soundproof notices your hands, and when they rest the English appears.
4. **Check it.** Fix a word, sign a phrase again, or send it as it is. The site answers.
5. **Now take your time.** Choose "Voice agent" at the top and don't sign for a while in the middle of a turn. The agent on this page asks "Are you still there?" after seven quiet seconds, like hosted agents do. Watch Soundproof ask it to wait instead. Switch that off in Settings to see the difference.

Then try it on a site we don't control: [install the extension](https://soundproof-seven.vercel.app/install), open [Google Translate](https://translate.google.com/?sl=en&tl=es&hl=en), click the Soundproof icon, and press "Translate by voice". If the panel doesn't react to the microphone, press "Reload the page" in it once: some sites look for speech recognition while they load.

## Where to look, by criterion

| Criterion | Where |
|---|---|
| **Impact on the Deaf community** | [Why](README.md#why). It works on sites as they are today, so nobody has to wait for 37 companies. It replaces no interpreter: there was never one on a call with a machine. |
| **Technical implementation** | [How it works](README.md#how-it-works), [`packages/core`](packages/core). IRIS 5 realtime with interim results, continuous mode, Sign Activity Detection, speech to text, avatar, text to speech and `/feedback`, all in one flow. |
| **Innovation** | The browser's own microphone and speech recogniser take ASL, on pages nobody changed. The [waiting line](README.md#does-it-work) carries ASL turn-taking into a voice call. |
| **Accessibility and experience** | English is checked before anybody hears it, phrase by phrase. Every state is in words. No sound-only cue anywhere. Keyboard and screen reader names throughout. |
| **Demonstration** | Every number is made by a script in [`eval`](eval), and what we could not measure is in [Limits](README.md#limits). |
