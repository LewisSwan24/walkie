// The last commits of a project's folder, and what one of them changed. Read only, like changes.js.
import { pick, plural } from '../i18n.js';
import { git, readChanges } from './changes.js';

const MAX_DIFF = 60_000;
const HASH = /^[0-9a-f]{7,40}$/;

// The days that "今天提交了几次" can ask about: from the first midnight to the one after the last. Weeks begin on Monday.
const day = (now, back = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
const monday = (now, weeks = 0) => day(now, ((now.getDay() + 6) % 7) + 7 * weeks);
const month = (now, back = 0) => new Date(now.getFullYear(), now.getMonth() - back, 1);
const SPANS = [
  [/^(?:今天|today)$/i, ['今天', 'today'], (n) => [day(n), null]],
  [/^(?:昨天|yesterday)$/i, ['昨天', 'yesterday'], (n) => [day(n, 1), day(n)]],
  [/^(?:这周|本周|这个星期|这星期|this week)$/i, ['这周', 'this week'], (n) => [monday(n), null]],
  [/^(?:上周|上个星期|上星期|last week)$/i, ['上周', 'last week'], (n) => [monday(n, 1), monday(n)]],
  [/^(?:这个月|本月|this month)$/i, ['这个月', 'this month'], (n) => [month(n), null]],
  [/^(?:上个月|上月|last month)$/i, ['上个月', 'last month'], (n) => [month(n, 1), month(n)]],
];
const ASKS = [
  /^(?:我|我们)?(今天|昨天|这周|本周|上周|这个星期|这星期|上个星期|上星期|这个月|本月|上个月|上月)(?:我|我们)?(?:一共|总共)?(?:提交|commit)(?:了|过)?(?:几次|多少次|几个|多少|什么|些什么|哪些|吗|没有)$/i,
  /^(?:how many (?:commits|times did (?:i|we) commit)|what did (?:i|we) commit|what was committed|did (?:i|we) commit(?: anything)?|commits)(?: were there| did (?:i|we) make)? (today|yesterday|this week|last week|this month|last month)$/i,
];
// {since, until, words}, or null.
export function readCommitSpan(text, now = new Date()) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  const which = ASKS.map((p) => p.exec(said)?.[1]).find(Boolean);
  const span = which && SPANS.find(([p]) => p.test(which));
  if (!span) return null;
  const [since, until] = span[2](now);
  return { since, until, words: pick(...span[1]) };
}

// The commits of such a span: a sentence and the list. Merges are not counted.
export async function commitsOf(folder, { since, until, words }) {
  let out;
  try {
    out = await git(folder, ['log', '--no-merges', '--max-count=500', '--no-show-signature', `--since=${since.toISOString()}`, ...(until ? [`--until=${until.toISOString()}`] : []), '--format=%h%x00%an%x00%s%x01', '--', '.']);
  } catch {
    return logText({ ok: false, commits: [] });
  }
  const commits = out.split('\x01').map((l) => l.trim()).filter(Boolean).map((l) => l.split('\0'));
  if (!commits.length) return { voice: pick(until ? `${words}没有提交。` : `${words}还没有提交。`, `No commits ${words}.`) };
  const people = new Set(commits.map(([, who]) => who)).size;
  const n = commits.length === 500 ? '500+' : commits.length;
  return {
    voice: pick(`${words}提交了 ${n} 次${people > 1 ? `，来自 ${people} 个人` : ''}。最近的：${commits[0][2]}。`, `${n === 1 ? '1 commit' : `${n} commits`} ${words}${people > 1 ? `, by ${people} people` : ''}. The latest: ${commits[0][2]}.`),
    screen: commits.slice(0, 30).map(([hash, who, subject]) => `${subject}\n${hash}${people > 1 ? ` · ${who}` : ''}`).join('\n\n'),
  };
}

// {ok, commits: [{hash, at, who, subject, pushed}]}, the newest first. pushed: null when the branch follows none.
// file: only the commits that changed it, by its path in the folder.
export async function readLog(folder, { limit = 20, file = '.', ...options } = {}) {
  let text;
  try {
    text = await git(folder, ['log', `--max-count=${limit}`, '--no-show-signature', '--format=%h%x00%cI%x00%an%x00%s%x01', '--', file], options);
  } catch {
    return { ok: false, commits: [] };
  }
  let waiting = null;
  try {
    waiting = new Set((await git(folder, ['log', '--max-count=500', '--no-show-signature', '--format=%h', '@{upstream}..HEAD'], options)).split('\n').filter(Boolean));
  } catch {
    // the branch follows none
  }
  const commits = text.split('\x01').map((line) => line.trim()).filter(Boolean).map((line) => {
    const [hash, at, who, subject] = line.split('\0');
    return { hash, at, who, subject, pushed: waiting && !waiting.has(hash) };
  });
  return { ok: true, commits };
}

// One commit as text: its message, its files with their counts, and the diff.
export async function readCommit(folder, hash, { file = '.', ...options } = {}) {
  if (!HASH.test(String(hash))) throw new Error(pick('没有这个提交', 'there is no such commit'));
  const ask = (...args) => git(folder, ['show', '--no-show-signature', '--no-ext-diff', '--no-textconv', '--no-renames', ...args, hash, '--', file], options);
  const message = (await git(folder, ['log', '-1', '--no-show-signature', '--format=%B', hash], options)).trim();
  const files = (await ask('--format=', '--numstat', '-z')).split('\0').map((line) => /^\s*(\d+|-)\t(\d+|-)\t(.+)$/s.exec(line)).filter(Boolean).map((m) => ({ path: m[3], added: m[1], removed: m[2] }));
  const diff = (await ask('--format=', '--patch')).trim();
  return { message, files, text: diff.length > MAX_DIFF ? `${diff.slice(0, MAX_DIFF)}\n…` : diff };
}

export const commitText = (c) => `${c.message}\n\n${c.files.slice(0, 30).map((f) => `${f.path} +${f.added} -${f.removed}`).join('\n')}`.trim();

// "What was committed lately": a sentence to say, and the list to read.
const long = (at) => {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(at)) / 60_000));
  if (min < 2) return pick('刚刚', 'just now');
  if (min < 90) return pick(`${min} 分钟前`, `${min} minutes ago`);
  if (min < 36 * 60) return pick(`${Math.round(min / 60)} 小时前`, `${Math.round(min / 60)} hours ago`);
  return pick(`${Math.round(min / 1440)} 天前`, `${Math.round(min / 1440)} days ago`);
};
export function logText({ ok, commits }, { when = false } = {}) {
  if (!ok || !commits.length) return { voice: ok ? pick('还没有提交过。', 'Nothing has been committed yet.') : pick('这个项目没有用 Git，或者还没有提交过。', 'This project does not use Git, or has no commit yet.') };
  const waiting = commits.filter((c) => c.pushed === false).length;
  const more = waiting ? pick(`还有 ${waiting} 个没推送。`, ` Not pushed yet: ${waiting}.`) : commits[0].pushed ? pick('都推送了。', ' All of it is pushed.') : '';
  return { voice: `${when ? pick(`最近一次提交是${long(commits[0].at).replace(/^(\d)/, ' $1')}：`, `The last commit, ${long(commits[0].at)}: `) : pick('最近一次提交：', 'The last commit: ')}${commits[0].subject}${pick('。', '.')}${more}`, screen: commits.slice(0, 12).map((c) => `${c.pushed === false ? '↑ ' : ''}${c.subject}`).join('\n') };
}

// Over all projects: which have work that is not committed, and which have commits that are not pushed.
export async function looseEnds(projects, read = readChanges) {
  const rows = [];
  const unread = []; // no folder, or no Git
  const alone = []; // on a branch that follows none, so nobody can say whether it is pushed
  for (const { name, path } of projects) {
    const c = await read(path);
    if (!c.ok) {
      unread.push(name);
      continue;
    }
    if (c.follows === false) alone.push(name);
    const files = c.files.length + c.more;
    if (files || c.ahead) rows.push({ name, files, ahead: c.ahead });
  }
  if (!rows.length) {
    const names = (list) => list.slice(0, 3).join(pick('、', ', ')) + (list.length > 3 ? pick(' 等', ' and more') : '');
    if (unread.length === projects.length) return { voice: pick('没有一个项目看得了：找不到文件夹，或者没有用 Git。', 'I could look at none of the projects: their folders are gone, or they do not use Git.') };
    return {
      voice: [
        alone.length ? pick('都提交好了。', 'Everything is committed.') : pick(unread.length ? '看得了的项目都提交并推送好了。' : '所有项目都提交并推送好了。', unread.length ? 'What I could look at is committed and pushed.' : 'Everything is committed and pushed.'),
        alone.length ? pick(`${names(alone)} 的分支没有连着远程，推送了没有我不知道。`, `Whether it is pushed I cannot tell for ${names(alone)}: the branch follows none on the remote.`) : '',
        unread.length ? pick(`${names(unread)} 看不了：找不到文件夹，或者没有用 Git。`, `I could not look at ${names(unread)}: no folder, or no Git.`) : '',
      ].filter(Boolean).join(pick('', ' ')),
    };
  }
  const what = (r) => [r.files ? pick(`${r.files} 个文件没提交`, `${plural(r.files, 'file')} not committed`) : '', r.ahead ? pick(`${r.ahead} 个提交没推送`, `${plural(r.ahead, 'commit')} not pushed`) : ''].filter(Boolean).join(pick('，', ', '));
  const lines = rows.map((r) => `${r.name}${pick('：', ': ')}${what(r)}`);
  return { voice: rows.length > 3 ? pick(`${rows.length} 个项目还有没收尾的改动，都列在屏幕上。`, `${plural(rows.length, 'project')} with loose ends; the screen has them.`) : `${lines.join(pick('；', '; '))}${pick('。', '.')}`, screen: lines.join('\n'), rows: rows.map((r) => ({ name: r.name, detail: [r.files ? pick(`${r.files} 个文件`, plural(r.files, 'file')) : '', r.ahead ? `↑${r.ahead}` : ''].filter(Boolean).join(' ') })) };
}
