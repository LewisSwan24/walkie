// "项目体检": the looks that walkie can take at a project by itself, in one list. A row that found something opens the look it came from.
import { hasTests } from '../turn/next-steps.js';
import { pick, plural, strings } from '../i18n.js';
import { readAgainst } from './against.js';
import { oldBranches } from './branches.js';
import { readChanges } from './changes.js';
import { checkEnv } from './env.js';
import { readLicences } from './licences.js';
import { GRAVE, preflight } from './preflight.js';
import { sinceTag } from './release.js';
import { readStashes } from './stash.js';
import { readTodos } from './todos.js';
import { readVersions } from './versions.js';

const T = strings({
  title: ['项目体检', 'Check-up'],
  noGit: ['这个项目没有用 Git，我看不了多少。', 'This project does not use Git, so there is little I can look at.'],
  good: ['没问题', 'fine'],
});

// [{id, label, state: 'good' | 'look' | 'bad', detail, say}]: say is the sentence that looks closer, one of those in intent/examples.js; '' for none.
// tests: what the last test run printed ({failed, passed}), or null. scripts: those of the project. A look that fails is left out.
export async function checkup(folder, { tests = null, scripts = [], options } = {}) {
  const changes = await readChanges(folder, options);
  if (!changes.ok) return { ok: false, rows: [] };
  const nothing = () => null;
  const [found, env, branches, todos, release, stashes, against, licences, versions] = await Promise.all([
    preflight(folder, options).catch(nothing),
    checkEnv(folder, options).catch(nothing),
    oldBranches(folder, options).catch(nothing),
    readTodos(folder, options).catch(nothing),
    sinceTag(folder, options).catch(nothing),
    readStashes(folder, options).catch(nothing),
    readAgainst(folder, options).catch(nothing),
    readLicences(folder).catch(nothing),
    readVersions(folder).catch(nothing),
  ]);
  const rows = [];
  const add = (id, label, state, detail, say = '') => rows.push({ id, label, state, detail, say: state === 'good' ? '' : say });
  if (found) {
    const grave = found.found.filter((f) => GRAVE.has(f.kind)).length;
    const n = found.found.length;
    add('ready', pick('没提交的改动里的密钥和冲突', 'Keys and conflicts in uncommitted work'), grave ? 'bad' : n ? 'look' : 'good', n ? pick(`${n} 处`, `${n} found`) : T.good, pick('可以提交吗', 'can I commit'));
  }
  if (env?.inGit.length) add('keys', pick('放进 Git 的密钥文件', 'Key files kept in Git'), 'bad', pick(`${env.inGit.length} 个`, String(env.inGit.length)), pick('环境变量齐了吗', 'is my env complete'));
  if (env?.examples) add('env', pick('环境变量', 'Environment variables'), env.missing.length ? 'look' : 'good', env.missing.length ? pick(`差 ${env.missing.length} 个`, `${env.missing.length} missing`) : T.good, pick('环境变量齐了吗', 'is my env complete'));
  if (tests) add('tests', pick('上次测试', 'Last test run'), tests.failed ? 'bad' : 'good', tests.failed ? pick(`${tests.failed} 个没过`, `${tests.failed} failed`) : T.good);
  else if (!hasTests(scripts)) add('tests', pick('测试', 'Tests'), 'look', pick('没找到测试脚本', 'no test script'));
  const files = changes.files.length + changes.more;
  if (files || changes.ahead) add('open', pick('还没收尾', 'Left open'), 'look', [files ? pick(`${files} 个没提交`, `${plural(files, 'file')}`) : '', changes.ahead ? pick(`${changes.ahead} 个没推送`, `${changes.ahead} not pushed`) : ''].filter(Boolean).join(pick('，', ', ')), pick('有什么没提交的', 'what is not committed'));
  else add('open', pick('还没收尾', 'Left open'), 'good', T.good);
  if (branches?.main) {
    const n = branches.merged.length + branches.gone.length;
    add('branches', pick('可以删的分支', 'Branches that can go'), n ? 'look' : 'good', n ? pick(`${n} 个`, String(n)) : T.good, pick('哪些分支可以删', 'which branches can go'));
  }
  if (against?.clash?.length) add('clash', pick(`和 ${against.main} 的冲突`, `Clashes with ${against.main}`), 'look', pick(`${against.clash.length} 个文件`, plural(against.clash.length, 'file')), pick('这个分支改了什么', 'what does this branch change'));
  if (stashes?.length) add('stashes', pick('收起来的改动', 'Changes put away'), 'look', pick(`${stashes.length} 份`, String(stashes.length)), pick('有没有收起来的改动', 'any stashes'));
  if (versions?.length) {
    const wrong = versions.filter((v) => v.ok === false);
    add('versions', pick('需要的版本', 'Versions it asks for'), wrong.length ? 'look' : 'good', wrong.length ? wrong.map((v) => `${v.name} ${v.wanted}`).join(pick('、', ', ')) : T.good, pick('版本对不对', 'is my node version right'));
  }
  if (licences?.length) {
    const n = licences.filter((p) => p.kind !== 'plain' && !p.dev).length;
    add('licences', pick('依赖的许可证', 'Licences of the packages'), n ? 'look' : 'good', n ? pick(`${n} 个要看一眼`, `${n} to look at`) : T.good, pick('依赖是什么许可证', 'what licences do my packages have'));
  }
  if (todos?.length) add('todos', pick('代码里的 TODO', 'TODOs in the code'), 'look', pick(`${todos.length} 处`, String(todos.length)), pick('代码里有哪些 TODO', 'any todos'));
  if (release?.tag && release.count) add('release', pick(`${release.tag} 以后的提交`, `Commits since ${release.tag}`), 'look', pick(`${release.count} 个`, String(release.count)), pick('上次发布以后改了什么', 'what changed since the last release'));
  const order = { bad: 0, look: 1, good: 2 };
  return { ok: true, rows: rows.sort((a, b) => order[a.state] - order[b.state]) };
}

// {voice, page?} for `offer` in turn/turn.js. open(sentence): as if it had been said. tell(text): puts a text on the watch.
export function checkupText({ ok, rows }, { open, tell }) {
  if (!ok) return { voice: T.noGit };
  const bad = rows.filter((r) => r.state === 'bad');
  const look = rows.filter((r) => r.state === 'look');
  const voice = bad.length
    ? pick(`有 ${bad.length} 项要处理：${bad.map((r) => r.label).join('、')}。${look.length ? `另外 ${look.length} 项可以看看。` : ''}`, `${plural(bad.length, 'thing')} to put right: ${bad.map((r) => r.label).join(', ')}.${look.length ? ` ${look.length} more to look at.` : ''}`)
    : look.length
      ? pick(`没有大问题，有 ${look.length} 项可以看看：${look.slice(0, 3).map((r) => r.label).join('、')}。`, `Nothing serious. ${plural(look.length, 'thing')} to look at: ${look.slice(0, 3).map((r) => r.label).join(', ')}.`)
      : pick('都没问题。', 'All is fine.');
  return { voice, page: () => ({ title: T.title, items: rows.map((r) => ({ label: r.label, detail: r.detail, run: () => (r.say ? open(r.say) : tell(`${r.label}\n${r.detail}`)) })) }) };
}
