// Reminders that come back: "每天早上九点", "每个工作日", "每周一", "every day at nine", "every Monday at ten". What is kept is 'day',
// 'weekday' (Monday to Friday), the number of a day of the week (0 for Sunday), 'month-15' for a day of the month, or 'each-120' for every so
// many minutes.
import { pick, plural } from '../i18n.js';
import { number } from './when.js';

const LEAST = 5; // minutes
const MOST = 24 * 60;
const NUM = '(\\d+(?:\\.\\d+)?|[一二两三四五六七八九十]+)';
const each = (minutes) => (minutes >= LEAST && minutes <= MOST ? `each-${Math.round(minutes)}` : null);
const month = (day) => (Number.isInteger(day) && day >= 1 && day <= 31 ? `month-${day}` : null);

const ZH = { 日: 0, 天: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6 };
const EN = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const HOW = [
  [new RegExp(`每(?:隔)?(?:${NUM}个?)?半个?(?:小时|钟头)`), (m) => each(((m[1] ? number(m[1]) : 0) + 0.5) * 60)],
  [new RegExp(`每(?:隔)?${NUM}个半(?:小时|钟头)`), (m) => each((number(m[1]) + 0.5) * 60)],
  [new RegExp(`每(?:隔)?(?:${NUM})?个?(?:小时|钟头)`), (m) => each((m[1] ? number(m[1]) : 1) * 60)],
  [new RegExp(`每(?:隔)?${NUM}分钟?`), (m) => each(number(m[1]))],
  [/\bevery half(?: an)? hour\b/i, () => 'each-30'],
  [/\bevery (?:([a-z-]+|\d+) )?(hours?|minutes?)\b|\bhourly\b/i, (m) => each((m[1] ? number(m[1]) : 1) * (/^minute/i.test(m[2] ?? '') ? 1 : 60))],
  [new RegExp(`每(?:个)?月的?${NUM}[号日]的?`), (m) => month(number(m[1]))],
  [/\b(?:every month|monthly) on the (\d{1,2})(?:st|nd|rd|th)?\b|\bon the (\d{1,2})(?:st|nd|rd|th)? of (?:every|each) month\b/i, (m) => month(Number(m[1] ?? m[2]))],
  [/每(?:个|天的)?工作日|周一到周五(?:每天)?的?/, () => 'weekday'],
  [/每(?:个)?(?:周|星期|礼拜)([一二三四五六日天])的?/, (m) => ZH[m[1]]],
  [/每(?:一)?天的?|天天/, () => 'day'],
  [/\bevery (?:weekday|working day|workday)\b/i, () => 'weekday'],
  [new RegExp(`\\bevery (${EN.join('|')})\\b`, 'i'), (m) => EN.indexOf(m[1].toLowerCase())],
  [/\b(?:every ?day|daily)\b/i, () => 'day'],
];

export const isEvery = (v) => v === 'day' || v === 'weekday' || (Number.isInteger(v) && v >= 0 && v <= 6) || minutesOf(v) !== null || dayOf(v) !== null;

// The minutes of 'each-120' and the day of 'month-15', or null.
export function minutesOf(every) {
  const n = Number(/^each-(\d{1,4})$/.exec(every)?.[1] ?? NaN);
  return n >= LEAST && n <= MOST ? n : null;
}
function dayOf(every) {
  const n = Number(/^month-(\d{1,2})$/.exec(every)?.[1] ?? NaN);
  return n >= 1 && n <= 31 ? n : null;
}

// {every, rest}: how often, or null, and the words without that part.
export function readEvery(text) {
  const said = text.replace(/\bevery (morning|evening|night)\s+(at\s+\d{1,2}(?::\d{2})?|at\s+[a-z]+)(?!\s*[ap]\.?m)/i, (_, part, at) => `every day ${at} ${/morning/i.test(part) ? 'am' : 'pm'}`).replace(/每(早|晚)/, '每天$1上');
  for (const [pattern, every] of HOW) {
    const m = pattern.exec(said);
    const often = m ? every(m) : null;
    if (often !== null) return { every: often, rest: said.replace(m[0], ' ') };
  }
  return { every: null, rest: text };
}

const fits = (every, at) => every === 'day' || (every === 'weekday' ? at.getDay() >= 1 && at.getDay() <= 5 : at.getDay() === every);

// The first time from `at` on that is on one of its days, at the same time of day.
function onItsDay(every, at) {
  let t = at;
  for (let i = 0; i < 7 && !fits(every, t); i++) t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, t.getHours(), t.getMinutes());
  return t;
}

// The next time after `now`.
export function nextTime(every, at, now) {
  const minutes = minutesOf(every);
  if (minutes) {
    const step = minutes * 60_000;
    return new Date(at > now ? at : at.getTime() + (Math.floor((now - at) / step) + 1) * step);
  }
  const day = dayOf(every);
  if (day) {
    // The 31st of a shorter month is its last day.
    const inMonth = (n) => new Date(now.getFullYear(), now.getMonth() + n, Math.min(day, new Date(now.getFullYear(), now.getMonth() + n + 1, 0).getDate()), at.getHours(), at.getMinutes());
    return inMonth(0) > now ? inMonth(0) : inMonth(1);
  }
  const past = new Date(now.getFullYear(), now.getMonth(), now.getDate(), at.getHours(), at.getMinutes());
  return onItsDay(every, past > now ? past : new Date(past.getFullYear(), past.getMonth(), past.getDate() + 1, past.getHours(), past.getMinutes()));
}

export function everyText(every) {
  if (every === 'day') return pick('每天', 'every day');
  if (every === 'weekday') return pick('工作日', 'on weekdays');
  const minutes = minutesOf(every);
  if (minutes === 60) return pick('每小时', 'every hour');
  if (minutes) return minutes % 60 ? pick(`每 ${minutes} 分钟`, `every ${minutes} minutes`) : pick(`每 ${minutes / 60} 小时`, `every ${minutes / 60} hours`);
  const day = dayOf(every);
  if (day) return pick(`每月 ${day} 号`, `on day ${day} of every month`);
  return pick(`每周${'日一二三四五六'[every]}`, `every ${EN[every][0].toUpperCase()}${EN[every].slice(1)}`);
}
