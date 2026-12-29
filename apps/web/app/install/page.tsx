import type { Metadata } from 'next';
import { Footer, Nav, REPO } from '../../components/chrome';
import css from '../doc.module.css';

export const metadata: Metadata = { title: 'Install', description: 'Add Soundproof to Chrome or Edge in four steps.' };

export default function Install() {
  return (
    <>
      <header className={css.top}>
        <Nav />
        <div className="wrap">
          <h1>Sign to any site that listens</h1>
          <p>The extension brings Soundproof to the sites you already use. Chrome or Edge, on a computer with a camera.</p>
          <a className="go" href="/soundproof-extension.zip" download>Download the extension</a>
        </div>
      </header>
      <main id="main" className={`wrap ${css.body}`}>
        <h2>Add it to Chrome</h2>
        <ol>
          <li><b>Unzip the download.</b> Keep the folder somewhere it can stay.</li>
          <li><b>Open <code>chrome://extensions</code></b> and switch on Developer mode, top right. In Edge it is <code>edge://extensions</code>.</li>
          <li><b>Press "Load unpacked"</b> and choose the folder. A page opens that tells you where your video goes and asks for the camera, once.</li>
          <li><b>Go to a site that wants your voice</b>, let it load, and click the Soundproof icon. The panel opens on the right. Then press the site's microphone. If nothing happens in the panel, reload the page once.</li>
        </ol>
        <p>It isn't in the Chrome Web Store yet, which is why Chrome asks for Developer mode.</p>

        <h2>Good first tries</h2>
        <ul>
          <li><a href="https://www.google.com/?hl=en">Google Search</a>: click the Soundproof icon, then Google's microphone. Sign what you are looking for.</li>
          <li><a href="https://translate.google.com/?sl=en&tl=es&hl=en">Google Translate</a>: press "Translate by voice".</li>
          <li><a href="https://www.perplexity.ai/">Perplexity</a>: press "Dictation".</li>
        </ul>

        <h2>What it can and can't see</h2>
        <ul>
          <li>It runs on nothing until you click its icon on a tab, and only on that tab.</li>
          <li>"Always be ready" on a site is your choice, one site at a time. Some sites look at the microphone while they load, and need it.</li>
          <li>When a site's voice part belongs to another company, Soundproof asks for that company's address by name.</li>
          <li>It stays off on sites that are plainly for emergencies, police, medical care or lending.</li>
        </ul>

        <h2>Your own Sign-Speak key</h2>
        <p>Without a key you share a small daily allowance with everybody else. With <a href="https://www.sign-speak.com">your own key</a>, in the extension's options, there is no limit from us. It stays on your computer and is sent to Sign-Speak only.</p>
        <p><a href={`${REPO}/tree/main/apps/extension`}>Read the source</a></p>
      </main>
      <Footer />
    </>
  );
}
