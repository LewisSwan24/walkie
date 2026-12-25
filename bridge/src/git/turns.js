// What changed in a project's folder while Claude worked on one answer, and taking that back. Before and after each turn the folder is
// written down as a git tree. The trees live in a temporary folder of walkie's own, with an index of its own: the repository, its index and
// its history are not touched. Taking back applies the difference in reverse, all of it or none, and git refuses when a file has been
// changed again in the same place since. Nothing here happens by itself: they ask, and confirm.
// A checkpoint is the same kind of tree, made when they say so, to go back to after any number of turns. All of it lasts as long as this run of walkie.
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pick } from '../i18n.js';
import { git } from './changes.js';

const KEEP = 5; // turns for each project
const MARKS = 4; // checkpoints for each project
const MAX_PATCH = 4 * 1024 * 1024;
const SLOW = 30_000;
const READS = new Set(['Read', 'Grep', 'Glob', 'LS', 'WebFetch', 'WebSearch', 'TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'ToolSearch', 'AskUserQuestion', 'ExitPlanMode']);

export function createTurnChanges({ manager, folderOf, now = () => Date.now(), log = () => {} }) {
  const states = new Map(); // project -> {tail, startedAt, before, ready, late, turns, place}
  const listeners = new Set();
  let root = null;
  let nextId = 1;
  let closed = false;

  const of = (project) => {
    if (!states.has(project)) states.set(project, { tail: Promise.resolve(), startedAt: null, before: null, ready: false, late: false, turns: [], marks: [], place: null });
    return states.get(project);
  };

  // Where walkie's own index and objects for this project are.
  async function place(project, s) {
    if (s.place) return s.place;
    const folder = folderOf(project);
    const [top, index, objects] = (await git(folder, ['rev-parse', '--show-toplevel', '--git-path', 'index', '--git-path', 'objects'])).trim().split(/\r?\n/);
    root ??= mkdtempSync(path.join(tmpdir(), 'walkie-turns-'));
    const own = path.join(root, String(states.size) + '-' + project.replace(/[^\w-]/g, '_'));
    mkdirSync(path.join(own, 'objects'), { recursive: true });
    try {
      copyFileSync(path.resolve(folder, index), path.join(own, 'index')); // it knows which files are unchanged, so only the others are read
    } catch {
      // a repository without an index yet
    }
    s.place = { folder, top, env: { ...process.env, GIT_INDEX_FILE: path.join(own, 'index'), GIT_OBJECT_DIRECTORY: path.join(own, 'objects'), GIT_ALTERNATE_OBJECT_DIRECTORIES: path.resolve(folder, objects) } };
    return s.place;
  }

  async function snapshot(project, s) {
    if (closed) return null;
    const { folder, env } = await place(project, s);
    await git(folder, ['add', '-A', '--', '.'], { env, timeout: SLOW });
    return (await git(folder, ['write-tree'], { env, timeout: SLOW })).trim();
  }

  // One thing at a time for each project: they share an index.
  function next(s, fn) {
    const p = s.tail.then(fn);
    s.tail = p.catch(() => {});
    return p;
  }

  manager.on('working', (w) => {
    const s = of(w.project);
    if (s.startedAt === null) {
      s.startedAt = w.startedAt;
      s.ready = s.late = false;
      s.before = next(s, () => snapshot(w.project, s)).then(
        (tree) => {
          s.ready = true;
          return tree;
        },
        () => null, // not a repository, or too large to write down in time
      );
    }
    if (w.tool && !s.ready && !READS.has(w.tool)) s.late = true; // it may have changed something before the folder was written down
  });

  manager.on('idle', ({ project }) => {
    const s = of(project);
    if (s.startedAt === null) return;
    const { before, late, startedAt } = s;
    s.startedAt = null;
    void next(s, async () => {
      const from = await before;
      if (!from || late || closed) return;
      const to = await snapshot(project, s);
      if (!to || to === from) return;
      const { folder, env } = s.place;
      const diff = (...how) => git(folder, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', ...how, from, to, '--', '.'], { env, timeout: SLOW, maxBuffer: 4 * MAX_PATCH });
      const files = await between(s, from, to);
      const patch = await diff('--binary', '--full-index');
      s.turns.unshift({ id: nextId++, at: new Date(now()).toISOString(), startedAt: new Date(startedAt).toISOString(), files, patch: patch.length <= MAX_PATCH ? patch : null, undone: false });
      s.turns.length = Math.min(s.turns.length, KEEP);
      for (const fn of listeners) fn(project);
    }).catch((err) => log(`git: what this turn changed could not be read: ${String(err.message).split('\n')[0]}`));
  });

  // How the folder differs between two trees: [{path, added, removed}].
  async function between(s, from, to) {
    const { folder, env } = s.place;
    const out = await git(folder, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--numstat', '-z', from, to, '--', '.'], { env, timeout: SLOW, maxBuffer: 4 * MAX_PATCH });
    return out.split('\0').flatMap((line) => {
      const m = /^(\d+|-)\t(\d+|-)\t(.+)$/s.exec(line);
      return m ? [{ path: m[3], added: m[1] === '-' ? null : Number(m[1]), removed: m[2] === '-' ? null : Number(m[2]) }] : [];
    });
  }
  function keepMark(project, s, tree, name, stays = null) {
    const mark = { id: nextId++, at: new Date(now()).toISOString(), name, tree };
    s.marks = [mark, ...s.marks.filter((m) => m.tree !== tree)];
    while (s.marks.length > MARKS) s.marks.splice(s.marks.findLastIndex((m) => m !== stays), 1); // the oldest, but not the one they are going back to
    for (const fn of listeners) fn(project);
    return { id: mark.id, at: mark.at, name };
  }
  const markOf = (s, id) => {
    const m = s.marks.find((x) => x.id === id);
    if (!m) throw new Error(pick('这个存档已经不在了', 'that checkpoint is gone'));
    return m;
  };

  const view = ({ patch, ...t }) => ({ ...t, canUndo: patch !== null });

  return {
    list: (project) => (states.get(project)?.turns ?? []).map(view),
    // The difference as text, for reading; null when it was too large to keep.
    text: (project, id) => states.get(project)?.turns.find((t) => t.id === id)?.patch ?? null,
    // Takes the changes of a turn back, or puts them in again when they have been taken back.
    undo(project, id) {
      const s = of(project);
      return next(s, async () => {
        const t = s.turns.find((x) => x.id === id);
        if (!t?.patch) throw new Error(pick('这一轮的改动没有留下来，撤不了', 'the changes of that turn were not kept'));
        if (s.startedAt !== null) throw new Error(pick('Claude 还在忙，等它停下来再撤', 'Claude is at work: wait until it has stopped'));
        const args = ['apply', '--whitespace=nowarn', ...(t.undone ? [] : ['--reverse'])];
        try {
          await git(s.place.top, [...args, '--check'], { input: t.patch, timeout: SLOW });
        } catch {
          throw new Error(pick('这些文件后来又改过，撤不了，什么都没动', 'those files have been changed again since, so nothing was touched'));
        }
        await git(s.place.top, args, { input: t.patch, timeout: SLOW });
        t.undone = !t.undone;
        for (const fn of listeners) fn(project);
        return view(t);
      });
    },
    // Checkpoints, the newest first: [{id, at, name}].
    marks: (project) => (states.get(project)?.marks ?? []).map(({ tree, ...m }) => m),
    mark(project, name = '') {
      const s = of(project);
      return next(s, async () => {
        const tree = await snapshot(project, s).catch(() => null);
        if (!tree) throw new Error(pick('存不了：这个项目没有用 Git，或者文件太多了。', 'That cannot be kept: this project does not use Git, or has too many files.'));
        return keepMark(project, s, tree, String(name).slice(0, 60));
      });
    },
    // The files that would change if they went back to it.
    since(project, id) {
      const s = of(project);
      return next(s, async () => between(s, markOf(s, id).tree, await snapshot(project, s)));
    },
    // Puts the files back as they were at a checkpoint. How they are now becomes a checkpoint first, so that this can be taken back too.
    backTo(project, id) {
      const s = of(project);
      return next(s, async () => {
        const mark = markOf(s, id);
        if (s.startedAt !== null) throw new Error(pick('Claude 还在忙，等它停下来再回去', 'Claude is at work: wait until it has stopped'));
        const tree = await snapshot(project, s);
        if (tree === mark.tree) return { files: 0 };
        const { folder, top, env } = s.place;
        const files = await between(s, mark.tree, tree);
        const patch = await git(folder, ['diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--binary', '--full-index', tree, mark.tree, '--', '.'], { env, timeout: SLOW, maxBuffer: 8 * MAX_PATCH });
        if (!s.marks.some((m) => m.tree === tree)) keepMark(project, s, tree, pick('回去之前', 'before going back'), mark);
        await git(top, ['apply', '--whitespace=nowarn'], { input: patch, timeout: SLOW }); // all of it or none
        return { files: files.length };
      });
    },
    onChange: (fn) => listeners.add(fn),
    async close() {
      closed = true;
      await Promise.all([...states.values()].map((s) => s.tail));
      if (root) rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
