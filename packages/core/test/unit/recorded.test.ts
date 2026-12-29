import { recorded } from '../../src/recorded';
import { WAITING_LINE } from '../../src/controller';

const file = new Uint8Array([1, 2, 3]).buffer;
const made = new Uint8Array([9]).buffer;
const say = vi.fn(async () => made);
afterEach(() => { vi.unstubAllGlobals(); say.mockClear(); });

test('the waiting line comes from the file, without a word to the voice service', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(file)));
  expect(new Uint8Array(await recorded('/line.mp3', say)(WAITING_LINE))).toEqual(new Uint8Array(file));
  expect(say).not.toHaveBeenCalled();
});

test('everything the person approved is voiced', async () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  expect(await recorded('/line.mp3', say)('Where is my order?')).toBe(made);
  expect(fetch).not.toHaveBeenCalled();
});

test.each([['missing', async () => new Response('', { status: 404 })], ['unreachable', async () => { throw new TypeError(); }]])('a file that is %s falls back to the voice', async (_, fetch) => {
  vi.stubGlobal('fetch', fetch);
  expect(await recorded('/line.mp3', say)(WAITING_LINE)).toBe(made);
});
