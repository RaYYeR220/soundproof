import '@soundproof/panel/panel.css';
import { cameraProblem, Consent } from '@soundproof/panel';
import { useState } from 'react';
import { settings } from '../../lib/account';
import { mount } from '../../lib/mount';

function Welcome() {
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState('');

  async function agree() {
    setProblem('');
    try {
      // Side panels can't show Chrome's camera question, so it is asked here once.
      const camera = await navigator.mediaDevices.getUserMedia({ video: true });
      for (const t of camera.getTracks()) t.stop();
      // The time makes every yes a change, so an open panel notices the second one too.
      await settings.set({ consent: true, agreedAt: Date.now() });
      setDone(true);
    } catch (e) {
      setProblem(cameraProblem(e));
    }
  }

  return (
    <main className="wide">
      <header>
        <h1>{done ? "You're ready to sign" : 'Sign to websites that only listen'}</h1>
        <p>
          {done
            ? 'You can close this page.'
            : 'Soundproof reads your ASL, shows you the English, and gives it to the site through its own microphone. It runs only on tabs where you click its icon.'}
        </p>
      </header>
      <div className="on-teal">
        {done ? null : <Consent onAgree={agree}>{problem && <p role="alert">{problem}</p>}</Consent>}
      </div>
      {done && (
        <div>
          <ol className="steps">
            <li>Pin Soundproof: press the puzzle icon in the toolbar, then the pin.</li>
            <li>Open a site that wants your voice. <a href="https://www.google.com/?hl=en">Google Search</a> is a good first one.</li>
            <li>Click the Soundproof icon there, then the site's microphone. Then sign. If the panel doesn't notice the microphone, reload the page once.</li>
          </ol>
        </div>
      )}
    </main>
  );
}

mount(<Welcome />);
