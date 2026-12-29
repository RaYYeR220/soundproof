import calls from '../../../eval/results/agent.json';
import { REPO } from './chrome';
import css from './silence.module.css';

const arm = (name: string) => calls.filter((c) => c.arm === name);
const total = (name: string, key: 'intoSilence' | 'delivered') => arm(name).reduce((n, c) => n + c[key], 0);
const times = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** Two real calls next to each other: what an agent does with a pause it can't explain. */
export function Silence() {
  return (
    <section className={`wrap ${css.silence}`} aria-labelledby="silence-title">
      <h2 id="silence-title">Silence makes an agent talk</h2>
      <p className={css.lead}>
        While you sign, a voice agent hears nothing. It fills the pause, and sometimes it decides for you. In ASL, hands that stay up mean "I'm not done". Soundproof says so out loud.
      </p>
      <Call call={arm('no-line')[0]!} title="Without the waiting line" sum={`${big(times[total('no-line', 'intoSilence')]!)} interruptions in ${times[arm('no-line').length]} calls`} />
      <Call call={arm('line')[0]!} title="Soundproof" sum={`None in ${times[arm('line').length]} calls`} />
      <p className={css.fine}>
        Real calls with a stock ElevenLabs agent on December 29, from the vendor's own transcripts. Sign-Speak's avatar signed, IRIS 5 read it live.{' '}
        <a href={`${REPO}/tree/main/eval/agent`}>All {times[calls.length]} calls and how they were made</a>
      </p>
    </section>
  );
}

function Call({ call, title, sum }: { call: (typeof calls)[number]; title: string; sum: string }) {
  return (
    <div className={css.call}>
      <h3>{title}</h3>
      <p>{sum}</p>
      <ol>
        {call.said.map((t, i) => {
          const quiet = (at: number) => call.said[at]?.who === 'caller' && !/[a-z]/i.test(call.said[at]!.text);
          if (quiet(i)) return <li key={i} className={css.quiet}><span>{clock(t.at)}</span> You are signing or checking</li>;
          const ours = /not done yet/.test(t.text);
          const who = t.who === 'agent' ? 'Agent' : ours ? 'Soundproof' : 'You';
          const kind = who === 'You' ? 'you' : ours ? 'ours' : quiet(i - 1) ? 'intrudes' : 'agent';
          return <li key={i} className={css[kind]}><span>{clock(t.at)} {who}</span> {t.text}{/all set/.test(t.text) && <em> Nobody had confirmed one.</em>}</li>;
        })}
      </ol>
    </div>
  );
}

const big = (w: string) => w[0]!.toUpperCase() + w.slice(1);
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
