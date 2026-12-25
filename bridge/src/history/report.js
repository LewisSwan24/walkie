// A few days as a page of Markdown, to keep or to send to somebody: for each project what was committed, and what they and Claude worked on.
import { git } from '../git/changes.js';
import { pick } from '../i18n.js';

const MAX_COMMITS = 100;
const MAX_LINES = 60; // of one project
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (at) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const oneLine = (text, max = 200) => {
  const s = String(text).replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
};
const cell = (text) => String(text).replace(/\|/g, '\\|');
const time = (ms) => {
  const m = Math.round(ms / 60_000);
  return m < 60 ? pick(`${m} 分钟`, `${m} min`) : pick(`${Math.floor(m / 60)} 小时 ${m % 60} 分钟`, `${Math.floor(m / 60)} h ${m % 60} min`);
};

// The commits of the branch a folder is on, the newest first: [{hash, day, subject}]. None for a folder that is no repository.
export async function commitsSince(folder, since) {
  try {
    const out = await git(folder, ['log', `--since=${since.toISOString()}`, `--max-count=${MAX_COMMITS}`, '--no-show-signature', '--format=%h%x09%cs%x09%s', '--', '.']);
    return out.split('\n').filter(Boolean).map((line) => {
      const [hash, day, ...subject] = line.split('\t');
      return { hash, day, subject: subject.join(' ') };
    });
  } catch {
    return [];
  }
}

// projects: [{name, path}]. project: one name, or null for all of them. {name, text}, or null when there is nothing to tell.
export async function makeReport({ history, projects, days = 7, project = null, commits = commitsSince, now = new Date() }) {
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1);
  const sums = new Map(history.today(days).map((s) => [s.project, s]));
  const parts = [];
  for (const p of projects) {
    if (project && p.name !== project) continue;
    const made = await commits(p.path, since);
    const replies = history.find({ project: p.name, kind: 'reply', since, limit: MAX_LINES }).reverse();
    if (!made.length && !replies.length) continue;
    parts.push({ name: p.name, made, replies, sum: sums.get(p.name) ?? { replies: 0, ms: 0, costUsd: 0 } });
  }
  if (!parts.length) return null;
  const [from, to] = [dayOf(since), dayOf(now)];
  const lines = [
    `# ${from === to ? from : pick(`${from} 到 ${to}`, `${from} to ${to}`)}`,
    '',
    pick('| 项目 | 提交 | 回答 | Claude 用时 |', '| Project | Commits | Answers | Claude at work |'),
    '|---|---:|---:|---:|',
    ...parts.map((p) => `| ${cell(p.name)} | ${p.made.length} | ${p.sum.replies} | ${time(p.sum.ms)} |`),
  ];
  for (const p of parts) {
    lines.push('', `## ${p.name}`);
    if (p.made.length) lines.push('', pick('### 提交', '### Commits'), '', ...p.made.map((c) => `- ${c.day} \`${c.hash}\` ${oneLine(c.subject)}`));
    if (p.replies.length) {
      lines.push('', pick('### 做了什么', '### What was done'));
      let day = '';
      for (const e of p.replies) {
        if (dayOf(e.at) !== day) {
          day = dayOf(e.at);
          lines.push('', `**${day}**`, '');
        }
        lines.push(`- ${oneLine(e.voice || e.text)}`);
      }
    }
  }
  return { name: `walkie-${from}-${to}.md`, text: `${lines.join('\n')}\n` };
}
