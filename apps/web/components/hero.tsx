'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Nav } from './chrome';
import css from './hero.module.css';
import { TURNS, times, type View, view } from './replay';

/** The still picture for people who asked for less motion: heard, answered, mid-answer. */
const STILL = times(TURNS[0]!).sign + 2;

export function Hero({ proof }: { proof: string }) {
  const [playing, setPlaying] = useState(true);
  const [turn, setTurn] = useState(0);
  const [v, setView] = useState<View>(() => view(0, null, STILL));
  const clock = useRef({ turn: 0, before: null as number | null, t: STILL, playing: true });
  const you = useRef<(HTMLVideoElement | null)[]>([]);
  const them = useRef<(HTMLVideoElement | null)[]>([]);
  const rest = useRef<HTMLVideoElement>(null);

  function draw() {
    const c = clock.current;
    const u = TURNS[c.turn]!;
    const next = view(c.turn, c.before, c.t);
    setView((old) => (Object.keys(next).every((k) => old[k as keyof View] === next[k as keyof View]) ? old : next));
    you.current.forEach((el, i) => el && hold(el, i === c.turn, u.from + c.t, u.stop, c.playing));
    them.current.forEach((el, i) => {
      if (!el) return;
      const { long } = TURNS[i]!;
      const old = next.signing === i && i !== c.turn;
      hold(el, next.signing === i, old ? long : c.t - times(TURNS[i]!).sign, long - 0.06, c.playing);
    });
    if (rest.current) hold(rest.current, next.signing === null, 0.1, 0.1, false);
  }
  function choose(i: number) {
    const c = clock.current;
    c.before = view(c.turn, c.before, c.t).signing;
    c.turn = i;
    // Paused stays paused: show the end of the turn instead of starting to move.
    c.t = c.playing ? 0 : times(TURNS[i]!).sign + 2;
    setTurn(i);
    draw();
  }
  function play(on: boolean) {
    clock.current.playing = on;
    setPlaying(on);
    draw();
  }

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) play(false);
    let last = 0;
    let id = requestAnimationFrame(function tick(ms) {
      const c = clock.current;
      const step = Math.min((ms - last) / 1000, 0.1);
      last = ms;
      if (c.playing && !document.hidden) {
        c.t += step;
        if (c.t >= times(TURNS[c.turn]!).end) choose((c.turn + 1) % TURNS.length);
        draw();
      }
      id = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div className={css.hero}>
      <header><Nav /></header>
      <div className={`wrap ${css.copy}`}>
        <h1>Sign to it.<br />It signs back.</h1>
        <p className={css.sub}>Sign ASL to a site that only listens. You check the English, the site hears speech, and its answer comes back as text and ASL.</p>
        <div className={css.cta}>
          <Link className="go" href="/try">Try it now</Link>
          <Link className="quiet" href="/install">Add to Chrome</Link>
        </div>
        <p className={css.proof}>{proof}</p>
      </div>

      <section className={css.line} aria-label="What was signed to the site">
        <div className="wrap">
          <div className={css.you} role="img" aria-label="Computer-made signing: the person who signs to the site">
            {TURNS.map((u, i) => <Clip key={u.clip} src={u.clip} first={i === 0} ref={(el) => void (you.current[i] = el)} />)}
          </div>
          <div className={css.sent}>
            <p className={css.label}><b>{v.who}</b> <span>{v.mark}</span></p>
            <p className={css.said} data-guess={!v.sure || undefined}><span>{v.said}</span></p>
          </div>
          <div className={css.heard}>
            <b>{v.heard ? 'Northwind heard it' : 'Northwind only listens'}</b>
            <small>{TURNS[turn]!.source}</small>
          </div>
          <div className={css.track}><i style={{ transform: `scaleX(${v.sentBy})` }} /></div>
        </div>
      </section>

      <section className={`wrap ${css.answer}`} aria-label="What the site answered">
        <div className={css.says}>
          <b>{v.site}</b>
          <small>Computer-made signing</small>
          <p>{v.answer}</p>
        </div>
        <div className={css.signer} role="img" aria-label="Computer-made signing of the site's answer. The same words are shown as text.">
          <Clip src="thanks" first className={css.rest} ref={rest} />
          {TURNS.map((u, i) => <Clip key={u.signed} src={u.signed} first={i === 0} ref={(el) => void (them.current[i] = el)} />)}
        </div>
      </section>

      <div className={css.pick}>
        <div className="wrap" role="group" aria-label="Choose what to sign">
          <span>Sign this:</span>
          {TURNS.map((u, i) => (
            <button key={u.button} type="button" aria-pressed={i === turn} onClick={() => choose(i)}>{u.button}</button>
          ))}
          <span className={css.note}>Both signers are computer-made. Recorded Dec 29.</span>
          <button type="button" className={css.pause} onClick={() => play(!playing)}><i data-on={playing || undefined} aria-hidden="true" />{playing ? 'Pause' : 'Play'}</button>
        </div>
      </div>
    </div>
  );
}

function Clip({ src, first, ...rest }: { src: string; first: boolean; className?: string; ref: React.Ref<HTMLVideoElement> }) {
  return <video {...rest} src={`/clips/${src}.mp4`} muted playsInline preload={first ? 'auto' : 'metadata'} disablePictureInPicture aria-hidden="true" tabIndex={-1} />;
}

/** Keeps a clip on the replay's clock. */
function hold(v: HTMLVideoElement, on: boolean, want: number, end: number, playing: boolean) {
  v.toggleAttribute('data-on', on);
  if (!on) return void (v.paused || v.pause());
  const to = Math.max(0, Math.min(want, end));
  if (Math.abs(v.currentTime - to) > 0.3) v.currentTime = to;
  const run = playing && to < end - 0.05;
  if (run && v.paused) void v.play().catch(() => {});
  else if (!run && !v.paused) v.pause();
}
