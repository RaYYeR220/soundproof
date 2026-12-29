/** Phrases for people without a camera: Sign-Speak's own avatar, sent through the same live pipeline. */
export const SAMPLES = [
  { file: 'stopped', short: 'Internet stopped', text: 'My internet stopped working this morning.' },
  { file: 'tech', short: 'Send a technician', text: 'Can you send a technician tomorrow morning?' },
  { file: 'home', short: 'I will be home', text: 'Yes, I will be home tomorrow.' },
  { file: 'close', short: 'Closing time', text: 'What time do you close today?' },
  { file: 'thanks', short: 'Thank you', text: 'Thank you for your help.' },
] as const;

export interface SampleCamera {
  stream: MediaStream;
  play(file: string): Promise<void>;
  stop(): void;
}

/** A camera that shows the avatar at rest until a phrase is played. */
export async function sampleCamera(): Promise<SampleCamera> {
  const canvas = Object.assign(document.createElement('canvas'), { width: 628, height: 512 });
  const g = canvas.getContext('2d')!;
  const load = (file: string) =>
    new Promise<HTMLVideoElement>((ok, no) => {
      const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', src: `/clips/${file}.mp4` });
      v.onloadeddata = () => ok(v);
      v.onerror = () => no(new Error('The sample could not be loaded.'));
    });
  const rest = await load('stopped');
  let now: HTMLVideoElement = rest;
  const timer = setInterval(() => g.drawImage(now, 0, 0, 628, 512), 1000 / 30);
  return {
    stream: canvas.captureStream(30),
    async play(file) {
      const v = await load(file);
      await v.play();
      now = v;
      await new Promise((done) => (v.onended = done));
      now = rest;
    },
    stop() {
      clearInterval(timer);
      canvas.captureStream().getTracks().forEach((t) => t.stop());
    },
  };
}
