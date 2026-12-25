// "在哪个分支": the branch a project is on and how it stands, and the others as a list. Picking one asks Claude to change to it, which needs a yes like
// any other command, and leaves work that is not committed for Claude to look after.
import { pick, plural, strings } from '../i18n.js';
import { git, readChanges } from './changes.js';

const MAX = 15;
const T = strings({
  title: ['分支', 'Branches'],
  clash: ['有冲突的文件', 'Files in conflict'],
  files: ['没提交的改动', 'Not committed'],
  push: ['推送提交', 'Push the commits'],
  pull: ['拿远端的新提交', 'Take in what is new'],
  against: ['和主分支比', 'Against the main branch'],
  others: ['其他分支', 'Other branches'],
  tidy: ['可以收拾的分支', 'Branches to tidy up'],
  none: ['这个项目没有用 Git。', 'This project does not use Git.'],
});

// [{name, here, at, subject}], the one worked on last first.
export async function readBranches(folder, options) {
  const text = await git(folder, ['for-each-ref', '--sort=-committerdate', `--count=${MAX}`, '--format=%(refname:short)%00%(HEAD)%00%(committerdate:iso-strict)%00%(contents:subject)', 'refs/heads'], options);
  return text.split('\n').filter(Boolean).map((line) => {
    const [name, head, at, subject] = line.split('\0');
    return { name, here: head === '*', at, subject };
  });
}

// c: from readChanges. others: how many branches there are besides.
export function branchText(c, others = 0) {
  if (!c.ok) return T.none;
  const files = c.files.length + c.more;
  const clash = c.files.filter((f) => f.kind === 'conflict').length;
  const facts = [
    clash ? pick(`${clash} 个文件有冲突`, `${plural(clash, 'file')} in conflict`) : '',
    c.ahead ? pick(`${c.ahead} 个提交没推送`, `${plural(c.ahead, 'commit')} not pushed`) : '',
    c.behind ? pick(`比远端少 ${c.behind} 个提交`, `${plural(c.behind, 'commit')} behind`) : '',
    files ? pick(`${files} 个文件没提交`, `${plural(files, 'file')} not committed`) : '',
  ].filter(Boolean);
  const where = c.branch === '(detached)' ? pick('没有在任何分支上', 'On no branch') : pick(`在 ${c.branch} 上`, `On ${c.branch}`);
  return `${where}${facts.length ? `${pick('，', ', ')}${facts.join(pick('，', ', '))}` : ''}${pick('。', '.')}${others ? pick(`另外还有 ${others} 个分支。`, ` There ${others === 1 ? 'is 1 other branch' : `are ${others} others`}.`) : ''}`;
}

// ask(text): sends it to Claude. say(sentence): as if they had said it. when(date): a short time.
export function createBranches({ folderOf, ask, say, when }) {
  // {voice, page?} for `offer` in turn/turn.js.
  return async function look(project) {
    const folder = folderOf(project);
    const c = await readChanges(folder);
    if (!c.ok) return { voice: T.none };
    const list = await readBranches(folder).catch(() => []);
    const others = list.filter((b) => !b.here);
    const voice = branchText(c, others.length);
    const clash = c.files.filter((f) => f.kind === 'conflict').length;
    const files = c.files.length + c.more;
    const row = (label, detail, zh, en) => ({ label, detail: String(detail), run: () => say(pick(zh, en)) });
    const change = (b) => ({
      label: b.name,
      detail: when(new Date(b.at)),
      run: () => ask(pick(`切换到 ${b.name} 分支。有没提交的改动就先告诉我，不要丢掉。`, `Change to the branch ${b.name}. If there is work that is not committed, tell me first and do not lose it.`)),
    });
    const steps = [
      clash ? row(T.clash, clash, '哪些文件冲突了', 'which files are in conflict') : null,
      files ? row(T.files, files, '改了什么', 'what changed') : null,
      c.ahead ? { label: T.push, detail: String(c.ahead), run: () => ask(pick('把还没推送的提交推送上去。', 'Push the commits that are not pushed yet.')) } : null,
      c.behind ? { label: T.pull, detail: String(c.behind), run: () => ask(pick('把远端的新提交拉下来。有没提交的改动就先告诉我，不要丢掉。', 'Pull what is new on the remote. If there is work that is not committed, tell me first and do not drop it.')) } : null,
    ].filter(Boolean);
    // What the sentence has just told, each with what comes next, then the way to the others.
    const items = [
      ...steps,
      ...(['main', 'master'].includes(c.branch) ? [] : [row(T.against, '', '这个分支改了什么', 'what does this branch change')]),
      ...(others.length ? [{ label: T.others, detail: String(others.length), open: () => ({ title: T.title, items: [...others.map(change), row(T.tidy, '', '哪些分支可以删', 'which branches can go')] }) }] : []),
    ];
    return { voice, page: items.length ? () => ({ title: c.branch === '(detached)' ? T.title : c.branch, items }) : null };
  };
}

const O = strings({
  title: ['可以收拾的分支', 'Branches to tidy up'],
  none: ['没有可以删的分支。', 'There is no branch to delete.'],
  noMain: ['我找不到主分支，没法比较。', 'I cannot find the main branch to compare with.'],
  merged: ['已经合并', 'merged'],
  gone: ['远端已经没有了', 'gone from the remote'],
});

// The branch that work ends up in: what the remote calls its own, or main or master here. Null when there is none.
export async function mainBranch(folder, options) {
  const named = (await git(folder, ['symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD'], options).catch(() => '')).trim();
  for (const ref of [named && `refs/remotes/${named}`, 'refs/remotes/origin/main', 'refs/remotes/origin/master', 'refs/heads/main', 'refs/heads/master']) {
    if (ref && (await git(folder, ['rev-parse', '--verify', '--quiet', ref], options).catch(() => ''))) return { ref, name: ref.replace(/^refs\/(?:heads|remotes\/[^/]+)\//, '') };
  }
  return null;
}

// Branches whose commits are all in the main one, and those whose branch on the remote is gone, which is what a squashed pull request leaves behind.
// Never the main branch, nor one that is checked out somewhere. {main, merged: [name], gone: [name]}
export async function oldBranches(folder, options) {
  const main = await mainBranch(folder, options);
  if (!main) return { main: null, merged: [], gone: [] };
  const read = async (...args) =>
    (await git(folder, ['for-each-ref', '--sort=committerdate', ...args, '--format=%(refname:short)%00%(worktreepath)%00%(upstream:track)', 'refs/heads'], options))
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split('\0'))
      .filter(([name, worktree]) => name !== main.name && !worktree)
      .map(([name, , track]) => ({ name, gone: track === '[gone]' }));
  const merged = (await read(`--merged=${main.ref}`)).map((b) => b.name);
  const gone = (await read()).filter((b) => b.gone && !merged.includes(b.name)).map((b) => b.name);
  return { main: main.name, merged, gone };
}

// "哪些分支可以删": {voice, page?} for `offer` in turn/turn.js. Deleting is Claude's, with a yes, and only in the way in which Git refuses to lose work.
export function createOldBranches({ folderOf, ask, tell }) {
  return async function old(project) {
    const folder = folderOf(project);
    if (!(await readChanges(folder)).ok) return { voice: T.none };
    const { main, merged, gone } = await oldBranches(folder).catch(() => ({ main: null, merged: [], gone: [] }));
    if (!main) return { voice: O.noMain };
    if (!merged.length && !gone.length) return { voice: O.none };
    const voice = [
      merged.length ? pick(`${merged.length} 个分支已经全部合并到 ${main}，可以删。`, `${plural(merged.length, 'branch', 'branches')} fully merged into ${main} can go.`) : '',
      gone.length ? pick(`${gone.length} 个在远端已经没有了，删之前要看一下。`, `${gone.length} ${gone.length === 1 ? 'is' : 'are'} gone from the remote: look before you delete.`) : '',
    ].filter(Boolean).join(pick('', ' '));
    return {
      voice,
      page: () => ({
        title: O.title,
        items: [
          ...(merged.length ? [{ label: pick(`让 Claude 删掉合并过的 ${merged.length} 个`, `Have Claude delete the ${merged.length} merged`), run: () => ask(pick(`用 git branch -d 删掉这些已经合并到 ${main} 的本地分支：${merged.join('、')}。Git 不肯删的就留着，告诉我是哪个，不要用 -D，也不要动远端。`, `Delete these local branches, which are merged into ${main}, with git branch -d: ${merged.join(', ')}. Keep any that Git refuses to delete and tell me which. Do not use -D and do not touch the remote.`)) }] : []),
          ...(gone.length ? [{ label: pick('让 Claude 看看远端没有的', 'Have Claude look at the others'), run: () => ask(pick(`这些本地分支在远端已经没有了：${gone.join('、')}。看看每个分支有没有 ${main} 里还没有的改动，告诉我哪些可以放心删。先不要删。`, `These local branches are gone from the remote: ${gone.join(', ')}. See whether each has changes that are not in ${main} and tell me which are safe to delete. Do not delete any yet.`)) }] : []),
          ...merged.slice(0, MAX).map((name) => ({ label: name, detail: O.merged, run: () => tell(`${name}\n${O.merged}`) })),
          ...gone.slice(0, MAX).map((name) => ({ label: name, detail: O.gone, run: () => tell(`${name}\n${O.gone}`) })),
        ],
      }),
    };
  };
}
