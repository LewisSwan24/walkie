// How the checks of the last pushed commit are doing on GitHub, asked through their own `gh`, which is logged in already. Read only. While
// they run they are looked at now and then, and the end is told once.
import { execFile } from 'node:child_process';
import { pick, plural, strings } from '../i18n.js';
import { git } from './changes.js';

const EVERY_MS = 30_000;
const LONGEST_MS = 2 * 3_600_000;
const T = strings({
  'no-git': ['这个项目不是 Git 仓库，看不了 CI。', 'This project is not a Git repository, so it has no checks.'],
  'no-gh': ['电脑上没有装 gh，看不了 CI。', 'gh is not installed on the PC, so the checks cannot be read.'],
  'no-login': ['gh 还没有登录，到电脑上运行 gh auth login。', 'gh is not logged in: run gh auth login at the PC.'],
  'no-remote': ['这个项目没有连到 GitHub，看不了 CI。', 'This project has no GitHub remote, so it has no checks.'],
  failed: ['没能从 GitHub 读到 CI。', 'The checks could not be read from GitHub.'],
  none: ['最近推送的提交没有 CI。', 'The last pushed commit has no checks.'],
  watching: ['跑完了告诉你。', 'I will say when they are done.'],
});
const MARK = { passed: '✓', failed: '✗', running: '›', skipped: '·' };

const stateOf = (r) => (r.status !== 'completed' ? 'running' : ['success', 'neutral'].includes(r.conclusion) ? 'passed' : r.conclusion === 'skipped' ? 'skipped' : 'failed');

// Why `gh` could not say it: 'no-gh', 'no-remote', 'no-login' or 'failed'.
export const whyNot = (err) => (err.code === 'ENOENT' ? 'no-gh' : /no git remotes|known GitHub host|not a git repository/i.test(err.said ?? '') ? 'no-remote' : /auth login|not logged|authentication/i.test(err.said ?? '') ? 'no-login' : 'failed');

export function gh(folder, args, run) {
  return new Promise((resolve, reject) => {
    run('gh', args, { cwd: folder, timeout: 20_000, windowsHide: true, env: { ...process.env, GH_PROMPT_DISABLED: '1', NO_COLOR: '1' } }, (err, stdout, stderr) => (err ? reject(Object.assign(err, { said: String(stderr ?? '') })) : resolve(String(stdout))));
  });
}

// {ok, sha, state: 'running' | 'failed' | 'passed' | 'none', runs: [{name, state, url}]} or {ok: false, why}.
export async function readCi(folder, { run = execFile } = {}) {
  let sha;
  try {
    // What is not pushed has no checks: the commit the remote has, or HEAD where nothing is followed.
    sha = (await git(folder, ['rev-parse', '--verify', '--quiet', '@{upstream}'], { run }).catch(() => git(folder, ['rev-parse', 'HEAD'], { run }))).trim();
  } catch {
    return { ok: false, why: 'no-git' };
  }
  let list;
  try {
    list = JSON.parse(await gh(folder, ['run', 'list', '--commit', sha, '--limit', '40', '--json', 'workflowName,status,conclusion,url,createdAt'], run));
  } catch (err) {
    return { ok: false, why: whyNot(err) };
  }
  const newest = new Map(); // one that was run again counts as it is now
  for (const r of list.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) newest.set(r.workflowName, r);
  const runs = [...newest.values()].map((r) => ({ name: String(r.workflowName).slice(0, 80), state: stateOf(r), url: /^https:\/\//.test(r.url ?? '') ? r.url : '' }));
  const has = (s) => runs.some((r) => r.state === s);
  return { ok: true, sha: sha.slice(0, 7), state: has('running') ? 'running' : has('failed') ? 'failed' : runs.length ? 'passed' : 'none', runs };
}

export function ciText(project, c, watching = false) {
  if (!c.ok) return { voice: T[c.why], screen: T[c.why] };
  if (c.state === 'none') return { voice: T.none, screen: T.none };
  const of = (s) => c.runs.filter((r) => r.state === s);
  const names = of('failed').map((r) => r.name).slice(0, 3).join(pick('、', ', '));
  const voice = {
    passed: pick(`${project} 的 CI 都过了。`, `All checks of ${project} have passed.`),
    failed: pick(`${project} 的 CI 没过：${names}。`, `Checks of ${project} have failed: ${names}.`),
    running: pick(`${project} 的 CI 还有 ${of('running').length} 项在跑${names ? `，已经有没过的：${names}` : ''}。`, `${plural(of('running').length, 'check')} of ${project} still running${names ? `, and failed so far: ${names}` : ''}.`),
  }[c.state];
  return { voice: watching ? `${voice}${pick('', ' ')}${T.watching}` : voice, screen: [`${project} · ${c.sha}`, ...c.runs.map((r) => `${MARK[r.state]} ${r.name}`)].join('\n'), failed: of('failed').length > 0 };
}

// tell({voice, screen}): what is said when the checks that were running are done.
export function createCi({ folderOf, tell, read = readCi, everyMs = EVERY_MS }) {
  const watched = new Map(); // project -> its timer
  const stop = (project) => {
    clearTimeout(watched.get(project));
    watched.delete(project);
  };
  function watch(project, sha, until = Date.now() + LONGEST_MS) {
    stop(project);
    const timer = setTimeout(async () => {
      const c = await read(folderOf(project)).catch(() => ({ ok: false, why: 'failed' }));
      if (watched.get(project) !== timer) return; // asked about again meanwhile
      if (c.ok && c.sha === sha && c.state !== 'running') {
        stop(project);
        return tell({ ...ciText(project, c), project, state: c.state });
      }
      // Something newer was pushed: that is what they want to know about now.
      if (Date.now() < until) watch(project, c.ok ? c.sha : sha, until);
      else stop(project);
    }, everyMs);
    timer.unref?.();
    watched.set(project, timer);
  }
  return {
    async look(project) {
      const c = await read(folderOf(project));
      if (c.ok && c.state === 'running') watch(project, c.sha);
      else stop(project);
      return { ...c, ...ciText(project, c, watched.has(project)) };
    },
    close: () => [...watched.keys()].forEach(stop),
  };
}
