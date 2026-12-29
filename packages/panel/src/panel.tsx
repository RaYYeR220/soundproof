import type { Controller, ControllerState, Entry } from 'soundproof';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTooDark } from './use-light';
import { canResume, guide, headline, label } from './words';

export function useController(c: Controller): ControllerState {
  return useSyncExternalStore((cb) => c.subscribe(cb), () => c.state, () => c.state);
}

export interface PanelProps {
  controller: Controller;
  camera: MediaStream;
  /** What to call the site on screen. */
  site: string;
  /** Under the buttons: the web demo puts its sample phrases here, the extension its site switch. */
  children?: React.ReactNode;
}

/**
 * Teal is where signing is, light is where English is. The signer stands on the edge between them:
 * you while you sign, the avatar while the site's answer is signed.
 */
export function SigningPanel({ controller, camera, site, children }: PanelProps) {
  const s = useController(controller);
  const { turn } = s;
  const [mirror, setMirror] = useState(true);
  const tooDark = useTooDark(camera);
  const review = turn.phase === 'checking' || turn.phase === 'saying';
  const answer = answerOnStage(turn.log);
  const answered = answer !== null && (turn.phase === 'ready' || turn.phase === 'reading');
  const onStage = s.avatar && s.call === 'ready' && answered ? 'site' : 'you';
  const mine = turn.log.findLast((e) => e.who === 'you');

  return (
    <section className="sp" data-state={s.call === 'ready' || review ? turn.phase : s.call} data-stage={onStage} aria-label="Soundproof">
      <header className="sp-top">
        <p className="sp-state">
          <i aria-hidden="true" />
          <strong role="status">{headline(s, site)}</strong>
          <Held since={s.heldSince} />
        </p>
        {answered ? (
          <>
            <p className="sp-answer">{answer}</p>
            {s.avatar && <p className="sp-note">{s.avatarSigning ? 'Computer-made signing' : 'Computer-made signing, a few seconds behind the text'}</p>}
          </>
        ) : (
          <p className="sp-guide">{guide(s, site, tooDark)}</p>
        )}
      </header>

      <figure className="sp-you">
        <Video stream={camera} label="Your camera" mirror={mirror} />
      </figure>
      {s.avatar && (
        <figure className="sp-them">
          <Video stream={controller.avatarStream} label="Computer-made signing of the answer above" />
        </figure>
      )}

      <div className="sp-strip">
        <div className="sp-english">
          <p className="sp-label" id="sp-label">{label(s)}</p>
          {review ? (
            <fieldset className="sp-phrases" disabled={turn.phase === 'saying'} aria-labelledby="sp-label">
              {turn.phrases.map((p, at) => (
                <div key={p.id} className="sp-phrase">
                  <textarea aria-label={`Phrase ${at + 1} of ${turn.phrases.length}`} value={p.text} onChange={(e) => controller.edit(at, e.target.value)} onFocus={() => (controller.typing = true)} onBlur={() => (controller.typing = false)} rows={1} maxLength={400} />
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
              {turn.phase !== 'signing' && mine && <b>{mine.text}</b>}
              {!turn.settled && !turn.live && !turn.phrases.length && !(turn.phase !== 'signing' && mine) && <em>It appears here when your hands rest.</em>}
            </p>
          )}
        </div>
        <Actions controller={controller} s={s} site={site} review={review} />
        {children}
        <Settings controller={controller} s={s} mirror={mirror} setMirror={setMirror} />
        <Conversation log={turn.log} site={site} />
      </div>
    </section>
  );
}

function Actions({ controller, s, site, review }: { controller: Controller; s: ControllerState; site: string; review: boolean }) {
  const { turn } = s;
  const saying = turn.phase === 'saying';
  return (
    <div className="sp-actions">
      {(s.call === 'off' || s.call === 'ended') && canResume(s.reason) && !review && (
        <button type="button" className="sp-main" onClick={() => controller.start()}>{s.call === 'off' ? 'Connect' : 'Continue'}</button>
      )}
      {s.call === 'ready' && !review && !s.reading && (
        <button type="button" className="sp-main" disabled={turn.phase === 'signing'} onClick={() => controller.begin()}>Start signing</button>
      )}
      {s.reading && (
        <>
          <button type="button" className="sp-main" onClick={() => controller.finish()}>I'm done</button>
          <button type="button" onClick={() => controller.again()}>Start over</button>
        </>
      )}
      {review && (
        <>
          <button type="button" className="sp-main" disabled={!turn.siteListening || !turn.draft.trim() || saying} onClick={() => void controller.send()}>Send to {site}</button>
          {s.sendAt !== null && <button type="button" onClick={() => controller.hold()}>Wait, don't send</button>}
          <button type="button" disabled={saying} onClick={() => controller.again()}>Start over</button>
        </>
      )}
    </div>
  );
}

function Settings({ controller, s, mirror, setMirror }: { controller: Controller; s: ControllerState; mirror: boolean; setMirror(on: boolean): void }) {
  const [share, setShare] = useState(controller.shareCorrections);
  const [ask, setAsk] = useState(controller.askToWait);
  return (
    <div className="sp-settings">
      <Switch on={s.avatar} set={(on) => controller.setAvatar(on)}>Answers in ASL</Switch>
      <details>
        <summary>Settings</summary>
        <Switch on={s.mode === 'flow'} set={(on) => controller.setMode(on ? 'flow' : 'check')}>Send by itself when I stop signing</Switch>
        <Switch on={ask} set={(on) => { controller.askToWait = on; setAsk(on); }}>Ask voice agents to wait while I sign</Switch>
        <Switch on={mirror} set={setMirror}>Mirror my camera</Switch>
        <Switch on={share} set={(on) => { controller.shareCorrections = on; setShare(on); }}>Send my corrections to Sign-Speak to improve IRIS</Switch>
      </details>
    </div>
  );
}

function Switch({ on, set, children }: { on: boolean; set(on: boolean): void; children: React.ReactNode }) {
  return (
    <label className="sp-switch">
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} />
      {children}
    </label>
  );
}

function Video({ stream, label, mirror }: { stream: MediaStream | null; label: string; mirror?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted aria-label={label} data-mirror={mirror || undefined} />;
}

/** How long the site has been kept waiting. It informs, it doesn't hurry. */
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

/**
 * What the site last had to say to you. "Take your time", said to our own waiting line, must not
 * push a real answer off the stage while you are still reading or watching it.
 */
export function answerOnStage(log: Entry[]): string | null {
  const since = log.slice(log.findLastIndex((e) => e.who === 'you') + 1);
  const site = since.filter((e, i) => e.who === 'site' && since[i - 1]?.who !== 'soundproof');
  const text = (site.length ? site : since.filter((e) => e.who === 'site')).map((e) => e.text).join(' ');
  return text || null;
}

function Conversation({ log, site }: { log: Entry[]; site: string }) {
  const end = useRef<HTMLOListElement>(null);
  useEffect(() => {
    end.current?.scrollTo({ top: end.current.scrollHeight });
  }, [log]);
  return (
    <ol ref={end} className="sp-log" role="log" aria-label="Conversation" tabIndex={0} hidden={!log.length}>
      {byTurn(log).map((e, i) => (
        <li key={i} data-who={e.who}>
          <span>{WHO[e.who](site)}</span> {e.text}
        </li>
      ))}
    </ol>
  );
}
