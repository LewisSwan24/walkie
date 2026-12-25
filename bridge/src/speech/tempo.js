// Speech faster or slower at the same pitch, for every voice alike: short pieces of the sound are laid over one another a little closer or
// further apart, each where its wave fits the one before it best (WSOLA). It works on a stream of PCM16 mono in chunks of any size.
const PIECE_MS = 40;
const SEEK_MS = 10; // how far a piece may move to fit
const OVERLAP_MS = 8;

export class Tempo {
  #speed;
  #piece;
  #seek;
  #overlap;
  #in = new Float32Array(0);
  #tail = null; // the end of the last piece, which the next one is faded over
  #skip = 0; // the fraction of a sample that the last step left over
  #odd = null; // half a sample between two chunks

  constructor(speed, rate = 24000) {
    this.#speed = speed;
    this.#piece = Math.round((PIECE_MS / 1000) * rate);
    this.#seek = Math.round((SEEK_MS / 1000) * rate);
    this.#overlap = Math.round((OVERLAP_MS / 1000) * rate);
  }

  #take(chunk) {
    let buf = chunk;
    if (this.#odd !== null) buf = Buffer.concat([Buffer.from([this.#odd]), chunk]);
    this.#odd = buf.length % 2 ? buf[buf.length - 1] : null;
    const n = buf.length >> 1;
    const all = new Float32Array(this.#in.length + n);
    all.set(this.#in);
    for (let i = 0; i < n; i++) all[this.#in.length + i] = buf.readInt16LE(i * 2);
    this.#in = all;
  }

  // Where in the first `seek` samples from `at` the wave is most like the tail.
  #fit(at) {
    const tail = this.#tail;
    let best = 0;
    let most = -Infinity;
    for (let off = 0; off < this.#seek; off++) {
      let same = 0;
      let power = 1;
      for (let i = 0; i < tail.length; i++) {
        const x = this.#in[at + off + i];
        same += x * tail[i];
        power += x * x;
      }
      const score = same / Math.sqrt(power);
      if (score > most) {
        most = score;
        best = off;
      }
    }
    return best;
  }

  static #bytes(samples) {
    const b = Buffer.alloc(samples.length * 2);
    for (let i = 0; i < samples.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i]))), i * 2);
    return b;
  }

  push(chunk) {
    this.#take(chunk);
    const out = [];
    const step = this.#piece - this.#overlap;
    let at = 0;
    while (this.#in.length - at >= this.#piece + this.#seek + Math.ceil(this.#speed * step)) {
      let from = at;
      if (this.#tail) {
        from += this.#fit(at);
        for (let i = 0; i < this.#overlap; i++) out.push(this.#tail[i] + ((this.#in[from + i] - this.#tail[i]) * i) / this.#overlap);
      } else for (let i = 0; i < this.#overlap; i++) out.push(this.#in[from + i]);
      for (let i = this.#overlap; i < step; i++) out.push(this.#in[from + i]);
      this.#tail = this.#in.slice(from + step, from + this.#piece);
      const far = this.#speed * step + this.#skip;
      at += Math.floor(far);
      this.#skip = far - Math.floor(far);
    }
    this.#in = this.#in.slice(at);
    return Tempo.#bytes(out);
  }

  // What is left, as it is: less than a tenth of a second.
  flush() {
    const out = [];
    const rest = this.#in;
    if (this.#tail && rest.length >= this.#overlap) for (let i = 0; i < this.#overlap; i++) out.push(this.#tail[i] + ((rest[i] - this.#tail[i]) * i) / this.#overlap);
    for (let i = this.#tail ? this.#overlap : 0; i < rest.length; i++) out.push(rest[i]);
    this.#in = new Float32Array(0);
    this.#tail = null;
    return Tempo.#bytes(out);
  }
}

export async function* applyTempo(source, speed, rate = 24000) {
  if (speed === 1) return yield* source;
  const tempo = new Tempo(speed, rate);
  for await (const chunk of source) {
    const out = tempo.push(chunk);
    if (out.length) yield out;
  }
  const tail = tempo.flush();
  if (tail.length) yield tail;
}
