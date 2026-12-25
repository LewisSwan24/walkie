// "远程有更新吗": fetches from the remote this branch follows and says what is there that is not here. A fetch changes no file and no branch; bringing it in
// is for Claude, after a yes. It only looks when it is asked.
import { pick, plural, strings } from '../i18n.js';
import { git } from './changes.js';

const FETCH_MS = 40_000;
const SHOWN = 20;
const T = strings({
  title: ['远程的新提交', 'New on the remote'],
  noGit: ['这个项目没有用 Git。', 'This project does not use Git.'],
  noRemote: [(branch) => `${branch || '这个分支'} 没有跟着远程的分支。`, (branch) => `${branch || 'This branch'} follows no branch on a remote.`],
  failed: ['连不上远程，可能是网络，也可能要在电脑上登录一次。', 'The remote did not answer. It may be the network, or it wants you to log in at the PC once.'],
  same: [(ahead) => `远程没有新的提交。${ahead ? `这边有 ${ahead} 个还没推送。` : ''}`, (ahead) => `Nothing new on the remote.${ahead ? ` ${plural(ahead, 'commit')} here not pushed yet.` : ''}`],
  news: [
    (n, last, ahead) => `远程有 ${n} 个新提交，最新的是：${last}。${ahead ? `这边也有 ${ahead} 个没推送，两边要合起来。` : ''}`,
    (n, last, ahead) => `${plural(n, 'new commit')} on the remote, the latest: ${last}.${ahead ? ` ${plural(ahead, 'commit')} here not pushed either, so the two have to be joined.` : ''}`,
  ],
  pull: ['让 Claude 拉下来', 'Have Claude pull them'],
  pullAsk: ['把远程的新提交拉下来。先看有没有没提交的改动，会冲突就先告诉我。', 'Bring in the new commits from the remote. Check for uncommitted changes first, and tell me before you start if there would be conflicts.'],
});

// Nobody sits at the PC to type a password, so git and its helpers must not ask for one.
const silent = () => ({ ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: 'echo', SSH_ASKPASS_REQUIRE: 'never' });

// {branch, ahead, commits: [{hash, who, subject}]}, {branch, alone: true} without a remote branch, {failed: true}, or null without git.
export async function readRemote(folder, options = {}) {
  const ask = (...args) => git(folder, args, options).then((out) => out.trim());
  let branch;
  try {
    branch = await ask('rev-parse', '--abbrev-ref', 'HEAD');
  } catch {
    return null;
  }
  const remote = await ask('config', '--get', `branch.${branch}.remote`).catch(() => '');
  if (!remote || remote === '.' || remote.startsWith('-') || !(await ask('rev-parse', '--abbrev-ref', '@{u}').catch(() => ''))) return { branch, alone: true };
  try {
    await git(folder, ['-c', 'protocol.ext.allow=never', 'fetch', '--quiet', '--no-tags', '--no-recurse-submodules', remote], { timeout: FETCH_MS, env: silent(), ...options });
  } catch {
    return { branch, failed: true };
  }
  const [ahead, log] = await Promise.all([ask('rev-list', '--count', '@{u}..HEAD'), ask('log', '--no-show-signature', '--format=%h%x00%an%x00%cI%x00%s', 'HEAD..@{u}')]);
  return { branch, ahead: Number(ahead) || 0, commits: log.split('\n').filter(Boolean).map((line) => (([hash, who, at, subject]) => ({ hash, who, at, subject }))(line.split('\0'))) };
}

// The same in one line, with what Claude can be told, for the page.
export function remoteLine(r) {
  const { voice, page } = remoteText(r, {});
  return { line: voice, ask: page ? { label: T.pull, text: T.pullAsk } : null, commits: r?.commits?.slice(0, SHOWN) ?? [] };
}

// {voice, page?} for `offer`. ask(text): sends it to Claude; tell(text): a text on the watch; commit(hash): what is in one.
export function remoteText(r, { ask, tell, commit }) {
  if (!r) return { voice: T.noGit };
  if (r.alone) return { voice: T.noRemote(r.branch) };
  if (r.failed) return { voice: T.failed };
  if (!r.commits.length) return { voice: T.same(r.ahead) };
  return {
    voice: T.news(r.commits.length, r.commits[0].subject, r.ahead),
    page: () => ({
      title: T.title,
      items: [
        { label: T.pull, run: () => ask(T.pullAsk) },
        ...r.commits.slice(0, SHOWN).map((c) => ({ label: c.subject, detail: c.who, run: () => commit(c.hash).then(tell, (err) => tell(err.message)) })),
        ...(r.commits.length > SHOWN ? [{ label: pick(`还有 ${r.commits.length - SHOWN} 个`, `${r.commits.length - SHOWN} more`), run: () => {} }] : []),
      ],
    }),
  };
}
