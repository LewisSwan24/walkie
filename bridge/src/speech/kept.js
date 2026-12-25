// The sound of short lines that walkie says again and again ("好，安静到 3:00", "Stopped."), kept in memory: the second time it comes at once,
// costs nothing, and comes even when the network is down. Gone when walkie closes.
const MAX_CHARS = 60;
const MAX_BYTES = 6 * 48_000; // six seconds of 24 kHz PCM16
const MOST = 40;

export function createKept({ most = MOST, maxChars = MAX_CHARS, maxBytes = MAX_BYTES } = {}) {
  const lines = new Map(); // key -> [Buffer], the one used last at the end

  async function* play(chunks) {
    for (const c of chunks) yield Buffer.from(c); // a copy: what comes after works on it in place
  }
  // The audio as it passes by. It is kept only when it came to its end.
  async function* listen(key, audio) {
    const chunks = [];
    let bytes = 0;
    for await (const c of audio) {
      bytes += c.length;
      if (bytes <= maxBytes) chunks.push(Buffer.from(c));
      yield c;
    }
    if (!bytes || bytes > maxBytes) return;
    lines.delete(key);
    lines.set(key, chunks);
    if (lines.size > most) lines.delete(lines.keys().next().value);
  }
  return {
    get(key) {
      const chunks = lines.get(key);
      if (!chunks) return null;
      lines.delete(key);
      lines.set(key, chunks);
      return play(chunks);
    },
    // The same audio, listened to when the text is short.
    pass: (key, text, audio) => (Array.from(text).length <= maxChars ? listen(key, audio) : audio),
    size: () => lines.size,
  };
}
