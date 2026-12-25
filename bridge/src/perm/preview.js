// What the APPROVAL screen shows of a tool call (spec 6.2, 6.4): a few lines of plain text the wrist can read, from the
// input of a tool the model chose. Nothing it prints may make the call look like something it is not.

import path from 'node:path';
import { pick } from '../i18n.js';
import { explain } from './explain.js';

export const MAX_PREVIEW = 300;

const MAX_PLAN = 900; // a plan is there to be read: the link cuts it at 900 bytes
const MIN_MAX = 10;
const PATH_MAX = 120;
const BODY_MAX = 140;
const SIDE_MAX = 100;

// Control characters and the invisible format characters (zero-width, direction overrides: a command can be made to read
// backwards or to hide a word with them) become a visible dot; tabs become a space; line breaks stay.
function plain(value) {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === '\n' ? c : '·'));
}

// Too long: the head and the tail with a gap between, never the head alone, because what makes a long command dangerous is
// often at its end. The result is `max` characters, counted as characters rather than UTF-16 units.
function cut(text, max) {
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const tail = Math.floor(max / 3);
  return `${chars.slice(0, max - tail - 3).join('')} … ${chars.slice(chars.length - tail).join('')}`;
}

const str = (v) => (typeof v === 'string' ? plain(v) : '');
const count = (v) => (typeof v === 'string' ? Array.from(v).length : 0);

// A file inside the project as "./src/login.js", which leaves room for what changes in it; any other with its whole path, so that a file
// outside stands out.
function place(file, folder) {
  if (typeof file !== 'string' || !folder || !path.isAbsolute(file)) return str(file);
  const rel = path.relative(folder, file);
  return !rel || rel.startsWith('..') || path.isAbsolute(rel) ? str(file) : str(`./${rel.replaceAll('\\', '/')}`);
}

const MAX_FULL = 60_000;

// The whole of a call, for the page: what the S3's few lines leave out. An edit is shown as what goes and what comes.
export function fullOf(tool, input) {
  const i = input !== null && typeof input === 'object' ? input : {};
  const signed = (sign, text) => str(text).split('\n').map((line) => `${sign}${line}`).join('\n');
  let text;
  if (tool === 'Bash' || tool === 'PowerShell') text = [str(i.command), str(i.description)].filter(Boolean).join('\n\n');
  else if (tool === 'Write') text = `${str(i.file_path)}\n\n${signed('+', i.content)}`;
  else if (tool === 'Edit') text = `${str(i.file_path)}\n\n${signed('-', i.old_string)}\n${signed('+', i.new_string)}`;
  else if (tool === 'MultiEdit' && Array.isArray(i.edits)) text = `${str(i.file_path)}\n\n${i.edits.map((e) => `${signed('-', e?.old_string)}\n${signed('+', e?.new_string)}`).join('\n\n')}`;
  else if (tool === 'ExitPlanMode') text = str(i.plan);
  else text = plain(JSON.stringify(i, null, 2));
  return text.length > MAX_FULL ? `${text.slice(0, MAX_FULL)}\n…` : text;
}

// Every line of an edit says which side it is on.
const each = (sign, text) => text.split('\n').map((l) => `${sign}${l}`).join('\n');

// What differs between two texts: the lines they begin and end with alike are left out, and so is what one changed line has in common with
// the other, but for a few characters around it. A model gives much of the file around a small change, and on the wrist that would push the
// change itself off the screen.
const AROUND = 14;
function apart(before, after) {
  const [a, b] = [before.split('\n'), after.split('\n')];
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  let end = 0;
  while (end < a.length - from && end < b.length - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [gone, come] = [a.slice(from, a.length - end), b.slice(from, b.length - end)];
  const counts = `+${come.length} -${gone.length}`;
  if (gone.length === 1 && come.length === 1) {
    const [x, y] = [Array.from(gone[0]), Array.from(come[0])];
    let head = 0;
    while (head < x.length && head < y.length && x[head] === y[head]) head++;
    let tail = 0;
    while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) tail++;
    const near = (chars) => {
      const start = head > AROUND + 4 ? head - AROUND : 0;
      const stop = tail > AROUND + 4 ? chars.length - tail + AROUND : chars.length;
      return `${start ? '…' : ''}${chars.slice(start, stop).join('')}${stop < chars.length ? '…' : ''}`;
    };
    return { gone: near(x), come: near(y), counts };
  }
  return { gone: gone.join('\n'), come: come.join('\n'), counts };
}
// The same as signed lines, each side within `most` characters. A side with nothing in it is left out.
function changeOf(before, after, most) {
  const { gone, come, counts } = apart(before, after);
  const side = (sign, text, n) => (n.endsWith('0') && !text ? '' : each(sign, cut(text, most)));
  const [plus, minus] = counts.split(' ');
  return { counts, lines: [side('- ', gone, minus), side('+ ', come, plus)].filter(Boolean) };
}

// The preview of `input` for `tool`, at most `max` characters. `input` is whatever the model sent.
// `folder`: the project's, for the paths in it. `current(file)`: what a file holds now, null when there is
// none and undefined when that is not known; a Write that replaces something says so.
export function previewOf(tool, input, max = MAX_PREVIEW, { folder = null, current = () => undefined, about = '' } = {}) {
  const limit = Math.max(MIN_MAX, Number.isFinite(max) ? Math.floor(max) : MAX_PREVIEW);
  const i = input !== null && typeof input === 'object' ? input : {};
  let main = ''; // what the call is about: without it the input itself is shown
  let text = '';
  switch (tool) {
    case 'Bash':
    case 'PowerShell': {
      main = text = str(i.command);
      const words = explain(tool, i);
      for (const more of [about, words]) if (more && Array.from(text).length + Array.from(more).length < limit) text = `${text}\n${more}`;
      break;
    }
    case 'Write':
      main = cut(place(i.file_path, folder), PATH_MAX);
      {
        const now = typeof i.file_path === 'string' ? current(i.file_path) : undefined;
        const size = pick(`${count(i.content)} 字`, `${count(i.content)} characters`);
        if (typeof now !== 'string') text = [main, now === null ? pick(`新文件，${size}`, `New file, ${size}`) : size, cut(str(i.content), BODY_MAX)].join('\n');
        else {
          const { counts, lines } = changeOf(str(now), str(i.content), SIDE_MAX);
          text = [main, pick(`改写整个文件 ${counts}`, `Writes the whole file anew ${counts}`), ...lines].join('\n');
        }
      }
      break;
    case 'Edit':
      main = cut(place(i.file_path, folder), PATH_MAX);
      {
        const { counts, lines } = changeOf(str(i.old_string), str(i.new_string), SIDE_MAX);
        text = [`${main} ${counts}${i.replace_all === true ? pick(' 每一处', ' everywhere') : ''}`, ...lines].join('\n');
      }
      break;
    case 'MultiEdit':
      main = cut(place(i.file_path, folder), PATH_MAX);
      text = [main, pick(`${Array.isArray(i.edits) ? i.edits.length : 0} 处修改`, `${Array.isArray(i.edits) ? i.edits.length : 0} edits`), ...(Array.isArray(i.edits) ? i.edits.slice(0, 4).flatMap((e) => changeOf(str(e?.old_string), str(e?.new_string), 60).lines) : [])].join('\n');
      break;
    case 'NotebookEdit':
      main = text = cut(place(i.notebook_path, folder), PATH_MAX);
      break;
    case 'WebFetch':
      main = text = str(i.url);
      break;
    case 'WebSearch':
      main = text = str(i.query);
      break;
    case 'ExitPlanMode':
      main = text = str(i.plan);
      break;
    case 'Task':
    case 'Agent':
      main = text = str(i.description);
      break;
    default:
  }
  if (!main.replace(/[\s·]/g, '')) text = plain(JSON.stringify(i));
  return cut(text, tool === 'ExitPlanMode' ? Math.max(limit, MAX_PLAN) : limit);
}
