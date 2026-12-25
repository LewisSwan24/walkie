// What was done today, said in a sentence or two and written out to read: the answers of each project and how long Claude was at work.
import { pick, plural } from '../i18n.js';

const LINES = 5; // answers of each project to read, the newest last
const minutes = (ms) => Math.max(1, Math.round(ms / 60_000));

const span = (ms) => {
  const m = minutes(ms);
  if (m < 60) return pick(`${m} 分钟`, plural(m, 'minute'));
  const [h, rest] = [Math.floor(m / 60), m % 60];
  return pick(`${h} 小时${rest ? ` ${rest} 分钟` : ''}`, `${plural(h, 'hour')}${rest ? ` ${plural(rest, 'minute')}` : ''}`);
};

// `days`: 1 for today, 7 for the week up to now. {voice, screen?, rows?}: a row for each project, {name, detail, answers()}, the newest answer first.
export function digest(history, days = 1, now = new Date()) {
  const day = days === 1;
  const since = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1);
  const sums = history.today(days).sort((a, b) => b.replies - a.replies);
  if (!sums.length) return { voice: day ? pick('今天 Claude 还没有回答过。', 'Claude has not answered anything today.') : pick('这几天 Claude 还没有回答过。', 'Claude has not answered anything these days.') };
  const replies = sums.reduce((n, s) => n + s.replies, 0);
  const ms = sums.reduce((n, s) => n + s.ms, 0);
  const each = sums.slice(0, 3).map((s) => pick(`${s.project} ${s.replies} 个`, `${s.replies} in ${s.project}`)).join(pick('，', ', '));
  const latest = history.find({ kind: 'reply', since, limit: 1 })[0];
  const voice = [
    pick(`${day ? '今天' : `最近 ${days} 天`} Claude 回答了 ${replies} 个，忙了 ${span(ms)}。`, `${day ? 'Today' : `In the last ${days} days`} Claude gave ${plural(replies, 'answer')} and worked for ${span(ms)}.`),
    sums.length > 1 ? pick(`${each}。`, `${each[0].toUpperCase()}${each.slice(1)}.`) : '',
    day && latest?.voice ? pick(`最近一次：${latest.voice}`, `The last one: ${latest.voice}`) : '',
  ].filter(Boolean).join(pick('', ' '));
  const screen = sums.map((s) => [`${s.project} · ${s.replies} · ${span(s.ms)}`, ...history.find({ project: s.project, kind: 'reply', since, limit: LINES }).reverse().map((e) => `- ${e.voice || e.text.split('\n')[0]}`)].join('\n')).join('\n\n');
  const rows = sums.map((s) => ({ name: s.project, detail: pick(`${s.replies} 个 · ${span(s.ms)}`, `${s.replies} · ${minutes(s.ms)} min`), answers: () => history.find({ project: s.project, kind: 'reply', since, limit: 60 }) }));
  return { voice, screen, rows };
}
