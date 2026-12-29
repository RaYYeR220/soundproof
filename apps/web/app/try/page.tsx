'use client';

import { Consent, cameraProblem, SigningPanel } from '@soundproof/panel';
import '@soundproof/panel/panel.css';
import { useEffect, useRef, useState } from 'react';
import { Controller, framePort, openIris } from 'soundproof';
import { feedback, mint, say } from '../../lib/client';
import { SAMPLES, type SampleCamera, sampleCamera } from './sample-camera';

/** Two voice pages that know nothing about signing: one listens through the browser, one through the raw microphone. */
const SITES = [
  { id: 'helpline', name: 'Support line', how: 'Browser speech recognition' },
  { id: 'agent', name: 'Voice agent', how: 'Plain microphone' },
] as const;

export default function Try() {
  const [site, setSite] = useState<(typeof SITES)[number]['id']>('helpline');
  const frame = useRef<HTMLIFrameElement>(null);
  const camera = useRef<MediaStream | null>(null);
  const [controller, setController] = useState<Controller | null>(null);
  const [sample, setSample] = useState<SampleCamera | null>(null);
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState('');

  // Leaving the page is the only thing that turns the camera off.
  const leave = useRef(() => {});
  useEffect(() => () => leave.current(), []);

  function connect(stream: MediaStream) {
    camera.current = stream;
    const c = new Controller({
      port: framePort(window, () => frame.current?.contentWindow ?? null, window.location.origin),
      connect: () => openIris({ mint, camera: stream }),
      say,
      feedback,
      fps: stream.getVideoTracks()[0]?.getSettings().frameRate,
    });
    leave.current = () => {
      c.dispose();
      for (const t of stream.getTracks()) t.stop();
    };
    setController(c);
    c.start();
  }
  async function useCamera() {
    setProblem('');
    try {
      connect(await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 30 } }));
    } catch (e) {
      setProblem(cameraProblem(e));
    }
  }
  async function useSample() {
    const s = await sampleCamera();
    setSample(s);
    connect(s.stream);
  }
  async function play(file: string) {
    setPlaying(true);
    await sample!.play(file).catch(() => {});
    setPlaying(false);
  }

  return (
    <main className="try">
      <div className="try-panel">
        {controller ? (
          <SigningPanel controller={controller} camera={camera.current!} site="Northwind">
            {sample && (
              <div className="try-samples" role="group" aria-label="Sample phrases">
                {SAMPLES.map((p) => (
                  <button key={p.file} type="button" disabled={playing} onClick={() => play(p.file)}>
                    {p.text}
                  </button>
                ))}
              </div>
            )}
          </SigningPanel>
        ) : (
          <Consent onAgree={useCamera}>
            {problem && <p role="alert">{problem}</p>}
            <button type="button" onClick={useSample}>No camera handy? Use the sample signer</button>
          </Consent>
        )}
      </div>
      <div className="try-site">
        <fieldset className="try-sites">
          <legend>Voice site to sign to</legend>
          {SITES.map((s) => (
            <label key={s.id}>
              <input type="radio" name="site" checked={site === s.id} onChange={() => setSite(s.id)} />
              {s.name} <span>{s.how}</span>
            </label>
          ))}
        </fieldset>
        <iframe ref={frame} src={`/sites/${site}.html`} title="Northwind Internet, a voice-only support page" allow="microphone" />
      </div>
    </main>
  );
}
