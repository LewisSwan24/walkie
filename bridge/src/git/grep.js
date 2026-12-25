// Words in a project's files, found by `git grep` for the page: tracked files and new ones, never those that git ignores, and none that may hold a key.
import { mayHoldKey } from './file-read.js';
import { git } from './changes.js';

const MOST = 200; // lines
const EACH = 10; // of one file
const WIDE = 240; // characters of a line that are shown

// The lines `git grep -n -z` prints: [{file, line, text}], without the files that may hold a key.
export const rowsOf = (out) =>
  out.split('\n').flatMap((row) => {
    const m = /^([^\0]+)\0(\d+)[\0:](.*)$/s.exec(row);
    return m && !mayHoldKey(m[1]) ? [{ file: m[1], line: Number(m[2]), text: m[3] }] : [];
  });

// {hits: [{file, line, text}], more}. The words are taken as they are, in either case unless they hold a capital.
export async function grep(folder, query, options) {
  const q = String(query ?? '').trim().slice(0, 200);
  if (q.length < 2) return { hits: [], more: false };
  let out;
  try {
    out = await git(folder, ['grep', '-n', '-I', '-z', '--untracked', '--fixed-strings', `--max-count=${EACH}`, ...(/[A-Z]/.test(q) ? [] : ['-i']), '-e', q, '--', '.'], { timeout: 10_000, ...options });
  } catch (err) {
    if (err.code === 1) return { hits: [], more: false }; // how git says that there is none
    throw err;
  }
  const all = rowsOf(out).map((r) => {
    const from = Math.max(0, r.text.toLowerCase().indexOf(q.toLowerCase()) - WIDE / 2); // a line of a packed file is long: the part around the words
    return { ...r, text: `${from ? '…' : ''}${r.text.slice(from, from + WIDE).trim()}` };
  });
  return { hits: all.slice(0, MOST), more: all.length > MOST };
}
