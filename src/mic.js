// Hands the microphone's sound to voice.js in pieces of a tenth of a second.
registerProcessor('mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.piece = new Float32Array(1600); this.at = 0; }
  process([input]) {
    for (const x of input[0] || []) {
      this.piece[this.at++] = x;
      if (this.at === this.piece.length) { this.port.postMessage(this.piece); this.piece = new Float32Array(1600); this.at = 0; }
    }
    return true;
  }
});
