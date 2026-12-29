import { declines } from '../../lib/decline';

test.each([
  'https://www.police.uk/', 'https://nyc-police.org/report', 'https://www.fbi.gov/', 'https://text911.info/',
  'https://www.teladoc.com/', 'https://www.sofi.com/apply', 'chrome://settings', 'file:///C:/x.html', '', 'https://chromewebstore.google.com/x',
])('stays off on %s', (u) => expect(declines(u)).not.toBeNull());

test.each([
  'https://www.bing.com/', 'https://chatgpt.com/', 'https://justice.example.com/', 'https://nice.com/', 'https://policy.example.com/',
  'https://office.com/', 'http://localhost:3000/', 'https://example911.com/',
])('works on %s', (u) => expect(declines(u)).toBeNull());
