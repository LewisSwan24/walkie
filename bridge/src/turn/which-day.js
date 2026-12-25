// The day in a reminder: "1月2日上午十点", "下周一", "三天后上午九点", "on January 2 at 10 am", "next Monday". And the hour for one that has a day
// or a part of the day but no time: "明天提醒我交周报", "下午提醒我寄快递".
const ZH_DAY = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
const EN_DAY = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const EN_MONTH = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const N = '(\\d{1,2}|[一二三四五六七八九十]{1,3})';
const TH = '(\\d{1,2})(?:st|nd|rd|th)?';
const MONTH = `(${EN_MONTH.map((m) => `${m.slice(0, 3)}(?:${m.slice(3)})?`).join('|')})\\.?`;
// "3号" is a day, "3号楼" is not: what follows a day is a time, the reminder itself or nothing.
const THEN = '(?=\\s*(?:的|早上|上午|中午|下午|傍晚|晚上|凌晨|半夜|请|帮|提醒|叫|让|要|去|[,，。]|\\d|[一二两三四五六七八九十]+点|$|\\s))';

const date = (now, days) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
// The day `month` (0 to 11) `day` that comes next, today included; null when there is none within a year, such as 30 February.
function onDate(now, month, day, year = null) {
  for (const y of year === null ? [now.getFullYear(), now.getFullYear() + 1] : [year]) {
    const d = new Date(y, month, day);
    if (d.getMonth() === month && d.getDate() === day && d >= date(now, 0)) return d;
  }
  return null;
}
// The day of the month that comes next, in a month that has it.
function onDay(now, day, months = 0) {
  for (let i = months; i < months + 3; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, day);
    if (d.getDate() === day && d >= date(now, 0)) return d;
    if (months) return null;
  }
  return null;
}
// A week begins on Monday. weeks: null for the next such day there is, today included, 0 for this week, 1 for the one after it.
function weekday(now, wanted, weeks = null) {
  const today = now.getDay() || 7;
  if (weeks === null) return date(now, (wanted - today + 7) % 7);
  return date(now, wanted - today + weeks * 7);
}

// number: how a number is read (when.js). [pattern, (match, now, number) => day, or null when there is no such day]. The first that fits counts.
const DAYS = [
  [/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, (m, now) => onDate(now, Number(m[2]) - 1, Number(m[3]), Number(m[1]))],
  [new RegExp(`(今年|明年)?的?${N}月(?:份)?的?${N}[号日]`), (m, now, n) => onDate(now, n(m[2]) - 1, n(m[3]), m[1] === '明年' ? now.getFullYear() + 1 : null)],
  [new RegExp(`(下个?月)的?${N}[号日]${THEN}`), (m, now, n) => onDay(now, n(m[2]), 1)],
  [new RegExp(`(?:这个?月|本月)?的?${N}[号日]${THEN}`), (m, now, n) => onDay(now, n(m[1]))],
  [/(下下|下|这|本)个?(?:周|星期|礼拜)([一二三四五六日天])/, (m, now) => weekday(now, ZH_DAY[m[2]], { 下下: 2, 下: 1 }[m[1]] ?? 0)],
  [/(?:周|星期|礼拜)([一二三四五六日天])/, (m, now) => weekday(now, ZH_DAY[m[1]])],
  [/大后天/, (m, now) => date(now, 3)],
  [/后天/, (m, now) => date(now, 2)],
  [/明(?:天|日|儿)/, (m, now) => date(now, 1)],
  [new RegExp(`${N}天(?:之后|以后|后)`), (m, now, n) => date(now, n(m[1]))],
  [new RegExp(`\\b(?:on )?${MONTH} (?:the )?${TH}\\b`, 'i'), (m, now) => onDate(now, EN_MONTH.findIndex((x) => x.startsWith(m[1].slice(0, 3).toLowerCase())), Number(m[2]))],
  [new RegExp(`\\b(?:on )?(?:the )?${TH} (?:of )?${MONTH}(?![a-z])`, 'i'), (m, now) => onDate(now, EN_MONTH.findIndex((x) => x.startsWith(m[2].slice(0, 3).toLowerCase())), Number(m[1]))],
  [/\bon the (\d{1,2})(?:st|nd|rd|th)\b/i, (m, now) => onDay(now, Number(m[1]))],
  [new RegExp(`\\b(next|this|on)? ?(${EN_DAY.join('|')})\\b`, 'i'), (m, now) => weekday(now, EN_DAY.indexOf(m[2].toLowerCase()) + 1, /next/i.test(m[1] ?? '') ? 1 : null)],
  [/\b(?:on )?the day after tomorrow\b/i, (m, now) => date(now, 2)],
  [/\bin (\d{1,2}|two|three|four|five|six|seven|ten) days\b/i, (m, now, n) => date(now, n(m[1]))],
  [/\btomorrow\b/i, (m, now) => date(now, 1)],
];

const WEEKLY = /^(?:周|星期|礼拜)|^(?:on )?\w+day$/i; // "周五", and not "这周五" or "next Friday"

// {day, said, weekly}: midnight of the day, and the words that named it; or null when none is named. A day that is past, or that does not exist, is null.
// weekly: a day of the week and no more, so that the next one will do when it is too late for today's.
export function whichDay(text, now, number) {
  for (const [pattern, of] of DAYS) {
    const m = pattern.exec(text);
    if (!m) continue;
    const day = of(m, now, number);
    return { day: day && day >= date(now, 0) ? day : null, said: m[0], weekly: WEEKLY.test(m[0].trim()) };
  }
  return null;
}

const PARTS = [
  [/(?:今天)?(?:早上|上午|清早|一早)|明早/, 9], [/(?:今天)?中午/, 12], [/(?:今天)?下午/, 15], [/(?:今天)?傍晚/, 18], [/(?:今天)?晚上|今晚|明晚/, 20],
  [/\b(?:in the |this )?morning\b/i, 9], [/\bat noon\b/i, 12], [/\b(?:in the |this )?afternoon\b/i, 15], [/\b(?:in the |this )?evening\b|\btonight\b/i, 20],
];
// {hour, said} of a part of the day, or null.
export function partOfDay(text) {
  for (const [pattern, hour] of PARTS) {
    const m = pattern.exec(text);
    if (m) return { hour, said: m[0] };
  }
  return null;
}
