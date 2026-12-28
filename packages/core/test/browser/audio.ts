/** A mono 16-bit WAV with a sine tone, small enough to decode instantly. */
export function toneWav(seconds = 0.5, hz = 440, rate = 16_000): ArrayBuffer {
  const n = Math.round(seconds * rate);
  const v = new DataView(new ArrayBuffer(44 + n * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((2 * Math.PI * hz * i) / rate) * 16_000, true);
  return v.buffer as ArrayBuffer;
}

/** Loudest RMS level heard on a stream over a stretch of time. */
export async function loudest(stream: MediaStream, ms: number): Promise<number> {
  const ctx = new AudioContext();
  const probe = ctx.createAnalyser();
  probe.fftSize = 1024;
  ctx.createMediaStreamSource(stream).connect(probe);
  const buf = new Float32Array(probe.fftSize);
  let max = 0;
  const end = performance.now() + ms;
  while (performance.now() < end) {
    probe.getFloatTimeDomainData(buf);
    max = Math.max(max, Math.sqrt(buf.reduce((s, x) => s + x * x, 0) / buf.length));
    await new Promise((r) => setTimeout(r, 20));
  }
  await ctx.close();
  return max;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
