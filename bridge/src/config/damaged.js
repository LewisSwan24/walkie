// A file of theirs that cannot be used, such as one with a comma too many after an edit by hand: a copy is put beside it before anything is
// written, since the next save would replace it.
import { copyFileSync } from 'node:fs';
import path from 'node:path';
import { pick } from '../i18n.js';

const found = new Map(); // the names of the files since walkie started, and whether there is a copy
export const damagedFiles = () => [...found.keys()];
export function damagedText(names) {
  const kept = names.every((n) => found.get(n));
  const what = pick(`${names.join('、')} 读不出来，先不用它里面的内容。`, `${names.join(', ')} cannot be read, so what was in it is not used.`);
  return what + (kept ? pick('原来的文件留了一份，名字后面加了 .damaged。', ' A copy is kept, with .damaged after its name.') : '');
}

// A save that failed: the disk is full, or the folder may not be written. What is in memory goes on working, so nobody would notice before
// the next start.
const TELL_MS = 3_600_000;
let failed = null; // {file, code, at}
let toldAt = -Infinity;
let tell = null; // nobody to tell before the watch is there
export const onUnsaved = (fn) => (tell = fn);
export const lastUnsaved = () => failed;
export const unsavedText = ({ file, code }) => pick(`${file} 存不进去${code === 'ENOSPC' ? '，磁盘满了' : ''}。现在还能用，但是 walkie 重启后这些会丢。`, `${file} cannot be saved${code === 'ENOSPC' ? ': the disk is full' : ''}. It works for now, but is lost when walkie starts again.`);
export function unsaved(file, err) {
  failed = { file: path.basename(file), code: err?.code ?? '', at: Date.now() };
  if (!tell || failed.at - toldAt < TELL_MS) return;
  toldAt = failed.at;
  tell(unsavedText(failed));
}

// A line for the console: where the copy is, or '' when none could be made.
export function setAside(file) {
  const name = path.basename(file);
  found.set(name, false);
  try {
    copyFileSync(file, `${file}.damaged`);
    found.set(name, true);
    return `; a copy is kept as ${file}.damaged`;
  } catch {
    return '';
  }
}
