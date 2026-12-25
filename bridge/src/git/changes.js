// What has changed in a project's folder since the last commit, for the S3, the page and "what did you change". Read only: git is asked,
// never told, and it runs no program that the repository's own settings name (no external diff, no text conversion, no fsmonitor hook).
import { execFile } from 'node:child_process';
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import path from 'node:path';
import { pick, plural } from '../i18n.js';

const MAX_FILES = 200;
const MAX_DIFF = 60_000;
const QUIET = ['-c', 'core.fsmonitor=false', '-c', 'core.quotepath=false', '-c', 'color.ui=false', '--no-optional-locks'];

export function git(folder, args, { run = execFile, env, input, timeout = 15_000, maxBuffer = 8 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    const child = run('git', [...QUIET, ...args], { cwd: folder, timeout, maxBuffer, windowsHide: true, ...(env ? { env } : {}) }, (err, stdout) => (err ? reject(Object.defineProperty(err, 'stdout', { value: stdout })) : resolve(String(stdout))));
    if (input === undefined) return;
    child.stdin.on('error', () => {}); // git ended before it had read it all: its exit code says why
    child.stdin.end(input);
  });
}

// {ok, branch, ahead, behind, follows, last: {hash, subject, at}, files: [{path, kind, added, removed}], more} or {ok: false} for a folder that is not
// a repository. kind: changed, new, deleted, renamed or conflict; added and removed are null for a file git counts no lines of.
export async function readChanges(folder, options) {
  let status;
  try {
    status = await git(folder, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all', '--', '.'], options);
  } catch {
    return { ok: false };
  }
  const out = { ok: true, branch: '', ahead: 0, behind: 0, follows: false, last: null, files: [], more: 0 };
  const parts = status.split('\0');
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith('# branch.head ')) out.branch = p.slice(14);
    else if (p.startsWith('# branch.ab ')) {
      out.follows = true; // there is a branch on the remote to compare with
      const m = /\+(\d+) -(\d+)/.exec(p);
      if (m) [out.ahead, out.behind] = [Number(m[1]), Number(m[2])];
    } else if (p.startsWith('1 ')) {
      const xy = p.slice(2, 4);
      out.files.push({ path: p.split(' ').slice(8).join(' '), kind: xy.includes('D') ? 'deleted' : xy.includes('A') ? 'new' : 'changed' });
    } else if (p.startsWith('2 ')) {
      out.files.push({ path: p.split(' ').slice(9).join(' '), kind: 'renamed' });
      i++; // the name it had is the next field
    } else if (p.startsWith('u ')) out.files.push({ path: p.split(' ').slice(10).join(' '), kind: 'conflict' });
    else if (p.startsWith('? ')) out.files.push({ path: p.slice(2), kind: 'new', untracked: true });
  }
  const counts = new Map();
  try {
    const stat = await git(folder, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--numstat', '-z', 'HEAD', '--', '.'], options);
    for (const line of stat.split('\0')) {
      const m = /^(\d+|-)\t(\d+|-)\t(.+)$/s.exec(line);
      if (m) counts.set(m[3], [m[1], m[2]].map((n) => (n === '-' ? null : Number(n))));
    }
    const [hash, at, subject] = (await git(folder, ['log', '-1', '--format=%h%x00%cI%x00%s'], options)).trim().split('\0');
    if (hash) out.last = { hash, at, subject };
  } catch {
    // nothing has been committed yet
  }
  out.more = Math.max(0, out.files.length - MAX_FILES);
  out.files = out.files.slice(0, MAX_FILES).map((f) => {
    const [added, removed] = counts.get(f.path) ?? [null, null];
    return { path: f.path, kind: f.kind, untracked: f.untracked === true, added, removed };
  });
  return out;
}

// The changes of one of its files as text, or what a new file begins with. `file` has to be one that readChanges gives.
export async function readDiff(folder, file, options) {
  const { ok, files } = await readChanges(folder, options);
  const f = ok ? files.find((x) => x.path === file) : null;
  if (!f) throw new Error(pick('这个文件没有改动', 'that file has not changed'));
  let text;
  if (f.untracked) {
    const root = (await git(folder, ['rev-parse', '--show-toplevel'], options)).trim();
    const full = path.join(root, f.path);
    const size = Math.min(statSync(full).size, MAX_DIFF);
    const b = Buffer.alloc(size);
    const fd = openSync(full, 'r');
    try {
      readSync(fd, b, 0, size, 0);
    } finally {
      closeSync(fd);
    }
    text = b.includes(0) ? pick('（不是文字文件）', '(not a text file)') : b.toString('utf8').split('\n').map((line) => `+${line}`).join('\n');
  } else {
    const raw = await git(folder, ['diff', '--no-ext-diff', '--no-textconv', 'HEAD', '--', `:(top)${f.path}`], options);
    const from = raw.search(/^@@/m);
    text = from >= 0 ? raw.slice(from) : raw;
  }
  return { path: f.path, text: text.length > MAX_DIFF ? `${text.slice(0, MAX_DIFF)}\n…` : text, cut: text.length > MAX_DIFF };
}

export const countText = (f) => (f.added === null ? '' : `+${f.added} -${f.removed}`);

// One or two sentences to say, and a list to read.
export function changesText(c) {
  if (!c.ok) return { voice: pick('这个项目没有用 Git。', 'This project does not use Git.') };
  if (!c.files.length) return { voice: pick(`改动都提交了，在 ${c.branch} 分支。`, `Nothing has changed since the last commit, on ${c.branch}.`) };
  const n = c.files.length + c.more;
  const added = c.files.reduce((sum, f) => sum + (f.added ?? 0), 0);
  const removed = c.files.reduce((sum, f) => sum + (f.removed ?? 0), 0);
  const names = c.files.slice(0, 3).map((f) => path.posix.basename(f.path)).join(pick('、', ', '));
  const rest = n > 3 ? pick('等', ' and more') : '';
  return {
    voice: pick(`改了 ${n} 个文件，加了 ${added} 行，删了 ${removed} 行：${names}${rest}。`, `${plural(n, 'file')} changed, ${plural(added, 'line')} added and ${removed} removed: ${names}${rest}.`),
    screen: [c.branch, ...c.files.slice(0, 20).map((f) => `${f.path} ${countText(f)}`.trim())].join('\n'),
  };
}
