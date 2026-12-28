import { isJunk } from '../../src/junk';

test.each(['Captioned by aslcaptions.com', 'Subtitles by the Amara.org community', 'Thanks for watching!', 'www.example.com', '', '   ', '...'])(
  'nobody signed this: %j',
  (t) => expect(isJunk(t)).toBe(true),
);
test.each(['Hello, everyone!', 'Thank you.', 'I watch captions on TV.', 'Yes.', 'My website is example.com', '7'])(
  'somebody may well have signed this: %j',
  (t) => expect(isJunk(t)).toBe(false),
);
