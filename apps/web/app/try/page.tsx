'use client';

import { Consent, cameraProblem, SigningPanel } from '@soundproof/panel';
import '@soundproof/panel/panel.css';
import { useEffect, useRef, useState } from 'react';
import { Controller, framePort, openIris } from 'soundproof';
import { feedback, mint, say } from '../../lib/client';
import { Nav } from '../../components/chrome';
import { SAMPLES, type SampleCamera, sampleCamera } from './sample-camera';
import css from './try.module.css';

/** Two voice pages that know nothing about signing: one listens through the browser, one through the raw microphone. */
const SITES = [
  { id: 'helpline', name: 'Support line', how: 'A page that uses the browser\'s speech recognition' },
  { id: 'agent', name: 'Voice agent', how: 'A page that takes your microphone, and gets impatient' },
] as const;

export default function Try() {
  const [site, setSite] = useState<(typeof SITES)[number]['id']>('helpline');
  const frame = useRef<HTMLIFrameElement>(null);
  const camera = useRef<MediaStream | null>(null);
  const [controller, setController] = useState<Controller | null>(null);
  const [sample, setSample] = useState<SampleCamera | null>(null);
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState('');
  /** Every click that gets through opens a call, and only two fit in the account. */
  const starting = useRef(false);
  const [busy, setBusy] = useState(false);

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
    c.setAvatar(true);
    setController(c);
    c.start();
  }
  async function begin(open: () => Promise<void>, wrong: (e: unknown) => string) {
    if (starting.current) return;
    starting.current = true;
    setBusy(true);
    setProblem('');
    try {
      await open();
    } catch (e) {
      setProblem(wrong(e));
      starting.current = false;
    }
    setBusy(false);
  }
  const useCamera = () =>
    begin(async () => connect(await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 30 } })), cameraProblem);
  const useSample = () =>
    begin(async () => {
      const s = await sampleCamera();
      setSample(s);
      connect(s.stream);
    }, () => 'The sample signer could not be loaded. Try again.');
  async function play(file: string) {
    setPlaying(true);
    await sample!.play(file).catch(() => {});
    setPlaying(false);
  }

  return (
    <div className={css.page}>
      <header className={css.bar}><Nav /></header>
      <main id="main" className={css.split}>
        <h1 className="sr">Try signing to a voice site</h1>
        <div className={css.panel} data-sample={sample ? '' : undefined}>
          {controller ? (
            <SigningPanel controller={controller} camera={camera.current!} site="Northwind">
              {sample && (
                <div className={css.samples} role="group" aria-label="Sample phrases">
                  <span>Sign this:</span>
                  {SAMPLES.map((p) => (
                    <button key={p.file} type="button" disabled={playing} onClick={() => play(p.file)} title={p.text}>{p.short}</button>
                  ))}
                  <small>The sample signer is Sign-Speak's avatar, sent the way your camera would be.</small>
                </div>
              )}
            </SigningPanel>
          ) : (
            <div className={css.consent}>
              <Consent onAgree={useCamera} busy={busy}>
                <button type="button" disabled={busy} onClick={useSample}>Agree and use the sample signer</button>
                {problem && <p role="alert">{problem}</p>}
              </Consent>
            </div>
          )}
        </div>
        <div className={css.site}>
          <fieldset className={css.sites}>
            <legend>Sign to</legend>
            {SITES.map((s) => (
              <label key={s.id}>
                <input type="radio" name="site" checked={site === s.id} onChange={() => setSite(s.id)} />
                {s.name}
              </label>
            ))}
            <p>{SITES.find((s) => s.id === site)!.how}</p>
          </fieldset>
          <iframe ref={frame} src={`/sites/${site}.html`} title="Northwind Internet, a voice-only support page" allow="microphone" />
        </div>
      </main>
    </div>
  );
}
