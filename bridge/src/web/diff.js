// The lines of a diff, with what differs inside a line set apart: where as many lines go as come, each pair is compared, and what the two have in
// common at both ends stays plain. Two lines that share little are left alone, since everything would stand out.
const LONGEST = 2000; // of one line
const SIGN = { '+': 'plus', '-': 'minus', '@': 'at' };

// How many characters two strings begin and end with alike, not cutting a word in two.
function common(a, b) {
  const most = Math.min(a.length, b.length);
  let head = 0;
  while (head < most && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < most - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const inWord = (s, i) => i > 0 && i < s.length && /[\w$]/.test(s[i - 1]) && /[\w$]/.test(s[i]);
  while (head > 0 && (inWord(a, head) || inWord(b, head))) head--;
  while (tail > 0 && (inWord(a, a.length - tail) || inWord(b, b.length - tail))) tail--;
  return [head, tail];
}

// [{kind, parts: [{text, strong}]}], a line each, its sign with it.
export function readDiff(text) {
  const lines = String(text).split('\n').map((line) => ({ kind: /^(?:\+\+\+|---) /.test(line) ? '' : (SIGN[line[0]] ?? ''), parts: [{ text: line, strong: false }] }));
  const textOf = (l) => l.parts[0].text;
  for (let i = 0; i < lines.length; ) {
    if (lines[i].kind !== 'minus') {
      i++;
      continue;
    }
    let mid = i;
    while (lines[mid]?.kind === 'minus') mid++;
    let end = mid;
    while (lines[end]?.kind === 'plus') end++;
    if (mid - i === end - mid) {
      for (let n = 0; n < mid - i; n++) {
        const [from, to] = [lines[i + n], lines[mid + n]];
        const [a, b] = [textOf(from).slice(1), textOf(to).slice(1)];
        if (a.length > LONGEST || b.length > LONGEST) continue;
        const [head, tail] = common(a, b);
        const shared = a.slice(0, head).trim().length + a.slice(a.length - tail).trim().length;
        if (shared * 3 < Math.max(a.trim().length, b.trim().length)) continue;
        for (const [line, s] of [[from, a], [to, b]]) {
          const sign = textOf(line)[0];
          line.parts = [{ text: sign + s.slice(0, head), strong: false }, { text: s.slice(head, s.length - tail), strong: true }, { text: s.slice(s.length - tail), strong: false }].filter((p) => p.text);
        }
      }
    }
    i = Math.max(end, i + 1);
  }
  return lines;
}
