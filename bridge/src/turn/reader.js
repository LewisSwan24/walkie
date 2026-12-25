// A long text read out piece by piece, with the place kept: whatever ends it (a key, something they say), "继续读" goes on with the piece it
// was in, and "跳过这段" or "上一段" move from there. After a stretch it stops and says there is more, since few listen for longer at once.
import { pick } from '../i18n.js';
import { MAX_READ, readout } from './readout.js';

// say(text): speaks it; resolves true when it was said to its end, false when it was cut short. onPiece(text, at, of): the piece that is said now, for the
// screen. onEnd(): it has stopped, for whatever reason.
export function createReader({ say, onPiece = () => {}, onEnd = () => {} }) {
  let pieces = [];
  let at = 0;
  let run = 0; // the reading that is on; an older one that wakes up ends

  async function go() {
    const mine = ++run;
    const text = pieces;
    let read = 0;
    while (at < text.length) {
      if (read && read + text[at].length > MAX_READ) return onEnd(), void (await say(pick('后面还有，说“继续读”就往下读。', 'There is more. Say “keep reading” to go on.')));
      read += text[at].length;
      const heard = await say(text[at], () => mine === run && onPiece(text[at], at, text.length));
      if (mine !== run) return;
      if (!heard) return onEnd();
      at += 1;
    }
    onEnd();
  }
  return {
    read(text) {
      pieces = readout(text, { max: Infinity });
      at = 0;
      void go();
    },
    // by: 0 goes on, 1 leaves this piece out, -1 goes one back. False when nothing was being read, or nothing is left.
    move(by) {
      const to = Math.max(0, at + by);
      if (to >= pieces.length) return false;
      at = to;
      void go();
      return true;
    },
  };
}
