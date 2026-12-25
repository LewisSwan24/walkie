// "站会说什么": what was committed since the last working day over all projects, what is still open, and what is due today. Short enough to say aloud,
// and as Markdown for a chat from `walkie standup`.
import { git, readChanges } from '../git/changes.js';
import { pick, plural } from '../i18n.js';

const MOST = 40; // commits of one project

// The start of the last working day before `now`: Friday on a Monday and over the weekend.
export function lastWorkday(now) {
  const back = { 0: 2, 1: 3 }[now.getDay()] ?? 1;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
}

// The commits by whoever Git says is working here, on any branch of this PC: the newest first, each subject once.
async function ownCommits(folder, since) {
  const who = (await git(folder, ['config', 'user.email']).catch(() => '')).trim();
  const out = await git(folder, ['log', '--branches', `--since=${since.toISOString()}`, `--max-count=${MOST}`, '--no-merges', '--no-show-signature', ...(who ? ['--fixed-strings', `--author=<${who}>`] : []), '--format=%s', '--', '.']).catch(() => '');
  return [...new Set(out.split('\n').map((s) => s.trim()).filter(Boolean))];
}

// {since, rows: [{name, commits, files, ahead}], due: [{at, about}]}
export async function readStandup({ projects, reminders = [], now = new Date(), commits = ownCommits, changes = readChanges }) {
  const since = lastWorkday(now);
  const rows = await Promise.all(projects.map(async ({ name, path }) => {
    const [made, c] = await Promise.all([commits(path, since), changes(path).catch(() => ({ ok: false }))]);
    return { name, commits: made, files: c.ok ? c.files.length + c.more : 0, ahead: c.ok ? c.ahead : 0, ok: c.ok };
  }));
  return { since, unread: rows.filter((r) => !r.ok).map((r) => r.name), rows: rows.filter((r) => r.commits.length || r.files || r.ahead), due: reminders.filter((r) => new Date(r.at).toDateString() === now.toDateString()) };
}

const open = (r) => [r.files ? pick(`${r.files} 个文件没提交`, `${plural(r.files, 'file')} not committed`) : '', r.ahead ? pick(`${r.ahead} 个提交没推送`, `${plural(r.ahead, 'commit')} not pushed`) : ''].filter(Boolean).join(pick('，', ', '));
const dayName = (since, now) => (Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - since.getTime()) / 86_400_000) === 1 ? pick('昨天', 'yesterday') : pick('周五', 'Friday'));

export function standupText({ since, rows, due, unread = [] }, now = new Date()) {
  const day = dayName(since, now);
  const missing = unread.length ? pick(`${unread.slice(0, 3).join('、')} 看不了：找不到文件夹，或者没有用 Git。`, ` I could not look at ${unread.slice(0, 3).join(', ')}: no folder, or no Git.`) : '';
  const made = rows.filter((r) => r.commits.length);
  const left = rows.filter((r) => r.files || r.ahead);
  if (!made.length && !left.length && !due.length) return { voice: pick(`${day}以来没有提交，也没有没收尾的改动。${missing}`, `Nothing was committed since ${day}, and nothing is left open.${missing}`) };
  const count = made.reduce((n, r) => n + r.commits.length, 0);
  const names = made.map((r) => r.name).slice(0, 3).join(pick('、', ', '));
  const voice = [
    count ? pick(`从${day}到现在提交了 ${count} 次，在 ${names}。最近一次：${made[0].commits[0]}。`, `${plural(count, 'commit')} since ${day}, in ${names}. The latest: ${made[0].commits[0]}.`) : pick(`从${day}到现在没有提交。`, `Nothing was committed since ${day}.`),
    left.length ? pick(`${left.map((r) => r.name).slice(0, 3).join('、')} 还没收尾。`, `Still open: ${left.map((r) => r.name).slice(0, 3).join(', ')}.`) : '',
    due.length ? pick(`今天有 ${due.length} 个提醒。`, `${plural(due.length, 'reminder')} today.`) : '',
  ].filter(Boolean).join(pick('', ' '));
  const screen = rows.flatMap((r) => [r.name, ...r.commits.slice(0, 8).map((s) => `- ${s}`), ...(open(r) ? [`(${open(r)})`] : [])]);
  return { voice, screen: [voice, '', ...screen].join('\n'), rows: rows.map((r) => ({ name: r.name, detail: open(r) || pick(`${r.commits.length} 次提交`, plural(r.commits.length, 'commit')), open: Boolean(open(r)) })) };
}

export function standupMarkdown({ since, rows, due }, now = new Date()) {
  const time = (at) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const lines = [pick(`**${dayName(since, now)}到现在**`, `**Since ${dayName(since, now)}**`)];
  for (const r of rows.filter((x) => x.commits.length)) lines.push(`- ${r.name}`, ...r.commits.map((s) => `  - ${s}`));
  if (!rows.some((r) => r.commits.length)) lines.push(pick('- 没有提交', '- No commits'));
  const left = rows.filter((r) => open(r));
  if (left.length) lines.push('', pick('**还没收尾**', '**Still open**'), ...left.map((r) => `- ${r.name}: ${open(r)}`));
  if (due.length) lines.push('', pick('**今天**', '**Today**'), ...due.map((r) => `- ${time(r.at)} ${r.about}`));
  return lines.join('\n');
}
