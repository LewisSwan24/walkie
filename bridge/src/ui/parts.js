// A text too long for one frame to the S3, cut into parts that each fit, at the end of a paragraph, a line or a sentence where there is one.
const size = (s) => Buffer.byteLength(s);
const ENDS = ['\n\n', '\n', '。', '！', '？', '；', '. ', '! ', '? ', '，', ', ', ' '];

export function partsOf(text, max) {
  const out = [];
  let rest = String(text).trim();
  while (size(rest) > max) {
    let head = '';
    let bytes = 0;
    for (const ch of rest) {
      bytes += size(ch);
      if (bytes > max) break;
      head += ch;
    }
    // Not so early that a part is mostly empty.
    const end = ENDS.map((e) => ({ at: head.lastIndexOf(e), n: e.length })).find(({ at }) => at > head.length / 2);
    const cut = end ? end.at + end.n : head.length;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}
