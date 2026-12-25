// A copy of a project to try something in: "开个副本试一下：把登录改成弹窗". The copy is a git worktree at the last commit, in walkie's own data
// folder and on no branch, and it stands beside the other projects with a conversation of its own. What came of it is put into the project's
// folder as changes that are not committed, all of them or none, or the copy is thrown away. Both only after a second press. Only folders
// made here are ever removed.
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { loadList, saveList } from '../config/list-file.js';
import { dataFile } from '../config/home.js';
import { pick, plural, strings } from '../i18n.js';
import { git } from './changes.js';

const MAX = 6;
const SLOW = 60_000;
const MAX_PATCH = 16 * 1024 * 1024;
const T = strings({
  row: ['副本', 'Copies'],
  notRepo: ['这个项目不是 git 仓库，或者还没有提交过，开不了副本。', 'This project is no git repository, or has no commit yet, so there is no copy to make.'],
  tooMany: ['副本太多了，先丢掉几个。', 'There are too many copies. Throw some away first.'],
  ofCopy: ['这个已经是副本了，先切回原来的项目。', 'This is a copy already. Go back to the project first.'],
  started: [(name, dirty) => `在 ${name} 里开始了。${dirty ? '还没提交的改动不在副本里。' : ''}`, (name, dirty) => `Started in ${name}.${dirty ? ' Changes that are not committed are not in it.' : ''}`],
  notSent: [(name) => `${name} 开好了，但 Claude 现在接不了。`, (name) => `${name} is there, but Claude cannot take the task now.`],
  open: ['切过去', 'Go to it'],
  merge: ['放进原来的文件夹', 'Put into the project'],
  drop: ['丢掉副本', 'Throw it away'],
  no: ['先不要', 'Not now'],
  mergeText: [(m) => `${m.files} 个文件（+${m.added} −${m.removed}）会放进 ${m.of} 的文件夹，不会提交。`, (m) => `${plural(m.files, 'file')} (+${m.added} −${m.removed}) will go into the folder of ${m.of}, not committed.`],
  dropText: [(m) => (m.files ? `副本里有 ${m.files} 个文件的改动会一起删掉，找不回来。` : '副本里没有新的改动。'), (m) => (m.files ? `The changes to ${plural(m.files, 'file')} in it are deleted for good.` : 'There is nothing new in it.')],
  merged: [(of) => `放进 ${of} 了，还没有提交。副本还在，不要了可以丢掉。`, (of) => `They are in ${of} now, not committed. The copy is still there until you throw it away.`],
  dropped: [(name) => `${name} 丢掉了。`, (name) => `${name} is gone.`],
  nothing: ['副本里没有新的改动。', 'There is nothing new in the copy.'],
  busy: ['Claude 还在忙，等它停下来再说。', 'Claude is at work there. Wait until it has stopped.'],
  clash: ['原来的文件夹里同样的地方也改过，放不进去，什么都没动。', 'The project has changed in the same places, so nothing was touched.'],
  gone: ['没有这个副本了。', 'There is no such copy.'],
});

const ASKS = [
  /^(?:请|帮我|麻烦)?\s*(?:开|建|做|弄)一?个副本\s*(?:来)?\s*(?:试(?:一下|一试|试看|试|着做|着)?|做|改)?\s*[,，:：]?\s*(.{2,})$/su,
  /^(?:请|帮我|麻烦)?\s*(?:先)?(?:在|用)(?:一?个)?(?:新的?)?副本(?:里面|里|中|上)?\s*(?:先)?(?:试(?:一下|一试|试看|试|着做|着)?)\s*[,，:：]?\s*(.{2,})$/su,
  /^(?:please )?(?:try|do) (?:this |it )?in a (?:separate |new )?copy(?: of (?:the|this) project)?\s*[:,]?\s+(.{3,})$/is,
];
// What is to be tried in a copy, or null.
export function readTryCopy(text) {
  for (const p of ASKS) {
    const m = p.exec(String(text ?? '').trim());
    if (m) return m[1].trim();
  }
  return null;
}

const clean = (list) => {
  if (!Array.isArray(list)) throw new Error('not a list');
  return list.filter((c) => c && ['name', 'of', 'top', 'path', 'base'].every((k) => typeof c[k] === 'string' && c[k]) && path.isAbsolute(c.top)).slice(0, MAX);
};

// projects: the list everything holds, changed in place. leave(name): ends what runs in a project and forgets its conversation.
export function createCopies({ projects, manager, leave, onChange = () => {}, file = dataFile('copies.json'), root = dataFile('copies'), report = () => {}, now = () => new Date() }) {
  const ours = (dir) => root !== null && path.dirname(path.resolve(dir)) === path.resolve(root);
  let list = loadList(file, clean, report).filter((c) => ours(c.top) && existsSync(c.path) && projects.some((p) => p.name === c.of));
  const asProject = (c) => ({ name: c.name, aliases: [`${c.of}副本${c.name.slice(c.of.length + 5)}`], path: c.path });
  const join = (c) => projects.some((p) => p.name === c.name) || projects.push(asProject(c));
  list.forEach(join);

  const changed = () => {
    saveList(file, list);
    onChange();
  };
  const find = (name) => {
    const c = list.find((x) => x.name === name);
    if (!c) throw new Error(T.gone);
    return c;
  };
  const busy = (name) => manager.overview().some((p) => p.name === name && p.busy);
  // Everything in the copy goes into the copy's own index, which nothing else uses, and is read from there.
  const staged = async (c) => {
    await git(c.top, ['add', '-A'], { timeout: SLOW });
    return (...how) => git(c.top, ['diff', '--cached', '--no-ext-diff', '--no-textconv', '--no-renames', ...how, c.base], { timeout: SLOW, maxBuffer: MAX_PATCH });
  };

  async function make(of, task) {
    if (list.some((c) => c.name === of)) throw new Error(T.ofCopy);
    if (list.length >= MAX || !root) throw new Error(T.tooMany);
    const folder = projects.find((p) => p.name === of)?.path;
    let prefix;
    let base;
    try {
      prefix = (await git(folder, ['rev-parse', '--show-prefix'])).trim();
      base = (await git(folder, ['rev-parse', '--verify', 'HEAD^{commit}'])).trim();
    } catch {
      throw new Error(T.notRepo);
    }
    const dirty = (await git(folder, ['status', '--porcelain', '--', '.'])).trim() !== '';
    let name = `${of}-copy`;
    for (let n = 2; projects.some((p) => p.name === name) || existsSync(path.join(root, name)); n++) name = `${of}-copy${n}`;
    const top = path.join(root, name);
    mkdirSync(root, { recursive: true });
    await git(folder, ['worktree', 'add', '--detach', top, base], { timeout: SLOW });
    const c = { name, of, top, path: path.resolve(top, prefix), base, task: String(task).slice(0, 300), at: now().toISOString() };
    list.push(c);
    join(c);
    changed();
    return { ...c, dirty };
  }

  // {files, added, removed}: what is new in it since it was made, or since it was last put into the project.
  async function sum(name) {
    const c = find(name);
    const lines = (await (await staged(c))('--numstat')).split('\n').filter(Boolean);
    const count = (i) => lines.reduce((n, l) => n + (Number(l.split('\t')[i]) || 0), 0);
    return { of: c.of, files: lines.length, added: count(0), removed: count(1) };
  }

  async function merge(name) {
    const c = find(name);
    if (busy(c.name) || busy(c.of)) throw new Error(T.busy);
    const patch = await (await staged(c))('--binary', '--full-index');
    if (!patch) throw new Error(T.nothing);
    const top = (await git(projects.find((p) => p.name === c.of).path, ['rev-parse', '--show-toplevel'])).trim();
    try {
      await git(top, ['apply', '--whitespace=nowarn', '--check'], { input: patch, timeout: SLOW });
    } catch {
      throw new Error(T.clash);
    }
    await git(top, ['apply', '--whitespace=nowarn'], { input: patch, timeout: SLOW });
    c.base = (await git(c.top, ['write-tree'], { timeout: SLOW })).trim(); // what comes next is counted from here
    changed();
    return T.merged(c.of);
  }

  async function drop(name) {
    const c = find(name);
    if (busy(c.name)) throw new Error(T.busy);
    if (manager.project() === c.name) await manager.handle({ intent: 'switch_project', project: c.of });
    await leave(c.name);
    const at = projects.findIndex((p) => p.name === c.name);
    if (at >= 0) projects.splice(at, 1);
    list = list.filter((x) => x !== c);
    changed();
    const folder = projects.find((p) => p.name === c.of)?.path;
    try {
      await git(folder, ['worktree', 'remove', '--force', c.top], { timeout: SLOW });
    } catch {
      // A program may still hold a file in it for a moment, or git no longer knows it.
      if (ours(c.top)) rmSync(c.top, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
      await git(folder, ['worktree', 'prune']).catch(() => {});
    }
    return T.dropped(c.name);
  }

  return {
    // The copies among the projects, for a list that is read again from its file.
    projects: () => list.map(asProject),
    list: () => list.map(({ name, of, task, at }) => ({ name, of, task, at })),
    make,
    sum,
    merge,
    drop,
    // From the walkie: makes one and gives Claude the task there. Resolves what to say.
    async start(of, task, send) {
      const c = await make(of, task);
      return send(c.name, task) ? T.started(c.name, c.dirty) : T.notSent(c.name);
    },
    // The row in the lists. menu(): createMenu. announce: says and shows a line. go(name): turns to a project.
    row({ menu, announce, go }) {
      const sure = (c, title, text, run) => async () => {
        let m;
        try {
          m = await sum(c.name);
        } catch (err) {
          return announce(err.message);
        }
        if (title === T.merge && !m.files) return announce(T.nothing);
        menu().open(() => ({ title, text: text(m), items: [{ label: T.no, run: () => {} }, { label: title, run: () => void run(c.name).then(announce, (err) => announce(err.message)) }] }), { alone: true });
      };
      const page = (c) => ({ title: c.name, text: c.task, items: [{ label: T.open, run: () => go(c.name) }, { label: T.merge, run: () => void sure(c, T.merge, T.mergeText, merge)() }, { label: T.drop, run: () => void sure(c, T.drop, T.dropText, drop)() }] });
      return () => (list.length ? { label: T.row, detail: String(list.length), open: () => ({ title: T.row, items: list.map((c) => ({ label: c.name, detail: busy(c.name) ? pick('在忙', 'busy') : '', open: () => page(c) })) }) } : null);
    },
  };
}
