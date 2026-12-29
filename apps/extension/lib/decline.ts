/**
 * Sign-Speak's terms rule these out, and a misread word costs too much there. The list is short and
 * obvious on purpose; the consent screen names the rest.
 */
const RULES: [RegExp, string][] = [
  [/(^|\.)(911|112|999)\.|(^|[.-])emergency[.-]|(^|\.)text911\./, 'emergency services'],
  [/(^|[.-])(police|sheriff|fbi|ice|cbp|interpol)[.-]/, 'police and law enforcement'],
  [/(^|\.)(teladoc|amwell|mdlive|doctorondemand|zocdoc|plushcare)\./, 'medical care'],
  [/(^|\.)(lendingclub|sofi|rocketmortgage|prosper|upstart|lendingtree|creditkarma)\./, 'loan and credit applications'],
];

/** Why Soundproof stays off here, or null when it can work. */
export function declines(url: string): string | null {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return 'this kind of page';
  }
  if (!/^https?:$/.test(u.protocol)) return 'this kind of page';
  if (/^(chromewebstore\.google|chrome\.google)\.com$/.test(u.hostname)) return 'the Chrome Web Store';
  return RULES.find(([r]) => r.test(u.hostname))?.[1] ?? null;
}
