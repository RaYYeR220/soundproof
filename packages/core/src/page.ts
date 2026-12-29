import { createMicBus } from './bus.ts';
import { installMic } from './mic.ts';
import type { FromPage, Port, ToPage, Via } from './protocol.ts';
import { installRecognition } from './recognition.ts';
import { installReplyTap } from './reply.ts';
import { installSpeechTap } from './speech.ts';

/**
 * Runs inside the site. Changes nothing until the panel arms it, and can be removed again.
 * It holds no keys, talks to no server and never sees the camera.
 */
export function startPageAgent(w: Window & typeof globalThis, port: Port): () => void {
  const bus = createMicBus();
  let armed = false;
  let midCall = false;
  let replies = 0;
  // Numbers start over when the page reloads; the panel's memory of them doesn't.
  const load = Math.random().toString(36).slice(2, 8);
  const gate = { active: () => armed };
  const post = (m: FromPage, transfer?: Transferable[]) => port.post(m, transfer);
  const listening = (via: Via) => (on: boolean) => post({ t: 'listening', via, on });

  // A site that already has the real microphone can't be given another one behind its back.
  const real = w.MediaDevices?.prototype.getUserMedia;
  if (real)
    w.MediaDevices.prototype.getUserMedia = async function (c) {
      const s = await real.call(this, c);
      const track = s.getAudioTracks()[0];
      if (track) {
        midCall = true;
        hello();
      }
      return s;
    };

  const recognition = installRecognition(w, gate, listening('recognition'));
  const mic = installMic(w, bus, gate, listening('microphone'));
  const undo = [
    mic.uninstall,
    recognition.uninstall,
    installSpeechTap(w, gate, (text) => post({ t: 'reply', id: `spoken-${load}-${++replies}`, text }), (on) => post({ t: 'speaking', on })),
  ];
  const tap = installReplyTap(w, bus);
  tap.onAudio((pcm, rate) => {
    if (armed) post({ t: 'audio', pcm: pcm.buffer as ArrayBuffer, rate }, [pcm.buffer]);
  });
  tap.onSpeaking((on) => post({ t: 'speaking', on }));

  const hello = () => post({ t: 'hello', url: w.location.href, title: w.document.title, armed, midCall });

  const stop = port.listen(async (m: ToPage) => {
    switch (m.t) {
      case 'arm':
        armed = m.on;
        if (!armed) bus.cancel();
        hello();
        // A panel that was closed and opened again finds the call where it was.
        if (armed && mic.live()) listening('microphone')(true);
        if (armed && recognition.hub.listening) listening('recognition')(true);
        break;
      case 'activity':
        recognition.hub.activity(m.signing);
        break;
      case 'hush':
        bus.cancel();
        break;
      case 'wait': {
        const ok = !recognition.hub.listening && (await bus.play(m.audio).then(() => true, () => false));
        post({ t: 'said', id: m.id, ok });
        break;
      }
      case 'say': {
        let ok = recognition.hub.final(m.text);
        if (!ok && m.audio && mic.live()) ok = await bus.play(m.audio).then(() => true, () => false);
        post({ t: 'said', id: m.id, ok });
      }
    }
  });
  hello();

  return () => {
    stop();
    armed = false;
    bus.cancel();
    tap.uninstall();
    for (const u of undo) u();
    if (real) w.MediaDevices.prototype.getUserMedia = real;
  };
}
