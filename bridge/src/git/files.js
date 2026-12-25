// The files of a project by name, for "@" in the page's box: what git knows and does not ignore, or a short walk where there is no git.
// Finding reads names only.
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { git } from './changes.js';
import { pictureBefore, readOne } from './file-read.js';
import { readBlame } from './blame.js';
import { grep } from './grep.js';
import { findSymbols } from './symbols.js';
import { readCommit, readLog } from './log.js';

const FRESH_MS = 15_000;
const MOST = 20_000;
const DEEP = 6;
const SKIP = new Set(['node_modules', 'dist', 'build', 'out', 'target', 'vendor', '__pycache__', 'venv']);

async function walk(folder, most = 3000) {
  const out = [];
  async function into(dir, depth) {
    const list = await readdir(path.join(folder, dir), { withFileTypes: true }).catch(() => []);
    for (const e of list) {
      if (out.length >= most) return;
      if (e.name.startsWith('.') || e.isSymbolicLink()) continue;
      const at = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (depth < DEEP && !SKIP.has(e.name)) await into(at, depth + 1);
      } else if (e.isFile()) out.push(at);
    }
  }
  await into('', 0);
  return out;
}

// How well a path fits, the lowest first; -1 when it does not. All of `q` in the name beats the path, and the path beats letters in order (of the name, or of the path when it says a folder).
export function fit(file, q) {
  const p = file.toLowerCase();
  const name = p.slice(p.lastIndexOf('/') + 1);
  if (!q) return p.split('/').length * 100 + p.length;
  if (name === q) return 0;
  if (name.startsWith(q)) return 1000 + p.length;
  if (name.includes(q)) return 2000 + p.length;
  if (p.includes(q)) return 3000 + p.length;
  const within = q.includes('/') ? p : name;
  let at = -1;
  for (const c of q) {
    at = within.indexOf(c, at + 1);
    if (at < 0) return -1;
  }
  return 4000 + p.length;
}

export function createFiles({ folderOf, now = () => Date.now(), list = null }) {
  const kept = new Map(); // project -> {at, files: a promise}
  const read = list ?? (async (folder) => {
    try {
      const out = await git(folder, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--deduplicate']);
      const files = out.split('\0').filter(Boolean).slice(0, MOST);
      return files.length ? files : walk(folder); // a folder that a bigger repository ignores
    } catch {
      return walk(folder);
    }
  });
  const listOf = (project, folder) => {
    let k = kept.get(project);
    if (!k || now() - k.at > FRESH_MS) kept.set(project, (k = { at: now(), files: read(folder).catch(() => []) }));
    return k.files;
  };
  return {
    // One of them, to look at: `place` is what an answer calls it, such as src/a.js:12.
    async read(project, place) {
      const folder = folderOf(project);
      if (!folder) throw new Error(`no project ${project}`);
      return readOne({ folder, list: await listOf(project, folder), place });
    },
    grep: (project, query) => grep(folderOf(project), query),
    symbols: (project, query) => findSymbols(folderOf(project), query),
    // The commits that changed one file, and what one of them did to it. The file has to be one of the project's.
    async history(project, file, hash = null) {
      const folder = folderOf(project);
      if (!(await listOf(project, folder)).includes(file)) throw new Error(`${file}?`);
      return hash ? { text: (await readCommit(folder, hash, { file })).text } : { commits: (await readLog(folder, { file })).commits };
    },
    // A picture, as it is or as it was at the last commit.
    async picture(project, file, before) {
      const folder = folderOf(project);
      return before ? pictureBefore(folder, file) : (await readOne({ folder, list: [...(await listOf(project, folder)), ...(await read(folder))], place: file })).image;
    },
    // Who last changed the lines from `from` to `to`, or all of them.
    async blame(project, file, from = 0, to = 0) {
      const folder = folderOf(project);
      if (!(await listOf(project, folder)).includes(file)) throw new Error(`${file}?`);
      return { commits: await readBlame(folder, file, { from, to }) };
    },
    async find(project, query, limit = 12) {
      const folder = folderOf(project);
      if (!folder) return [];
      const q = String(query ?? '').toLowerCase().replaceAll('\\', '/').slice(0, 200);
      return (await listOf(project, folder)).map((file) => ({ file, n: fit(file, q) })).filter((f) => f.n >= 0).sort((a, b) => a.n - b.n || (a.file < b.file ? -1 : 1)).slice(0, limit).map((f) => f.file);
    },
  };
}
