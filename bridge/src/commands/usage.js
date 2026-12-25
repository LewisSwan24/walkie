// The help of one command, cut out of the whole text (bin/walkie.js), so that a mistyped option is not answered with all of it.
import { pick } from '../i18n.js';

const PROGRAM = /^(?:usage:|用法：)?\s*node bridge\/bin\/walkie\.js /;

// The commands that a usage line is about: "status [--live] | export <project>" is about both.
const namesOf = (line) => line.replace(PROGRAM, '').split(' | ').map((part) => /^[a-z]+/.exec(part.trim())?.[0]).filter(Boolean);

// '' when the text says nothing about it.
export function usageOf(text, name) {
  const lines = text.split('\n');
  const how = lines.filter((l) => PROGRAM.test(l) && namesOf(l).includes(name)).map((l) => l.replace(/^(?:usage:|用法：)\s*/, '       '));
  const about = [];
  let on = false;
  for (const l of lines) {
    const head = /^ {2}([a-z]+(?:, [a-z]+)*) {2,}\S/.exec(l);
    if (head) on = head[1].split(', ').includes(name);
    else if (!/^ {10,}\S/.test(l)) on = false;
    if (on) about.push(l);
  }
  return how.length ? [`${pick('用法：', 'usage: ')}${how[0].trimStart()}`, ...how.slice(1), ...about].join('\n') : '';
}

// How many letters have to be changed, added or left out to get from one word to the other.
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

// The command they may have meant, or null.
export function nearest(name, commands) {
  const [best] = commands.map((c) => [c, c.startsWith(name) && name.length > 2 ? 0 : distance(name, c)]).sort((a, b) => a[1] - b[1]);
  return best && best[1] <= Math.max(1, Math.floor(name.length / 3)) ? best[0] : null;
}
