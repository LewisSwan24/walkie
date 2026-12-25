// A whole reply as things to say one after another, for "read it all": markdown gone, code left out, cut at sentence ends into pieces a
// speech model takes. Long replies stop after MAX_READ characters: nobody listens to more on a wrist.
import { stripMarkdown } from '../claude/voice.js';
import { pick } from '../i18n.js';

export const MAX_READ = 1800;
const PIECE = 300;

export function readout(text, { max = MAX_READ } = {}) {
  const withoutCode = String(text ?? '').replace(/^\s*(```|~~~)[\s\S]*?^\s*\1.*$/gm, pick('\n（代码略。）\n', '\n(Code left out.)\n'));
  const plain = withoutCode.split(/\n{2,}|\n(?=\s*(?:[-*+]|\d+[.)]|#{1,6})\s)/).map(stripMarkdown).filter((p) => /[\p{L}\p{N}]/u.test(p));
  const sentences = plain.flatMap((p) => (/[。！？!?；;.：:]$/.test(p) ? p : `${p}${pick('。', '.')}`).match(/[^。！？!?；;.]+(?:[。！？!?；;]+|\.+(?=\s|$)|\.(?=\S)|$)/g) ?? []);
  const pieces = [];
  let piece = '';
  let total = 0;
  for (const s of sentences) {
    if (total + s.length > max) {
      piece += pick('后面还有，在电脑上看吧。', ' There is more. Read the rest at the PC.');
      break;
    }
    total += s.length;
    if (piece && piece.length + s.length > PIECE) {
      pieces.push(piece.trim());
      piece = '';
    }
    piece += s;
  }
  if (piece.trim()) pieces.push(piece.trim());
  return pieces;
}
