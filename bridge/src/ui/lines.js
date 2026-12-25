// Text cut into lines the S3's screen can hold: 30 cells to a line, where a Chinese character takes two (firmware lib/ui text.h).
export const COLS = 30;

const WIDE = /[ᄀ-ᅟ⺀-〾ぁ-㏿㐀-䶿一-鿿ꀀ-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦\u{1F300}-\u{1FAFF}\u{20000}-\u{3FFFD}]/u;
export const cells = (text) => Array.from(text).reduce((n, c) => n + (WIDE.test(c) ? 2 : 1), 0);

// At most `max` lines of `cols` cells; the last one ends in … when there was more. Breaks at a space where a line has one.
export function wrapCells(text, max, cols = COLS) {
  const out = [];
  let line = '';
  let width = 0;
  const chars = Array.from(String(text).replace(/\s+/g, ' ').trim());
  for (let i = 0; i < chars.length; i++) {
    const w = cells(chars[i]);
    if (width + w > cols) {
      if (out.length === max - 1) {
        while (cells(line) > cols - 1) line = Array.from(line).slice(0, -1).join('');
        return [...out, `${line.trimEnd()}…`];
      }
      const space = WIDE.test(chars[i]) || chars[i] === ' ' ? -1 : line.lastIndexOf(' ');
      out.push(space > 0 ? line.slice(0, space) : line.trimEnd());
      line = space > 0 ? line.slice(space + 1) : '';
      width = cells(line);
      if (!line && chars[i] === ' ') continue;
    }
    line += chars[i];
    width += w;
  }
  return line ? [...out, line] : out;
}
