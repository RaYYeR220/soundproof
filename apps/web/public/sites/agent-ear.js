// Hands the microphone to the page in 32 ms pieces.
registerProcessor(
  'ear',
  class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.piece = new Float32Array(512);
      this.n = 0;
    }
    process([input]) {
      for (const sample of input[0] ?? []) {
        this.piece[this.n++] = sample;
        if (this.n === 512) {
          this.port.postMessage(this.piece.slice());
          this.n = 0;
        }
      }
      return true;
    }
  },
);
