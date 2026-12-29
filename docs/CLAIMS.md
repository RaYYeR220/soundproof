# What we claim, and what we don't

| Claim | Kind | How to check |
|---|---|---|
| Approved text reaches public sites nobody changed | Reproducible | `pnpm --filter eval compat`, results in [`compat.json`](../eval/results/compat.json) |
| A stock voice agent gets every signed sentence and is kept waiting politely | Reproducible | [`eval/agent`](../eval/agent), transcripts in [`agent.json`](../eval/results/agent.json) |
| Without the waiting line, the same agent talks into the silence | Reproducible | Same files, arm `no-line` |
| The page's own code runs untouched, also under a strict content policy and in another company's frame | Tested, on the build people download, with real clicks on its icon | `pnpm --filter extension test:e2e` |
| Chrome's default start bitrate keeps IRIS 5 from noticing signing | Seen in our runs | [Feedback, item 1](FEEDBACK.md). Six clips, one run each way |
| 37 of 50 sampled sites and products offer a voice agent or feature | Counted by hand, December 2026 | [`census.csv`](census.csv): groups `a` (36 sites) and `b` (14 products) are the sample. The 11 rows in group `c` are vendors' own demos, looked at for context and not counted. In the column `verdict`, "cannot tell" means we could not tell whether typing is possible |

## Not claimed

- **How well IRIS 5 reads a real person.** The signer in every run is Sign-Speak's avatar.
- **That Deaf people have tested this.** They have not yet. The design leans on published research and on what Sign-Speak itself has written.
- **That a voice agent never misunderstands.** Five calls show that a mechanism works. They are not a statistic.
- **That typing is impossible.** 31 of the 37 also had a text box.
- **That the avatar's ASL is right.** Nobody fluent has checked our replies, so text always comes first and the avatar is labelled as computer-made.

## What is real and what is a stand-in

| Part | |
|---|---|
| IRIS 5, speech to text, avatar, voice | Live Sign-Speak API calls |
| "Northwind Internet" | A fictional company. The two demo pages are ours, their agent is a small language model |
| The ElevenLabs agent in the evaluation | A real hosted agent with default turn settings, in the vendor's widget, playing the same fictional company |
| Sample signer on `/try` | Sign-Speak's avatar, sent through the same camera path as yours |
| Extension tests | A local WebRTC peer plays Sign-Speak, so they cost nothing and give the same result every time |
