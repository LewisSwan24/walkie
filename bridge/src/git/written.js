// "今天写了多少代码": the lines added and removed today over all projects, in commits by whoever Git says is working here and in what is not committed.
import { pick, plural } from '../i18n.js';
import { git, readChanges } from './changes.js';

// {commits, added, removed} of the current branch since `since`.
async function committed(folder, since, options) {
  const who = (await git(folder, ['config', 'user.email'], options).catch(() => '')).trim();
  const mine = who ? ['--fixed-strings', `--author=<${who}>`] : [];
  const out = await git(folder, ['log', `--since=${since.toISOString()}`, '--no-merges', '--no-show-signature', ...mine, '--numstat', '--format=%x01', '--', '.'], options);
  const sum = { commits: out.split('\x01').length - 1, added: 0, removed: 0 };
  for (const m of out.matchAll(/^(\d+)\t(\d+)\t/gm)) {
    sum.added += Number(m[1]);
    sum.removed += Number(m[2]);
  }
  return sum;
}

export async function writtenToday(projects, { now = new Date(), read = readChanges, ...options } = {}) {
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const rows = await Promise.all(projects.map(async ({ name, path }) => {
    const c = await read(path);
    if (!c.ok) return null;
    const done = await committed(path, since, options).catch(() => ({ commits: 0, added: 0, removed: 0 })); // no commit yet
    const open = c.files.reduce((s, f) => ({ added: s.added + (f.added ?? 0), removed: s.removed + (f.removed ?? 0) }), { added: 0, removed: 0 });
    return { name, commits: done.commits, added: done.added + open.added, removed: done.removed + open.removed, open: open.added + open.removed };
  }));
  return rows.filter((r) => r && (r.commits || r.added || r.removed)).sort((a, b) => b.added + b.removed - a.added - a.removed);
}

export function writtenText(rows) {
  if (!rows.length) return { voice: pick('今天还没有改动。', 'Nothing has been written today.') };
  const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
  const commits = sum('commits');
  const voice = pick(
    `今天加了 ${sum('added')} 行，删了 ${sum('removed')} 行，${commits ? `提交了 ${commits} 次` : '还没有提交'}。`,
    `Today: ${plural(sum('added'), 'line')} added, ${sum('removed')} removed, ${commits ? plural(commits, 'commit') : 'nothing committed yet'}.`,
  );
  const line = (r) => `${r.name}: +${r.added} -${r.removed}${r.commits ? pick(`，${r.commits} 次提交`, `, ${plural(r.commits, 'commit')}`) : ''}${r.open ? pick(`，${r.open} 行没提交`, `, ${plural(r.open, 'line')} not committed`) : ''}`;
  return { voice: rows.length > 1 ? `${voice}${pick(`最多的是 ${rows[0].name}。`, ` Most of it in ${rows[0].name}.`)}` : voice, screen: [voice, '', ...rows.slice(0, 12).map(line)].join('\n'), rows: rows.map((r) => ({ name: r.name, detail: `+${r.added} -${r.removed}`, open: r.open > 0 })) };
}
