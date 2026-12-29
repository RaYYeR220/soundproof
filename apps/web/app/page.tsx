import { Footer, REPO } from '../components/chrome';
import { Hero } from '../components/hero';
import { Silence } from '../components/silence';
import compat from '../../../eval/results/compat.json';
import css from './page.module.css';

const took = compat.rows.filter((r) => r.works);

export default function Home() {
  return (
    <>
      <main id="main">
        <Hero proof={`We tried ${compat.rows.length} public sites as they are. ${took.length} took the approved text, Google Search among them.`} />

        <section className={`wrap ${css.how}`} id="how" aria-labelledby="how-title">
          <h2 id="how-title">How it works</h2>
          <div>
            <h3>Sign</h3>
            <p>Open a site that wants your voice and press its microphone. Sign to your camera. It notices when your hands move and when they rest.</p>
          </div>
          <div>
            <h3>Check</h3>
            <p>Read the English before the site hears it. Fix a word, or sign one phrase again and leave the rest.</p>
          </div>
          <div>
            <h3>Send</h3>
            <p>The site hears speech through its own microphone. Its answer comes back as text, and as signing if you want it.</p>
          </div>
        </section>

        <Silence />

        <section className={css.sites} aria-labelledby="sites-title">
          <div className="wrap">
            <h2 id="sites-title">On sites nobody changed</h2>
            <p>Voice search, dictation and translation, opened with the Soundproof extension on December 29. This is what each site showed after the text was approved.</p>
            <dl>
              {[...took, ...compat.rows.filter((r) => !r.works)].map((r) => (
                <div key={r.site}>
                  <dt><a href={r.url}>{r.site}</a></dt>
                  <dd data-works={r.works || undefined}>{r.works ? clean(r.got!) : 'Nothing arrived. We are still finding out why.'}</dd>
                </div>
              ))}
            </dl>
            <p className={css.fine}>
              This run checks delivery, so a script wrote the text that IRIS 5 would have read. <a href={`${REPO}/tree/main/eval/compat`}>Run it yourself</a>
            </p>
          </div>
        </section>

        <section className={`wrap ${css.own}`} aria-labelledby="own-title">
          <div>
            <h2 id="own-title">Your page takes voice? Two calls and it takes ASL</h2>
            <p>The same code as a library. Your microphone and speech recognition stay as they are, your Sign-Speak key stays on your server.</p>
            <a className="quiet" href={`${REPO}#put-it-in-your-own-page`}>Read the guide</a>
          </div>
          <pre tabIndex={0} aria-label="Example code"><code>{`import { attach, openIris } from 'soundproof';

const soundproof = attach({
  connect: () => openIris({ camera, mint }),
  say,
});
soundproof.start();`}</code></pre>
        </section>

        <section className={`wrap ${css.limits}`} aria-labelledby="limits-title">
          <h2 id="limits-title">Before you rely on it</h2>
          <div>
            <h3>Not yet tried by Deaf people</h3>
            <p>The signer in our tests is Sign-Speak's avatar. They show that signing gets to the site and back, not how well IRIS 5 reads you.</p>
          </div>
          <div>
            <h3>The English can be wrong</h3>
            <p>We saw "internet" read as "website". That is why nothing is sent until you have seen it.</p>
          </div>
          <div>
            <h3>Not for everything</h3>
            <p>Stay with an interpreter or a person for emergencies, police, medical questions, and loan or credit applications.</p>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

/** What the page showed, without the parts that were there before. */
const clean = (s: string) => s.replace(/^Result received: /, '').replace(/^Hello!\s*/, '').replace(/\.\.$/, '.').replace(/\s+/g, ' ').trim();
