import type { Controller, ControllerState, Entry } from 'soundproof';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { canResume, headline } from './words';

export function useController(c: Controller): ControllerState {
  return useSyncExternalStore((cb) => c.subscribe(cb), () => c.state, () => c.state);
}

export interface PanelProps {
  controller: Controller;
  camera: MediaStream;
  /** What to call the site on screen. */
  site: string;
  /** Under the self-view: the web demo puts its sample phrases here. */
  children?: React.ReactNode;
}

export function SigningPanel({ controller, camera, site, children }: PanelProps) {
  const s = useController(controller);
  const { turn } = s;
  const [mirror, setMirror] = useState(true);
  const [share, setShare] = useState(controller.shareCorrections);
  const [ask, setAsk] = useState(controller.askToWait);
  const words = headline(s, site);
  const kind = s.call === 'ended' ? 'ended' : s.call !== 'ready' ? 'connecting' : turn.phase;
  const review = turn.phase === 'checking' || turn.phase === 'saying';
  // The reply takes the big picture while it is being signed, the person's own camera the rest of the time.
  const showAvatar = s.avatar && turn.phase !== 'signing';

  return (
    <section className="sp" data-state={kind} aria-label="Soundproof">
      <header className="sp-state">
        <i aria-hidden="true" />
        <strong role="status">{words}</strong>
        <Held since={s.heldSince} />
      </header>

      <div className="sp-english">
        {review ? (
          <fieldset className="sp-phrases" disabled={turn.phase === 'saying'}>
            <legend>{site} will hear</legend>
            {turn.phrases.map((p, at) => (
              <div key={p.id} className="sp-phrase">
                <textarea aria-label={`Phrase ${at + 1} of ${turn.phrases.length}`} value={p.text} onChange={(e) => controller.edit(at, e.target.value)} rows={1} maxLength={400} />
                {turn.phrases.length > 1 && (
                  <>
                    <button type="button" aria-label={`Sign phrase ${at + 1} again`} onClick={() => controller.redo(at)}>Sign again</button>
                    <button type="button" aria-label={`Remove phrase ${at + 1}`} onClick={() => controller.remove(at)}>Remove</button>
                  </>
                )}
              </div>
            ))}
          </fieldset>
        ) : (
          <p className="sp-live">
            {turn.phrases.map((p, at) => (at === turn.redo ? <s key={p.id}>{p.text} </s> : <b key={p.id}>{p.text} </b>))}
            {turn.settled && <b>{turn.settled} </b>}
            {turn.live && <span>{turn.live}</span>}
            {!turn.settled && !turn.live && !turn.phrases.length && <em>{turn.phase === 'signing' ? 'Your English appears here' : ' '}</em>}
          </p>
        )}
      </div>

      <div className="sp-stage" data-avatar={showAvatar || undefined}>
        <figure className="sp-self">
          <Video stream={camera} label="Your camera" mirror={mirror} />
        </figure>
        {s.avatar && (
          <figure className="sp-avatar" hidden={!showAvatar}>
            <Video stream={controller.avatarStream} label="Computer-made signing of the reply" />
            <figcaption>Computer-made signing</figcaption>
          </figure>
        )}
      </div>
      {children}

      <div className="sp-actions">
        {(s.call === 'off' || s.call === 'ended') && canResume(s.reason) && !review && (
          <button type="button" className="sp-main" onClick={() => controller.start()}>
            {s.call === 'off' ? 'Connect' : 'Continue'}
          </button>
        )}
        {s.call === 'ready' && !review && !s.reading && (
          <button type="button" className="sp-main" disabled={turn.phase === 'signing'} onClick={() => controller.begin()}>
            Start signing
          </button>
        )}
        {s.reading && (
          <>
            <button type="button" className="sp-main" onClick={() => controller.finish()}>I'm done</button>
            <button type="button" onClick={() => controller.again()}>Start over</button>
          </>
        )}
        {review && (
          <>
            <button type="button" className="sp-main" disabled={!turn.siteListening || !turn.draft.trim() || turn.phase === 'saying'} onClick={() => void controller.send()}>
              Send to {site}
            </button>
            {s.sendAt !== null && <button type="button" onClick={() => controller.hold()}>Wait, don't send</button>}
            <button type="button" disabled={turn.phase === 'saying'} onClick={() => controller.again()}>Start over</button>
          </>
        )}
      </div>
      <p className="sp-hint">
        {s.voiceFailed
          ? "The voice for this site couldn't be made. Your text is still here, try sending again."
          : s.weakLink
            ? 'Your connection is thin right now, so signing may be misread. Move closer to the router or close other calls.'
          : s.sendAt !== null
            ? 'Sending in a moment.'
            : review
              ? turn.missed
                ? "I couldn't read the last part. Sign it again, or send what is here."
                : 'You can change the text, or keep signing to add to it.'
              : s.call === 'ready' && !s.reading
                ? 'Or just start. It notices when your hands move, and when they rest.'
                : ' '}
      </p>

      <Conversation log={turn.log} site={site} />

      <details className="sp-settings">
        <summary>Settings</summary>
        <label><input type="checkbox" checked={s.avatar} onChange={(e) => controller.setAvatar(e.target.checked)} /> Sign the replies with an avatar</label>
        <label><input type="checkbox" checked={s.mode === 'flow'} onChange={(e) => controller.setMode(e.target.checked ? 'flow' : 'check')} /> Send by itself when I stop signing</label>
        <label><input type="checkbox" checked={ask} onChange={(e) => { controller.askToWait = e.target.checked; setAsk(e.target.checked); }} /> Ask voice agents to wait while I sign</label>
        <label><input type="checkbox" checked={mirror} onChange={(e) => setMirror(e.target.checked)} /> Mirror my camera</label>
        <label>
          <input type="checkbox" checked={share} onChange={(e) => { controller.shareCorrections = e.target.checked; setShare(e.target.checked); }} />
          Send my corrections to Sign-Speak to improve IRIS
        </label>
      </details>
    </section>
  );
}

function Video({ stream, label, mirror }: { stream: MediaStream | null; label: string; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted aria-label={label} data-mirror={mirror || undefined} />;
}

function Held({ since }: { since: number | null }) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (since === null) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [since]);
  if (since === null || now < since) return null;
  const s = Math.floor((now - since) / 1000);
  return <span className="sp-held">{`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`}</span>;
}

const WHO: Record<Entry['who'], (site: string) => string> = { you: () => 'You', soundproof: () => 'Soundproof, for you', site: (s) => s };

/** A long answer is written down in pieces. On screen it is one answer. */
export function byTurn(log: Entry[]): Pick<Entry, 'who' | 'text'>[] {
  const out: Pick<Entry, 'who' | 'text'>[] = [];
  for (const { who, text } of log) {
    const last = out.at(-1);
    if (who === 'site' && last?.who === 'site') last.text += ` ${text}`;
    else out.push({ who, text });
  }
  return out;
}

function Conversation({ log, site }: { log: Entry[]; site: string }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [log]);
  return (
    <ol className="sp-log" role="log" aria-label="Conversation" tabIndex={0}>
      {byTurn(log).map((e, i, all) => (
        <li key={i} data-who={e.who} ref={i === all.length - 1 ? end : undefined}>
          <span>{WHO[e.who](site)}</span> {e.text}
        </li>
      ))}
    </ol>
  );
}
