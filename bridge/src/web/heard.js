// From a sentence as it was heard and as it was meant: the one stretch that differs, as a rule for the list of words (speech/vocabulary.js).
// Latin words are taken whole. A single Chinese character takes a neighbour with it, since a rule for one character would change too much.
const LATIN = /[A-Za-z0-9_]/;
const HAN = /\p{Script=Han}/u;
const LONGEST = 60;

// {heard, meant}, or null when nothing differs, when something was only added, or when it is most of the sentence.
export function misheard(before, after) {
  const a = Array.from(before.trim());
  const b = Array.from(after.trim());
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  if (start === a.length && start === b.length) return null;
  const inside = () => [a[start], a[a.length - 1 - end], b[start], b[b.length - 1 - end]];
  while (start > 0 && LATIN.test(a[start - 1]) && inside().some((c) => c && LATIN.test(c))) start--;
  while (end > 0 && LATIN.test(a[a.length - end]) && inside().some((c) => c && LATIN.test(c))) end--;
  const heard = () => a.slice(start, a.length - end);
  if (!heard().length) return null; // only added to
  if (heard().length < 2 && heard().every((c) => HAN.test(c))) {
    if (start > 0 && HAN.test(a[start - 1])) start--;
    else if (end > 0 && HAN.test(a[a.length - end])) end--;
  }
  if (heard().length < 2 && heard().every((c) => HAN.test(c))) return null;
  const rule = { heard: heard().join('').trim(), meant: b.slice(start, b.length - end).join('').trim() };
  return rule.heard && rule.meant && Array.from(rule.heard).length <= LONGEST && Array.from(rule.meant).length <= LONGEST ? rule : null;
}
