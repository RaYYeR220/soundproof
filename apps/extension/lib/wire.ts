/** Extension ports carry JSON only, so sound travels as base64. */
export function pack(m: any): any {
  if (m.pcm) return { ...m, pcm: encode(m.pcm) };
  if (m.audio) return { ...m, audio: encode(m.audio) };
  return m;
}

export function unpack(m: any): any {
  if (typeof m.pcm === 'string') return { ...m, pcm: decode(m.pcm) };
  if (typeof m.audio === 'string') return { ...m, audio: decode(m.audio) };
  return m;
}

function encode(b: ArrayBuffer): string {
  const bytes = new Uint8Array(b);
  let s = '';
  // In pieces: a whole reply at once would overflow the argument list.
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function decode(s: string): ArrayBuffer {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
}
