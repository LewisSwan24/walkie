// "把交周报的提醒改到下周二上午十点", "把开会的提醒推迟半小时", "move the reminder to call to Friday at three": another time for a reminder there is.
// And "明天有什么提醒", "取消周一的提醒": the reminders of one day.
import { minutesOf, nextTime } from './every.js';
import { partHour, timeIn, wait } from './when.js';

const MOVES = [
  /^(?:请|帮我)?(?:把|将)?(.*?)(?:的|那个|这个)?提醒\s*(?:改到|改成|挪到|移到|推迟到|推到|延到|延后到|提前到)\s*(.+)$/,
  /^(?:please )?(?:move|change|postpone|push(?: back)?|put off|reschedule) (?:the |my |that )?reminder(?: (?:to|about|for) (.+?))? (?:to|until|till) (.+)$/i,
  /^(?:please )?(?:move|change|postpone|push(?: back)?|put off|reschedule) (?:the |my |that )?(.+?) reminder (?:to|until|till) (.+)$/i,
];
const SHIFTS = [
  [/^(?:请|帮我)?(?:把|将)?(.*?)(?:的|那个|这个)?提醒\s*(?:推迟|延后|往后(?:推|挪)|晚)(?:一下)?\s*(.+)$/, 1],
  [/^(?:请|帮我)?(?:把|将)?(.*?)(?:的|那个|这个)?提醒\s*(?:提前|往前(?:提|挪)|早)\s*(.+)$/, -1],
  [/^(?:please )?(?:postpone|push(?: back)?|delay|put off) (?:the |my |that )?reminder(?: (?:to|about|for) (.+?))? (?:by|for) (.+)$/i, 1],
  [/^(?:please )?(?:postpone|push(?: back)?|delay|put off) (?:the |my |that )?(.+?) reminder (?:by|for) (.+)$/i, 1],
];

// {words, to} or {words, by: milliseconds}, or null for a sentence about something else. words: which reminder, '' when they did not say.
export function readMove(text) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '').replace(/(?:了|吧)$/u, '').trim();
  for (const p of MOVES) {
    const m = p.exec(said);
    if (m && whenIn(m[2])) return { words: (m[1] ?? '').trim(), to: m[2].trim() };
  }
  for (const [p, way] of SHIFTS) {
    const m = p.exec(said);
    const by = m ? wait(m[2]) : null;
    if (by) return { words: (m[1] ?? '').trim(), by: by * way };
  }
  return null;
}
const whenIn = (words) => timeIn(words, new Date(), new Date());

// The new time of reminder `r`, or null when it is past, or when the reminder comes back and only its hour can change.
export function movedTo(r, { to, by }, now) {
  const was = new Date(r.at);
  if (r.every !== undefined && minutesOf(r.every)) return null;
  if (by) {
    const at = new Date(was.getTime() + by);
    return at > now && (r.every === undefined || at.toDateString() === was.toDateString()) ? at : null;
  }
  const found = timeIn(to, was, now);
  if (!found || (found.dated && r.every !== undefined)) return null;
  if (r.every !== undefined) return nextTime(r.every, found.at, now);
  return found.at > now ? found.at : null;
}

const ON_DAY = [/^(.+?)(?:还)?(?:都)?(?:有)?(?:哪些|什么|几个)(?:提醒|安排|日程)$/, /^(?:看看|看一下)?(.+?)的(?:全部|所有)?提醒$/, /^(?:what |which |any |my )?reminders (?:do i have |are there |are set )?(?:for |on )?(.+)$/i, /^what(?:'s| is) on (?:for )?(tomorrow|the day after tomorrow|(?:next )?\w+day)$/i, /^what do i have (?:on |for )?(tomorrow|(?:next )?\w+day)$/i];
// The day whose reminders are asked for, or null.
export function readDayOf(text, now = new Date()) {
  const said = String(text ?? '').trim().replace(/[。.!！?？吗]+$/u, '');
  for (const p of ON_DAY) {
    const m = p.exec(said);
    const day = m && onlyDay(m[1], now);
    if (day) return day;
  }
  return null;
}
const WHEN_OF = [
  /^(?:什么时候|几点|哪天)(?:会|要)?(?:提醒我|叫我(?!妈|爸|们|的|家))(?:去)?(.+)$/,
  /^(.+?)的?提醒(?:是|在|定在)?(?:什么时候|几点|哪天)$/,
  /^(?:when|what time) (?:is|are) (?:the |my )?(.+?) reminders?(?: set for)?$/i,
  /^(?:when|what time) (?:do you|will you|are you going to) remind me (?:about |to |of )?(?:the |my )?(.+)$/i,
];
// "几点提醒我站会", "when is the standup reminder": what the reminder is about, or null.
export function readWhenOf(text) {
  const said = String(text ?? '').trim().replace(/[。.!！?？]+$/u, '').replace(/(?:的|呢|啊)$/u, '');
  for (const p of WHEN_OF) {
    const words = p.exec(said)?.[1].trim();
    if (words) return words;
  }
  return null;
}
// "明天", "这周五", "Friday": the day, when the words are a day and nothing else.
export function onlyDay(words, now = new Date()) {
  const w = String(words ?? '').trim();
  if (/^(?:今天|today)$/i.test(w)) return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const found = timeIn(w, now, now);
  return found?.dated && !found.timed && !partHour(w) && !found.rest ? found.day : null;
}
export const sameDay = (at, day) => new Date(at).toDateString() === day.toDateString();
