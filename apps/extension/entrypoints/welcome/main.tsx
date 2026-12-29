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
      await settings.set({ consent: true });
      setDone(true);
    } catch (e) {
      setProblem(cameraProblem(e));
    }
  }

  return (
    <main className="wide">
      {done ? (
        <>
          <h1>You're ready to sign</h1>
          <ol>
            <li>Pin Soundproof: click the puzzle icon in the toolbar, then the pin.</li>
            <li>Open a site that wants your voice.</li>
            <li>Click the Soundproof icon there, before you start the site's call.</li>
          </ol>
        </>
      ) : (
        <>
          <h1>Sign to websites that only listen</h1>
          <p>Soundproof reads your ASL, shows you the English, and gives it to the site through its own microphone. It runs only on tabs where you click its icon.</p>
          <Consent onAgree={agree}>{problem && <p role="alert">{problem}</p>}</Consent>
        </>
      )}
    </main>
  );
}

mount(<Welcome />);
