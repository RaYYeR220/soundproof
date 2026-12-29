import type { MicBus } from './bus.ts';

/** Says whether Soundproof is switched on right now. Off means the browser behaves as it always did. */
export interface Gate {
  active(): boolean;
}

/** Neutral on purpose: what the microphone is called is nobody's hint that somebody signs. */
const DEVICE_LABEL = 'Microphone';
const DEVICE_ID = 'default';

/** Every track we handed out, so the reply tap doesn't take the person's own words for an answer. */
export const ownTracks = new WeakSet<MediaStreamTrack>();

/** Gives the site a microphone that carries approved text as speech. Returns the uninstaller. */
export function installMic(w: Window & typeof globalThis, bus: MicBus, gate: Gate, on: (listening: boolean) => void) {
  const md = w.MediaDevices?.prototype;
  if (!md) return { live: () => false, uninstall: () => {} };
  const native = {
    getUserMedia: md.getUserMedia,
    enumerateDevices: md.enumerateDevices,
    query: w.Permissions?.prototype.query,
    legacy: (w.Navigator.prototype as any).webkitGetUserMedia,
  };
  const live = new Set<MediaStreamTrack>();

  function hand(track: MediaStreamTrack): MediaStreamTrack {
    const { stop, clone } = track;
    Object.defineProperties(track, {
      label: { value: DEVICE_LABEL },
      applyConstraints: { value: async () => {} },
      stop: {
        value: () => {
          stop.call(track);
          if (live.delete(track) && live.size === 0) on(false);
        },
      },
      clone: { value: () => hand(clone.call(track)) },
    });
    live.add(track);
    ownTracks.add(track);
    if (live.size === 1) on(true);
    return track;
  }

  async function getUserMedia(this: MediaDevices, c?: MediaStreamConstraints): Promise<MediaStream> {
    if (!gate.active() || !c?.audio) return native.getUserMedia.call(this, c);
    // The camera is still the site's business: ask the browser for it, and pass a refusal on as it is.
    const video = c.video ? await native.getUserMedia.call(this, { ...c, audio: false }) : undefined;
    return new w.MediaStream([hand(bus.track()), ...(video?.getVideoTracks() ?? [])]);
  }

  md.getUserMedia = getUserMedia;
  md.enumerateDevices = async function () {
    const list = await native.enumerateDevices.call(this);
    if (!gate.active()) return list;
    const mic = { deviceId: DEVICE_ID, groupId: DEVICE_ID, kind: 'audioinput', label: DEVICE_LABEL } as const;
    return [{ ...mic, toJSON: () => mic } as MediaDeviceInfo, ...list];
  };
  if (native.query) {
    w.Permissions.prototype.query = async function (d) {
      const real = await native.query!.call(this, d);
      if ((d.name as string) !== 'microphone' || !gate.active()) return real;
      return new Proxy(real, {
        get: (t, k) => {
          if (k === 'state' || k === 'status') return 'granted';
          const v = Reflect.get(t, k, t);
          return typeof v === 'function' ? v.bind(t) : v;
        },
      });
    };
  }
  if (native.legacy) {
    (w.Navigator.prototype as any).webkitGetUserMedia = function (
      c: MediaStreamConstraints,
      ok: (s: MediaStream) => void,
      no: (e: unknown) => void,
    ) {
      this.mediaDevices.getUserMedia(c).then(ok, no);
    };
  }

  const uninstall = () => {
    md.getUserMedia = native.getUserMedia;
    md.enumerateDevices = native.enumerateDevices;
    if (native.query) w.Permissions.prototype.query = native.query;
    if (native.legacy) (w.Navigator.prototype as any).webkitGetUserMedia = native.legacy;
  };
  return { live: () => live.size > 0, uninstall };
}
