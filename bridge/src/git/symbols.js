// Where a function, a class or a constant is made, for `@name` in the page's Ctrl+K: `git grep` for the words that make one, then the name read out of
// the line. Like grep.js it never looks into a file that may hold a key.
import { git } from './changes.js';
import { rowsOf } from './grep.js';

const MOST = 20;
const MAKES = 'function|class|interface|type|enum|def|func|fn|fun|struct|trait|protocol|object|record|module|const|let|var';
const TESTS = /(?:^|\/)(?:tests?|__tests__|spec|examples?|fixtures)\/|\.(?:test|spec)\.|\.(?:md|markdown|txt)$/;

// [{name, file, line}]: names that hold the query, those that are or begin with it first, tests last.
export async function findSymbols(folder, query, options) {
  const q = String(query ?? '').trim();
  if (!/^[\w$]{2,60}$/.test(q)) return [];
  const safe = q.replaceAll('$', '[$]');
  let out;
  try {
    out = await git(folder, ['grep', '-n', '-I', '-z', '-i', '-E', '--untracked', '--max-count=20', '-e', `(^|[^A-Za-z0-9_$.])(${MAKES})[*[:space:]]+([(][^)]*[)][[:space:]]*)?[A-Za-z0-9_$]*${safe}`, '--', '.'], { timeout: 8000, ...options });
  } catch (err) {
    if (err.code === 1) return [];
    throw err;
  }
  const made = new RegExp(`(?:^|[^\\w$.])(?:${MAKES})[*\\s]+(?:\\([^)]*\\)\\s*)?([\\w$]*${q.replaceAll('$', '\\$')}[\\w$]*)`, 'i');
  const low = q.toLowerCase();
  const rank = (s) => (s.name === q ? 0 : s.name.toLowerCase() === low ? 1 : s.name.toLowerCase().startsWith(low) ? 2 : 3) + (/^\s/.test(s.text) ? 4 : 0) + (TESTS.test(s.file) ? 8 : 0);
  return rowsOf(out)
    .map((r) => ({ ...r, text: r.text.slice(0, 400) })) // a packed file is one long line
    .filter((r) => !/^\s*(?:\/\/|\*|#|--)/.test(r.text))
    .flatMap((r) => {
      const name = made.exec(r.text)?.[1];
      return name ? [{ ...r, name }] : [];
    })
    .map((s) => ({ s, r: rank(s) }))
    .sort((a, b) => a.r - b.r || a.s.name.length - b.s.name.length)
    .slice(0, MOST)
    .map(({ s }) => ({ name: s.name, file: s.file, line: s.line }));
}
