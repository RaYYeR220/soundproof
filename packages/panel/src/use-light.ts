import { useEffect, useState } from 'react';

/** Average brightness, 0 to 255, below which hands melt into the room. */
const DARK = 45;

/** Looks at the camera every two seconds. The picture never leaves this function. */
export function useTooDark(camera: MediaStream): boolean {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const video: HTMLVideoElement = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
    video.srcObject = camera;
    const canvas = Object.assign(document.createElement('canvas'), { width: 32, height: 24 });
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    void video.play().catch(() => {});
    const timer = setInterval(() => {
      if (video.readyState < 2) return;
      g.drawImage(video, 0, 0, 32, 24);
      const { data } = g.getImageData(0, 0, 32, 24);
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += data[i]! * 0.3 + data[i + 1]! * 0.59 + data[i + 2]! * 0.11;
      setDark(sum / (data.length / 4) < DARK);
    }, 2_000);
    return () => {
      clearInterval(timer);
      video.srcObject = null;
    };
  }, [camera]);
  return dark;
}
