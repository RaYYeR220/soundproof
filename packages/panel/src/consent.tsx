/** Shown before the camera turns on. Sign-Speak asks for it, and a person should know where the video goes. */
export function Consent({ onAgree, children }: { onAgree(): void; children?: React.ReactNode }) {
  return (
    <section className="sp-consent" aria-labelledby="sp-consent-title">
      <h2 id="sp-consent-title">Before the camera turns on</h2>
      <ul>
        <li>Your camera video goes to Sign-Speak, whose IRIS 5 model reads the signing. They may keep it and use it to train their models.</li>
        <li>Soundproof itself stores no video and no text.</li>
        <li>The English can be wrong. You see it before the site hears it.</li>
        <li>Don't use it for emergencies, police, medical questions, or loan and credit applications.</li>
      </ul>
      <p>
        By going on you accept Sign-Speak's{' '}
        <a href="https://www.sign-speak.com/legal/customer" target="_blank" rel="noreferrer">End User License Agreement</a> and{' '}
        <a href="https://www.sign-speak.com/legal/privacy" target="_blank" rel="noreferrer">Privacy Policy</a>.
      </p>
      <button type="button" className="sp-main" onClick={onAgree}>
        Agree and turn on the camera
      </button>
      {children}
    </section>
  );
}
