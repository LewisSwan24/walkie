// "这个分支改了什么": what the branch has that the main one does not, and whether the two would clash. It works from what was last fetched and changes no
// file: Git merges the two in its own store only. Merging, and opening a pull request, are for Claude with a yes.
import { pick, plural, strings } from '../i18n.js';
import { mainBranch } from './branches.js';
import { git } from './changes.js';

const MOST = 50; // commits
const FILES = 300;
const SHOWN = 20; // on the watch
const T = strings({
  title: ['这个分支', 'This branch'],
  noGit: ['这个项目没有用 Git，或者还没有提交。', 'This project does not use Git, or has no commits yet.'],
  noMain: ['我找不到主分支，没法比较。', 'I cannot find the main branch to compare with.'],
  write: ['写合并请求的说明', 'Write the pull request text'],
  solve: ['合进主分支，解决冲突', 'Merge the main branch in, solve the clashes'],
  update: ['合进主分支的新提交', 'Take in the new commits of the main branch'],
});

// The files on which the two would clash, or null when this Git cannot say (before 2.38).
async function clashes(folder, main, prefix, options) {
  try {
    await git(folder, ['merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', main, 'HEAD'], options);
    return [];
  } catch (err) {
    if (err.code !== 1 || !err.stdout) return null;
    // The first is the tree. The names begin at the top of the repository, which may be above the project.
    return [...new Set(String(err.stdout).split('\0').slice(1).filter(Boolean))].map((f) => (prefix && f.startsWith(prefix) ? f.slice(prefix.length) : f));
  }
}

// {ok: false, why: 'no-git' | 'no-main'} or {ok, branch, main, here, remote, count, behind, commits: [{hash, subject}], files: [{file, added, removed, gone}],
// changed, added, removed, clash}. here: they are on the main branch itself. remote: it was compared with the one on the remote. added and removed are null for a file that is not text.
export async function readAgainst(folder, options) {
  let branch;
  try {
    branch = (await git(folder, ['rev-parse', '--abbrev-ref', 'HEAD'], options)).trim();
  } catch {
    return { ok: false, why: 'no-git' };
  }
  const main = await mainBranch(folder, options);
  if (!main) return { ok: false, why: 'no-main' };
  const read = (...args) => git(folder, args, options).catch(() => '');
  const [counts, log, stat, gone, prefix] = await Promise.all([
    read('rev-list', '--left-right', '--count', `${main.ref}...HEAD`),
    read('log', '--no-show-signature', `--max-count=${MOST}`, '--format=%h%x09%s', `${main.ref}..HEAD`),
    read('diff', '--numstat', '-z', '--no-renames', '--no-ext-diff', '--relative', `${main.ref}...HEAD`),
    read('diff', '--name-only', '-z', '--no-renames', '--relative', '--diff-filter=D', `${main.ref}...HEAD`),
    read('rev-parse', '--show-prefix'),
  ]);
  const [behind = 0, count = 0] = counts.trim().split(/\s+/).map(Number);
  const deleted = new Set(gone.split('\0'));
  const files = stat.split('\0').filter(Boolean).map((row) => {
    const [added, removed, ...file] = row.split('\t');
    const name = file.join('\t');
    return { file: name, added: added === '-' ? null : Number(added), removed: removed === '-' ? null : Number(removed), gone: deleted.has(name) };
  });
  const sum = (key) => files.reduce((n, f) => n + (f[key] ?? 0), 0);
  return {
    ok: true,
    branch: branch === 'HEAD' ? '' : branch,
    main: main.name,
    here: branch === main.name,
    remote: main.ref.startsWith('refs/remotes/'),
    count,
    behind,
    commits: log.split('\n').filter(Boolean).map((line) => ({ hash: line.split('\t')[0], subject: line.split('\t').slice(1).join(' ') })),
    files: files.sort((a, b) => (b.added ?? 0) + (b.removed ?? 0) - (a.added ?? 0) - (a.removed ?? 0)).slice(0, FILES),
    changed: files.length,
    added: sum('added'),
    removed: sum('removed'),
    clash: count && behind ? await clashes(folder, main.ref, prefix.trim(), options) : [],
  };
}

export function againstLine(r) {
  if (!r.ok) return r.why === 'no-main' ? T.noMain : T.noGit;
  const name = r.branch || pick('现在这里', 'This place');
  if (r.here && !r.remote) return pick(`现在就在主分支 ${r.main} 上，没有别的可以比。`, `You are on the main branch ${r.main} itself, so there is nothing to compare.`);
  if (!r.count && !r.behind) return r.here ? pick(`现在就在 ${r.main} 上，没有还没推送的提交。`, `You are on ${r.main} itself, and everything is pushed.`) : pick(`${name} 和 ${r.main} 一样。`, `${name} is the same as ${r.main}.`);
  const said = r.count
    ? [pick(`${name} 比 ${r.main} 多 ${r.count} 个提交，改了 ${r.changed} 个文件，加了 ${r.added} 行，减了 ${r.removed} 行。`, `${name} has ${plural(r.count, 'commit')} that ${r.main} does not: ${plural(r.changed, 'file')}, ${plural(r.added, 'line')} added and ${r.removed} removed.`)]
    : [pick(`${name} 上没有 ${r.main} 缺的提交。`, `${name} has nothing that ${r.main} lacks.`)];
  if (r.behind) said.push(pick(`${r.main} 那边又多了 ${r.behind} 个提交。`, `${r.main} has moved on by ${plural(r.behind, 'commit')}.`));
  if (r.clash?.length) said.push(pick(`合起来有 ${r.clash.length} 个文件会冲突。`, `${plural(r.clash.length, 'file')} would clash.`));
  else if (r.clash && r.count && r.behind) said.push(pick('合起来不会有冲突。', 'They would not clash.'));
  return said.join(pick('', ' '));
}

// What Claude can be asked to do about it: [{key, label, text}].
export function againstAsks(r) {
  if (!r.ok) return [];
  const asks = [];
  if (r.clash?.length) {
    const named = r.clash.slice(0, SHOWN).join(pick('、', ', '));
    asks.push({ key: 'solve', label: T.solve, text: pick(`把 ${r.main} 合进现在的分支，解决这些文件的冲突：${named}。两边的意思都要保住，拿不准的先问我。解决完跑一遍测试。不要推送。`, `Merge ${r.main} into this branch and solve the conflicts in: ${named}. Keep what both sides meant, and ask me where you are not sure. Run the tests afterwards. Do not push.`) });
  } else if (r.behind) asks.push({ key: 'update', label: T.update, text: pick(`把 ${r.main} 的新提交合进现在的分支，跑一遍测试，告诉我结果。不要推送。`, `Merge the new commits of ${r.main} into this branch, run the tests and tell me the result. Do not push.`) });
  if (r.count && !r.here) asks.push({ key: 'write', label: T.write, text: pick(`看一下这个分支比 ${r.main} 多出来的提交和改动，写一份合并请求的标题和说明：做了什么、为什么、怎么检查、有什么要注意。只写实际改了的。写在回答里，不要创建合并请求。`, `Look at the commits and changes that this branch has over ${r.main} and write the title and text of a pull request: what it does, why, how to check it, and what to watch out for. Only what was really changed. Put it in your answer and do not open the pull request.`) });
  return asks;
}

// {voice, page?} for `offer` in turn/turn.js. ask(text): sends it to Claude. tell(text): puts a text on the watch.
export function againstText(r, { ask, tell }) {
  const voice = againstLine(r);
  const asks = againstAsks(r);
  if (!r.ok || (!asks.length && !r.files.length)) return { voice };
  const size = (f) => (f.added === null ? '' : `+${f.added} -${f.removed}`);
  return {
    voice,
    page: () => ({
      title: T.title,
      items: [
        ...asks.map((a) => ({ label: a.label, run: () => ask(a.text) })),
        ...r.files.slice(0, SHOWN).map((f) => ({ label: f.file.split('/').at(-1), detail: size(f), run: () => tell(`${f.file}\n${size(f)}${r.clash?.includes(f.file) ? `\n${pick('会冲突', 'would clash')}` : ''}`) })),
      ],
    }),
  };
}
