// A small voice agent on the plain microphone: it waits for speech, answers with speech, and gets
// impatient in silence, the way hosted agents do. It knows nothing about signing.
const RATE = 16000;
const LOUD = 0.012;
const TURN_ENDS_MS = 800;
const PATIENCE_MS = 7000;
const GREETING = 'Hi, this is Northwind Internet support. How can I help?';
const NAG = 'Are you still there?';

const button = document.getElementById('call');
const state = document.getElementById('state');
let call = null;

button.onclick = () => (call ? hangUp('Call ended') : pickUp());

async function pickUp() {
  button.disabled = true;
  let mic;
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    button.disabled = false;
    state.textContent = 'This page needs your microphone';
    return;
  }
  const context = new AudioContext({ sampleRate: RATE });
  await context.audioWorklet.addModule('/sites/agent-ear.js');
  const ear = new AudioWorkletNode(context, 'ear', { numberOfOutputs: 0 });
  context.createMediaStreamSource(mic).connect(ear);
  call = { mic, context, messages: [], turn: [], before: [], speech: null, quietSince: Date.now(), nags: 0, busy: true };
  ear.port.onmessage = (event) => call && listen(call, event.data);
  button.disabled = false;
  button.textContent = 'End the call';
  await playFile(call, '/sites/agent-greeting.mp3', GREETING);
}

function hangUp(note) {
  call.mic.getTracks().forEach((track) => track.stop());
  call.context.close();
  call = null;
  button.textContent = 'Start a call';
  state.textContent = note;
}

function listen(c, piece) {
  const now = Date.now();
  const loud = Math.sqrt(piece.reduce((sum, x) => sum + x * x, 0) / piece.length) > LOUD;
  if (loud) {
    // Talking over the agent stops it, as on a real call.
    c.playing?.stop();
    if (!c.speech) {
      c.speech = { since: now };
      c.turn = [...c.before];
    }
    c.speech.last = now;
    c.quietSince = now;
  }
  c.before = [...c.before, piece].slice(-10);
  if (c.speech) {
    c.turn.push(piece);
    if (now - c.speech.last > TURN_ENDS_MS || c.turn.length > 900) {
      const long = c.speech.last - c.speech.since > 200;
      c.speech = null;
      if (long && !c.busy) void answer(c, c.turn);
    }
  } else if (!c.busy && c.nags < 3 && now - c.quietSince > PATIENCE_MS) {
    c.nags++;
    void playFile(c, '/sites/agent-nag.mp3', NAG);
  }
}

async function answer(c, pieces) {
  c.busy = true;
  c.nags = 0;
  state.textContent = 'One second';
  try {
    const response = await fetch('/api/line', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ wav: toWav(pieces), messages: c.messages.slice(c.messages[0]?.role === 'assistant' ? 1 : 0) }),
    });
    const reply = await response.json();
    if (c !== call) return;
    if (!response.ok) return hangUp(reply.error.message);
    if (!reply.heard) return ready(c);
    c.messages.push({ role: 'user', content: reply.heard });
    await play(c, Uint8Array.from(atob(reply.audio), (x) => x.charCodeAt(0)).buffer, reply.text);
  } catch {
    if (c === call) hangUp('The line dropped');
  }
}

async function playFile(c, url, text) {
  c.busy = true;
  await play(c, await (await fetch(url)).arrayBuffer(), text);
}

async function play(c, sound, text) {
  const source = c.context.createBufferSource();
  source.buffer = await c.context.decodeAudioData(sound);
  if (c !== call) return;
  source.connect(c.context.destination);
  c.messages.push({ role: 'assistant', content: text });
  c.playing = source;
  state.textContent = 'Speaking';
  source.start();
  await new Promise((done) => (source.onended = done));
  c.playing = null;
  if (c === call) ready(c);
}

function ready(c) {
  c.busy = false;
  c.quietSince = Date.now();
  state.textContent = 'Listening';
}

function toWav(pieces) {
  const n = pieces.length * 512;
  const view = new DataView(new ArrayBuffer(44 + n * 2));
  const word = (at, text) => [...text].forEach((ch, i) => view.setUint8(at + i, ch.charCodeAt(0)));
  word(0, 'RIFF'); view.setUint32(4, 36 + n * 2, true); word(8, 'WAVEfmt '); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); word(36, 'data'); view.setUint32(40, n * 2, true);
  pieces.forEach((piece, i) => piece.forEach((x, j) => view.setInt16(44 + (i * 512 + j) * 2, Math.max(-1, Math.min(1, x)) * 32767, true)));
  const bytes = new Uint8Array(view.buffer);
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}
