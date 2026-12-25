// "昨天做了什么", "上周三的记录", "what did we do on 20 December": what was said and answered on one day before today, as a list to go through.
import { pick, plural, strings } from '../i18n.js';

const T = strings({
  sun: ['周日', 'Sunday'], mon: ['周一', 'Monday'], tue: ['周二', 'Tuesday'], wed: ['周三', 'Wednesday'], thu: ['周四', 'Thursday'], fri: ['周五', 'Friday'], sat: ['周六', 'Saturday'],
});
const NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DIGITS = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

const DAY_ZH = String.raw`昨天|前天|大前天|(?:上个?(?:周|星期|礼拜)|(?:这个?)?(?:周|星期|礼拜))[一二三四五六日天]|(?:[\d一二三四五六七八九十]{1,3}月)?[\d一二三四五六七八九十]{1,3}[号日]|[\d一二三四五六七八九十零两]{1,3}天前`;
const MONTH = String.raw`(?:${MONTHS.join('|')})[a-z]*\.?`;
const DAY_EN = String.raw`yesterday|the day before yesterday|(?:last |on )?(?:${['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].join('|')})|(?:on )?(?:the )?\d{1,2}(?:st|nd|rd|th)?(?: of)? ${MONTH}|(?:on )?${MONTH} (?:the )?\d{1,2}(?:st|nd|rd|th)?|\d{1,2} days ago`;
const PATTERNS = [
  new RegExp(`^(?:看看|看一下|说说|讲讲|翻一下|翻翻)?(?:我们?|你|Claude)?(${DAY_ZH})(?:我们?|你|Claude)?(?:都|一共)?(?:做了(?:些|点)?什么|干了(?:些|点)?什么|干了啥|做了啥|问了(?:些|点)?什么|聊了(?:些|点)?什么|说了(?:些|点)?什么|的?(?:记录|对话|回答|历史))[。？?！!]*$`, 'u'),
  new RegExp(`^what (?:did|have) (?:we|you|i|claude) (?:do|done|say|ask|talk about|work on)(?: about)? (${DAY_EN})[.?!]*$`, 'i'),
  new RegExp(`^(?:show me |show |open )?(?:the )?(?:history|answers|log) (?:of|from|for) (${DAY_EN})[.?!]*$`, 'i'),
];

function number(s) {
  if (/^\d+$/.test(s)) return Number(s);
  const m = /^([一二三四五六七八九])?十([一二三四五六七八九])?$/.exec(s);
  if (m) return (m[1] ? DIGITS[m[1]] : 1) * 10 + (m[2] ? DIGITS[m[2]] : 0);
  return s.length === 1 ? (DIGITS[s] ?? NaN) : NaN;
}

const back = (now, n) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - n);
// The last day before today with this month (or the month that fits) and date; null when there is no such day.
function dated(now, month, date) {
  if (!(date >= 1 && date <= 31) || (month !== null && !(month >= 1 && month <= 12))) return null;
  const today = back(now, 0);
  for (let i = 0; i < 24; i++) {
    const first = new Date(now.getFullYear(), now.getMonth() - i, 1);
    if (month !== null && first.getMonth() !== month - 1) continue;
    const d = new Date(first.getFullYear(), first.getMonth(), date);
    if (d.getMonth() === first.getMonth() && d < today) return d;
  }
  return null;
}

// The day that is meant, at its midnight, or null when this is about something else.
export function readThatDay(text, now = new Date()) {
  const said = String(text ?? '').trim();
  const day = PATTERNS.map((p) => (p.exec(said) ?? p.exec(said.replace(/\s+/g, '')))?.[1]).find(Boolean)?.toLowerCase(); // "12 月 20 号" as well
  if (!day) return null;
  if (day === '昨天' || day === 'yesterday') return back(now, 1);
  if (day === '前天' || day === 'the day before yesterday') return back(now, 2);
  if (day === '大前天') return back(now, 3);
  const ago = /^(.+)天前$/.exec(day) ?? /^(\d+) days ago$/.exec(day);
  if (ago) {
    const n = number(ago[1]);
    return n >= 1 && n <= 400 ? back(now, n) : null;
  }
  const zh = /^(上)?.*(?:周|星期|礼拜)([一二三四五六日天])$/.exec(day);
  if (zh) {
    // A Chinese week begins on Monday: 上周三 is the Wednesday of the week before this one.
    const want = '一二三四五六日'.indexOf(zh[2] === '天' ? '日' : zh[2]);
    const at = (now.getDay() + 6) % 7;
    if (zh[1]) return back(now, at + 7 - want);
    return back(now, want < at ? at - want : at - want + 7);
  }
  const en = NAMES.findIndex((n) => new RegExp(`(?:^|\\s)${n}`).test(day) && day.endsWith('day'));
  if (en >= 0) return back(now, (now.getDay() - en + 7) % 7 || 7);
  const date = /^(?:(.+)月)?(.+)[号日]$/.exec(day);
  if (date) return dated(now, date[1] ? number(date[1]) : null, number(date[2]));
  const word = MONTHS.findIndex((m) => new RegExp(`(?:^|\\s)${m}`).test(day));
  return dated(now, word + 1, Number(/\d+/.exec(day)[0]));
}

const COUNT = '[\\d一二三四五六七八九十两]{1,3}';
const SPAN_ZH = `上个?(?:周|星期|礼拜)|上个?月|这个?月|本月|(?:过去|最近|前|近)的?这?${COUNT}(?:天|个?(?:周|星期|礼拜))`;
const EN_COUNT = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10 };
const SPAN_EN = `last week|last month|this month|(?:in |over )?the (?:last|past) (?:\\d{1,2}|${Object.keys(EN_COUNT).join('|')}) (?:days|weeks)`;
const SPANS = [
  new RegExp(`^(?:看看|看一下|说说|讲讲|总结一下|翻一下)?(?:我们?|你|Claude)?(${SPAN_ZH})(?:我们?|你|Claude)?(?:都|一共)?(?:里)?(?:做了(?:些|点)?什么|干了(?:些|点)?什么|干了啥|做了啥|聊了(?:些|点)?什么|的?(?:记录|回答|历史|总结))?$`, 'iu'),
  new RegExp(`^(?:what (?:did|have) (?:we|you|i|claude) (?:do|done|work on|worked on)|what was done|sum up|show me|the answers of)(?: in| over)? (${SPAN_EN})$`, 'i'),
];
// {since, until, name} of "上周", "过去三天" or "last month", or null.
export function readSpan(text, now = new Date()) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  const span = SPANS.map((p) => (p.exec(said) ?? p.exec(said.replace(/\s+/g, '')))?.[1]).find(Boolean)?.toLowerCase();
  if (!span || (span === said.toLowerCase() && /[a-z]/.test(span) === false && !/做|干|聊|记录|回答|历史|总结/.test(said))) return null;
  const today = back(now, 0);
  const monday = back(now, (now.getDay() + 6) % 7);
  if (/^上个?(?:周|星期|礼拜)$|^last week$/.test(span)) return { since: new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7), until: monday, name: pick('上周', 'last week') };
  const month = (n) => new Date(now.getFullYear(), now.getMonth() + n, 1);
  if (/^上个?月$|^last month$/.test(span)) return { since: month(-1), until: month(0), name: pick('上个月', 'last month') };
  if (/^(?:这个?|本)月$|^this month$/.test(span)) return { since: month(0), until: now, name: pick('这个月', 'this month') };
  const m = /([\d一二三四五六七八九十两]{1,3})(天|个?(?:周|星期|礼拜))$/.exec(span) ?? /(\d{1,2}|[a-z]+) (days|weeks)$/.exec(span);
  const n = EN_COUNT[m[1]] ?? number(m[1]);
  const days = n * (/天|days/.test(m[2]) ? 1 : 7);
  // The last three days are today and the two before it.
  return days >= 1 && days <= 400 ? { since: new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1), until: now, name: pick(`最近 ${days} 天`, `the last ${plural(days, 'day')}`) } : null;
}

// "上周花了多少钱", "how much did yesterday cost": {since, until, name}, today and a single day too, or null.
const MOST_OF = /^(?:最近|这个月)?哪个项目(?:花|用)(?:的钱|得|的|钱)?最多$|^(?:which|what) project (?:costs|cost|uses|used) (?:me )?the most(?: money)?$/i;
const COSTS = [/^(.+?)(?:一共|总共|总的)?(?:花了?|用了)多少$/, /^(.+?)的?用量$/, /^(.+?)(?:一共|总共|总的)?(?:花|用)了?(?:多少|几)(?:钱|美元|美金|费用)$/, /^(.+?)的?(?:费用|花费)(?:是|有)?多少$/, /^how much did (.+?) cost$/i, /^(?:how much|what) did (?:claude|i|we) (?:cost|spend) (.+)$/i, /^(?:the )?costs? (?:of|for) (.+)$/i];
export function readCost(text, now = new Date()) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  if (MOST_OF.test(said)) return { since: back(now, 29), until: now, name: pick('最近 30 天', 'the last 30 days') };
  for (const p of COSTS) {
    const when = p.exec(said)?.[1]?.replace(/^(?:claude|我们?|你)/i, '').trim();
    if (!when) continue;
    if (/^(?:今天|today)$/i.test(when)) return { since: back(now, 0), until: now, name: pick('今天', 'today') };
    if (/^(?:这个?|本)(?:周|星期|礼拜)$|^this week$/i.test(when)) return { since: back(now, (now.getDay() + 6) % 7), until: now, name: pick('这周', 'this week') };
    const asked = /[a-z]/i.test(when) ? `what did we do ${when}` : `${when}做了什么`;
    const span = readSpan(asked, now);
    if (span) return span;
    const day = readThatDay(asked, now);
    if (day) return { since: day, until: new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1), name: when };
  }
  return null;
}
export function thatCost({ history, span: { since, until, name } }) {
  const by = new Map();
  for (const e of history.find({ kind: 'reply', since, until, limit: 20_000 })) by.set(e.project, (by.get(e.project) ?? 0) + (e.costUsd ?? 0));
  if (!by.size) return pick(`${name}没有留下回答，算不出费用。`, `No answers are kept of ${name}, so there is no cost to add up.`);
  const all = [...by.values()].reduce((a, b) => a + b, 0);
  const list = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const each = by.size > 1 ? pick(`，${list.map(([p, c]) => `${p} ${c.toFixed(2)}`).join('，')}`, `: ${list.map(([p, c]) => `$${c.toFixed(2)} in ${p}`).join(', ')}`) : '';
  return pick(`${name}一共 ${all.toFixed(2)} 美元${each}。这是 Claude Code 报的数，用订阅的话不是账单。`, `${name.replace(/^./, (c) => c.toUpperCase())} comes to $${all.toFixed(2)}${each}. That is what Claude Code reports, not a bill when you have a subscription.`);
}

// {voice, page} for more days than one: how much there was, and a row for each day, which opens it.
export function thatSpan({ history, span: { since, until, name }, project, read, when, now = new Date() }) {
  const replies = history.find({ since, until, limit: 20_000 }).filter((e) => e.kind === 'reply');
  const kept = history.keepDays > 0 && now - since > (history.keepDays + 1) * 86_400_000 ? pick(`记录只留 ${history.keepDays} 天。`, `The record goes back ${plural(history.keepDays, 'day')}.`) : '';
  if (!replies.length) return { voice: [pick(`${name}没有留下回答。`, `No answers are kept of ${name}.`), kept].filter(Boolean).join(pick('', ' ')) };
  const days = new Map();
  const by = new Map();
  for (const e of replies) {
    const at = new Date(e.at);
    const day = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
    days.set(day, [...(days.get(day) ?? []), e]);
    by.set(e.project, (by.get(e.project) ?? 0) + 1);
  }
  const each = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p, n]) => pick(`${p} ${n} 个`, `${n} in ${p}`)).join(pick('，', ', '));
  const [most, of] = [...days].sort((a, b) => b[1].length - a[1].length)[0];
  const text = (d) => pick(`${d.getMonth() + 1} 月 ${d.getDate()} 日（${T[NAMES[d.getDay()]]}）`, `${T[NAMES[d.getDay()]]} ${d.getDate()} ${MONTHS[d.getMonth()].replace(/^./, (c) => c.toUpperCase())}`);
  const open = (day) => {
    const d = thatDay({ history, day: new Date(day), project, read, when, now });
    return d.page ? d.page() : { title: name, text: d.voice, items: [] };
  };
  return {
    voice: [
      pick(`${name} Claude 在 ${days.size} 天里回答了 ${replies.length} 次：${each}。`, `${name.replace(/^./, (c) => c.toUpperCase())}: ${plural(replies.length, 'answer')} on ${plural(days.size, 'day')}, ${each}.`),
      days.size > 1 ? pick(`最多的是 ${text(new Date(most))}，${of.length} 次。`, `The most were on ${text(new Date(most))}: ${of.length}.`) : '',
      kept,
    ].filter(Boolean).join(pick('', ' ')),
    page: () => ({ title: name, items: [...days].sort((a, b) => b[0] - a[0]).slice(0, 31).map(([day, list]) => ({ label: text(new Date(day)), detail: pick(`${list.length} 个回答`, plural(list.length, 'answer')), open: () => open(day) })) }),
  };
}

// {voice, page} for that day, or {voice} when nothing is kept of it.
export function thatDay({ history, day, project, read, when, now = new Date() }) {
  const until = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  const name = back(now, 1).getTime() === day.getTime() ? pick('昨天', 'yesterday') : pick(`${day.getMonth() + 1} 月 ${day.getDate()} 日（${T[NAMES[day.getDay()]]}）`, `${T[NAMES[day.getDay()]]}, ${day.getDate()} ${MONTHS[day.getMonth()].replace(/^./, (c) => c.toUpperCase())}`);
  const all = history.find({ since: day, until, limit: 2000 }).filter((e) => e.kind === 'reply' || e.kind === 'said').reverse();
  const replies = all.filter((e) => e.kind === 'reply');
  if (!all.length) return { voice: pick(`${name}没有留下记录。`, `Nothing is kept of ${name}.`) };
  const by = new Map();
  for (const e of replies) by.set(e.project, (by.get(e.project) ?? 0) + 1);
  const each = [...by].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([p, n]) => pick(`${p} ${n} 个`, `${n} in ${p}`)).join(pick('，', ', '));
  const flat = (e) => (e.voice || e.text).replace(/\s+/g, ' ');
  const last = replies.at(-1);
  // The answers are what is read; a day without one shows what was said.
  const rows = (replies.length ? replies : all).slice(-24);
  return {
    voice: [
      replies.length ? pick(`${name} Claude 回答了 ${replies.length} 次：${each}。`, `On ${name} Claude answered ${plural(replies.length, 'time')}: ${each}.`).replace('On yesterday', 'Yesterday') : pick(`${name}说过 ${all.length} 句，没有回答。`, `${name}: ${plural(all.length, 'request')}, no answer.`),
      last ? pick(`最后一个：${flat(last).slice(0, 80)}`, `The last one: ${flat(last).slice(0, 140)}`) : '',
    ].join(pick('', ' ')).trim(),
    page: () => ({ title: name, items: rows.map((e) => ({ label: flat(e), detail: `${e.project === project ? '' : `${e.project} `}${when(e.at)}`, run: () => read(e) })) }),
  };
}
