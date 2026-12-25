// Who last changed some lines of a file, for the page's viewer: `git blame`, put together by commit.
import { git } from './changes.js';

const NOT_YET = /^0+$/;

// from, to: line numbers, or both 0 for the whole file. [{hash, who, at, subject, lines: [[from, to], ...]}], the newest first; hash is '' for what is not committed.
export async function readBlame(folder, file, { from = 0, to = 0, ...options } = {}) {
  const range = from > 0 ? ['-L', `${from},${Math.max(from, to)}`] : [];
  const out = await git(folder, ['blame', '--line-porcelain', ...range, '--', file], options);
  const commits = new Map();
  let now = null;
  for (const row of out.split('\n')) {
    const head = /^([0-9a-f]{40}) \d+ (\d+)/.exec(row);
    if (head && now === null) {
      const hash = NOT_YET.test(head[1]) ? '' : head[1].slice(0, 10);
      now = commits.get(hash) ?? { hash, who: '', at: null, subject: '', lines: [] };
      commits.set(hash, now);
      const n = Number(head[2]);
      if (now.lines.at(-1)?.[1] === n - 1) now.lines.at(-1)[1] = n;
      else now.lines.push([n, n]);
    } else if (row.startsWith('\t')) now = null; // the line itself ends each entry
    else if (now && row.startsWith('author ')) now.who = row.slice(7);
    else if (now && row.startsWith('author-time ')) now.at = new Date(Number(row.slice(12)) * 1000).toISOString();
    else if (now && row.startsWith('summary ')) now.subject = row.slice(8);
  }
  return [...commits.values()].sort((a, b) => (a.hash === '' ? -1 : b.hash === '' ? 1 : Date.parse(b.at) - Date.parse(a.at)));
}
