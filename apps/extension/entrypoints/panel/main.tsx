import '@soundproof/panel/panel.css';
import { cameraProblem, SigningPanel } from '@soundproof/panel';
import { Controller, openIris } from 'soundproof';
import { useEffect, useRef, useState } from 'react';
import { account, settings } from '../../lib/account';
import { declines } from '../../lib/decline';
import { alwaysOn, inject, originPattern, setAlways } from '../../lib/inject';
import { mount } from '../../lib/mount';
import { watchTab } from '../../lib/use-frames';

const tabId = Number(new URLSearchParams(location.search).get('tab'));

type View =
  | { is: 'loading' }
  | { is: 'setup' }
  | { is: 'declined'; why: string }
  | { is: 'problem'; words: string }
  | { is: 'on'; controller: Controller; camera: MediaStream; site: string; pattern: string };

function Panel() {
  const [view, setView] = useState<View>({ is: 'loading' });
  const [frames, setFrames] = useState<string[]>([]);
  const [always, setAlwaysState] = useState(false);
  const stop = useRef(() => {});

  async function open() {
    stop.current();
    setView({ is: 'loading' });
    const { consent, key } = await settings.get();
    const camera = await navigator.permissions.query({ name: 'camera' as PermissionName });
    if (!consent || camera.state !== 'granted') return setView({ is: 'setup' });

    const url = (await chrome.tabs.get(tabId)).url ?? '';
    const why = declines(url);
    if (why) return setView({ is: 'declined', why });

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, frameRate: 30 } });
    } catch (e) {
      return setView({ is: 'problem', words: cameraProblem(e) });
    }
    const { hub, stop: stopWatching } = watchTab(tabId, (origins) => void missing(origins).then(setFrames));
    const api = account(key);
    const controller = new Controller({
      port: hub.port,
      connect: () => openIris({ mint: api.mint, camera: stream }),
      say: api.say,
      feedback: api.feedback,
      fps: stream.getVideoTracks()[0]?.getSettings().frameRate,
    });
    // A page that loads again in this tab starts without us.
    const reloaded = (id: number, info: { status?: string }) => {
      if (id === tabId && info.status === 'loading') void inject(tabId).catch(() => {});
    };
    chrome.tabs.onUpdated.addListener(reloaded);
    stop.current = () => {
      chrome.tabs.onUpdated.removeListener(reloaded);
      controller.dispose();
      stopWatching();
      for (const t of stream.getTracks()) t.stop();
      stop.current = () => {};
    };
    try {
      await inject(tabId);
    } catch {
      stop.current();
      return setView({ is: 'problem', words: "Chrome doesn't let extensions into this page. Open the voice site and click the Soundproof icon there." });
    }
    controller.start();
    const pattern = originPattern(url);
    setAlwaysState(await alwaysOn(pattern));
    setView({ is: 'on', controller, camera: stream, site: new URL(url).hostname.replace(/^www\./, ''), pattern });
  }

  useEffect(() => {
    void open();
    const ready = (changes: object) => 'consent' in changes && void open();
    chrome.storage.local.onChanged.addListener(ready);
    return () => {
      chrome.storage.local.onChanged.removeListener(ready);
      stop.current();
    };
  }, []);

  switch (view.is) {
    case 'loading':
      return <main className="say" aria-busy="true" />;
    case 'setup':
      return (
        <main className="say">
          <h1>One step first</h1>
          <p>Read where your video goes and allow the camera. It takes a minute and is asked once.</p>
          <button type="button" className="yellow" onClick={() => chrome.tabs.create({ url: chrome.runtime.getURL('/welcome.html') })}>Set up Soundproof</button>
        </main>
      );
    case 'declined':
      return (
        <main className="say">
          <h1>Soundproof stays off here</h1>
          <p>It isn't made for {view.why}. A wrong word could cost too much.</p>
        </main>
      );
    case 'problem':
      return (
        <main className="say">
          <h1>Soundproof can't start</h1>
          <p role="alert">{view.words}</p>
          <button type="button" className="yellow" onClick={open}>Try again</button>
        </main>
      );
    case 'on':
      return (
        <main>
          {frames.map((origin) => (
            <div key={origin} className="ask">
              <p>The voice part of this page belongs to {new URL(origin).hostname}. Soundproof needs your permission to work inside it.</p>
              <button
                type="button"
                className="yellow"
                onClick={async () => {
                  if (!(await setAlways(`${origin}/*`, true))) return;
                  setFrames((f) => f.filter((o) => o !== origin));
                  await chrome.tabs.reload(tabId);
                }}
              >
                Allow it and reload the page
              </button>
            </div>
          ))}
          <SigningPanel controller={view.controller} camera={view.camera} site={view.site}>
            <label className="always">
              <input type="checkbox" checked={always} onChange={async (e) => setAlwaysState(await setAlways(view.pattern, e.target.checked))} />
              Always be ready on {view.site}
            </label>
          </SigningPanel>
        </main>
      );
  }
}

async function missing(origins: string[]): Promise<string[]> {
  const allowed = await Promise.all(origins.map((o) => alwaysOn(`${o}/*`)));
  return origins.filter((_, i) => !allowed[i]);
}

mount(<Panel />);
