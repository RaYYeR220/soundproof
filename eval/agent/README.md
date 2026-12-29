# Does a voice agent stay on the line while somebody signs?

The agent is a stock ElevenLabs agent with its default turn settings, inside the vendor's own widget. We changed nothing in either. The signing is Sign-Speak's avatar, read live by IRIS 5. Nobody edits the text. After each reading the script waits six seconds, the time a person needs to check a sentence, then approves it.

Every number is taken from the vendor's transcript of the call, not from our logs.

| Arm | What the agent gets |
|---|---|
| `silence` | Silence, which is all a plain microphone gets from somebody who signs. Nothing is played or signed in this arm. |
| `no-line` | Soundproof with "Ask voice agents to wait" switched off. |
| `line` | Soundproof as it ships. |

One call is three signed turns: the internet stopped, a technician tomorrow morning, thanks.

## Written down before the first run (Dec 29, 2026)

1. `silence`: the agent asks "Are you still there?" in every call and gets none of the three sentences.
2. `no-line`: the sentences arrive, and the agent interrupts with "Are you still there?" at least once in most calls.
3. `line`: the sentences arrive, and the agent never asks "Are you still there?".

A handful of calls shows whether the mechanism works. It is not a statistic about voice agents, and it says nothing about how well IRIS 5 reads a real person.
