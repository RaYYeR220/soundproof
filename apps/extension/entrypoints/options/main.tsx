import { useEffect, useState } from 'react';
import { settings, SIGN_SPEAK } from '../../lib/account';
import { setAlways } from '../../lib/inject';
import { mount } from '../../lib/mount';

function Options() {
  const [saved, setSaved] = useState(false);
  const [key, setKey] = useState('');
  const [note, setNote] = useState('');
  const [sites, setSites] = useState<string[]>([]);
  const readSites = async () => setSites(((await chrome.permissions.getAll()).origins ?? []).filter((o) => o !== SIGN_SPEAK));

  useEffect(() => {
    void settings.get().then((s) => setSaved(!!s.key));
    void readSites();
  }, []);

  async function save() {
    // The permission question has to come straight from the click.
    if (!(await chrome.permissions.request({ origins: [SIGN_SPEAK] }))) return setNote('Without that permission the key can’t be used.');
    const res = await fetch('https://api.sign-speak.com/v1/models', { headers: { authorization: `Bearer ${key.trim()}` } }).catch(() => null);
    if (!res?.ok) return setNote(res?.status === 401 ? 'Sign-Speak doesn’t know this key.' : 'Sign-Speak didn’t answer. Try again.');
    await settings.set({ key: key.trim() });
    setKey('');
    setSaved(true);
    setNote('Saved. New sessions use your key.');
  }

  return (
    <main className="wide">
      <header>
        <h1>Settings</h1>
      </header>
      <div className="on-teal" />
      <section className="part">
        <h2>Your Sign-Speak key</h2>
        <p>Without a key you share a small daily allowance with everybody else. With your own there is no limit from us. It stays on this computer and is sent to Sign-Speak only.</p>
        {saved ? (
          <button type="button" onClick={() => settings.forgetKey().then(() => (setSaved(false), setNote('Forgotten.')))}>Forget my key</button>
        ) : (
          <form className="row" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <input type="password" aria-label="Sign-Speak secret key" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} />
            <button type="submit" className="ink" disabled={!key.trim()}>Save</button>
          </form>
        )}
        <p role="status">{note}</p>
      </section>
      <section className="part">
        <h2>Sites that are always ready</h2>
        {sites.length ? (
          <ul>
            {sites.map((s) => (
              <li key={s} className="row">
                {s.replace(/\/\*$/, '')}
                <button type="button" onClick={() => setAlways(s, false).then(readSites)}>Remove</button>
              </li>
            ))}
          </ul>
        ) : (
          <p>None yet. Soundproof works only where you click its icon.</p>
        )}
      </section>
    </main>
  );
}

mount(<Options />);
