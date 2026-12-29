import Link from 'next/link';
import css from './chrome.module.css';

export const REPO = 'https://github.com/RaYYeR220/soundproof';

export function Nav() {
  return (
    <nav className={`wrap ${css.nav}`} aria-label="Main">
      <Link className={css.brand} href="/">Soundproof</Link>
      <div>
        <Link href="/#how">How it works</Link>
        <Link href="/install">Install</Link>
        <a href={REPO}>GitHub</a>
      </div>
    </nav>
  );
}

export function Footer() {
  return (
    <footer className={css.footer}>
      <div className="wrap">
        <p className={css.close}>Got something to ask a machine?</p>
        <div className={css.cta}>
          <Link className="go" href="/try">Try it now</Link>
          <Link className="quiet" href="/install">Add to Chrome</Link>
        </div>
        <div className={css.links}>
          <a href={`${REPO}/blob/main/docs/CLAIMS.md`}>What we claim, and what we don't</a>
          <Link href="/privacy">Where your video goes</Link>
          <a href={REPO}>Source, MIT</a>
          <a href="https://www.sign-speak.com">Signing read by Sign-Speak's IRIS 5</a>
        </div>
      </div>
    </footer>
  );
}
