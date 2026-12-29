import '@soundproof/panel/panel.css';
import { cameraProblem, SigningPanel } from '@soundproof/panel';
import { Controller, openIris } from 'soundproof';
import { useEffect, useRef, useState } from 'react';
import { account, settings } from '../../lib/account';
import { declines } from '../../lib/decline';
import { alwaysOn, inject, injectEarly, originPattern, setAlways } from '../../lib/inject';
import { mount } from '../../lib/mount';
import { watchTab } from '../../lib/use-frames';

const tabId = Number(new URLSearchParams(location.search).get('tab'));

type View =
  | { is: 'loading' }
  | { is: 'setup' }
  | { is: 'declined'; why: string }
  | { is: 'closed' }
  | { is: 'moved' }
  | { is: 'problem'; words: string }
  | { is: 'on'; controller: Controller; camera: MediaStream; site: string; pattern: string };

function Panel() {
  const [view, setView] = useState<View>({ is: 'loading' });
  const [frames, setFrames] = useState<string[]>([]);
  const [always, setAlwaysState] = useState(false);
  /** The page has loaded since we came, so it can't have looked for its microphone without us. */
  const [fresh, setFresh] = useState(false);
  const registered = useRef(false);
  const stop = useRef(() => {});

  async function open() {
    stop.current();
    setView({ is: 'loading' });
    const { consent, key } = await settings.get();
    const camera = await navigator.permissions.query({ name: 'camera' as PermissionName });
    if (!consent || camera.state !== 'granted') return setView({ is: 'setup' });

    // No address means no access: Chrome gives none for a click on a page that is still loading.
    const { url } = await chrome.tabs.get(tabId);
    if (!url) return setView({ is: 'closed' });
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
    // A page that loads again in this tab starts without us. On another site the click has to be repeated.
    const reloaded = (id: number, info: { status?: string }) => {
      if (id !== tabId) return;
      // Now and then Chrome still runs the early scripts in the page that is going away, and the new one has
      // nothing. Once it has loaded, whatever is missing is put in.
      if (info.status === 'complete' && !registered.current) void inject(tabId).catch(() => {});
      if (info.status !== 'loading') return;
      setFresh(true);
      // On a site that is always ready, Chrome has already run both halves.
      if (registered.current) return;
      injectEarly(tabId).catch(() => {
        stop.current();
        setView({ is: 'moved' });
      });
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
    const ready = await alwaysOn(pattern);
    registered.current = ready;
    setAlwaysState(ready);
    setFresh(ready);
    setView({ is: 'on', controller, camera: stream, site: new URL(url).hostname.replace(/^www\./, ''), pattern });
  }

  useEffect(() => {
    void open();
    const ready = (changes: object) => 'agreedAt' in changes && void open();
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
    case 'closed':
      return (
        <main className="say">
          <h1>Click the icon once more</h1>
          <p>Chrome lets Soundproof in when the page has finished loading. Its own pages, like settings and new tabs, stay closed.</p>
        </main>
      );
    case 'moved':
      return (
        <main className="say">
          <h1>You're on another site now</h1>
          <p>Soundproof only goes where you ask it to. Click its icon in the toolbar to sign to this one.</p>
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
            {!fresh && (
              <p className="fresh">
                Pressed the site's microphone and nothing happens here? It was open before Soundproof.{' '}
                <button type="button" onClick={() => chrome.tabs.reload(tabId)}>Reload the page</button>
              </p>
            )}
            <label className="always">
              <input type="checkbox" checked={always} onChange={async (e) => setAlwaysState((registered.current = await setAlways(view.pattern, e.target.checked)))} />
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
