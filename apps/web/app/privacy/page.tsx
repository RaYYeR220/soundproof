import type { Metadata } from 'next';
import { Footer, Nav, REPO } from '../../components/chrome';
import css from '../doc.module.css';

export const metadata: Metadata = { title: 'Where your video goes', description: 'What Soundproof and Sign-Speak do with your camera, your words and your address.' };

export default function Privacy() {
  return (
    <>
      <header className={css.top}>
        <Nav />
        <div className="wrap">
          <h1>Where your video goes</h1>
          <p>Straight from your browser to Sign-Speak, while the camera is on. Not to us.</p>
        </div>
      </header>
      <main id="main" className={`wrap ${css.body}`}>
        <h2>Sign-Speak</h2>
        <p>Their IRIS 5 model reads the signing, writes down what the site says, and makes the signed answers. They receive your camera picture, the sound of the site, and the text. Under their terms they may keep it and use it to train their models. Read their <a href="https://www.sign-speak.com/legal/customer">End User License Agreement</a> and <a href="https://www.sign-speak.com/legal/privacy">Privacy Policy</a>.</p>

        <h2>The site you sign to</h2>
        <p>It gets the English you approved, as speech or as text, and the waiting line. It never gets your camera from us, and we don't tell it that you sign. A site that goes looking could still notice that its microphone is not a usual one.</p>

        <h2>Soundproof</h2>
        <ul>
          <li>We store no video, no sound and no text.</li>
          <li>Our server hands out one-time passes to Sign-Speak and asks Sign-Speak to turn approved text into speech. It doesn't log the text.</li>
          <li>To share the demo fairly we count sessions, spoken characters and demo calls. A counter's name is made from your internet address with a secret, changes daily, and is deleted after about a day. The address itself is not stored.</li>
          <li>On our two demo pages the agent is a language model run by Venice.ai. It gets the conversation so it can answer.</li>
          <li>Corrections go to Sign-Speak only if you switch that on in Settings.</li>
          <li>No cookies, no analytics.</li>
        </ul>

        <h2>Change your mind</h2>
        <p>Close the tab or the panel and the camera is off and the call is over. For what Sign-Speak already has, write to them. Questions for us: <a href={`${REPO}/issues`}>open an issue</a>.</p>
      </main>
      <Footer />
    </>
  );
}
