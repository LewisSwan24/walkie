// When a spoken reminder is for: "十分钟后提醒我看测试", "明天下午三点半提醒我", "remind me in half an hour to check the build". Read here
// and not by a model, so that the same words always mean the same time. What it does not understand it says so, and they are asked again.
import { minutesOf, nextTime, readEvery } from './every.js';
import { partOfDay, whichDay } from './which-day.js';

const DIGITS = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, fifty: 50, sixty: 60 };
const NUM = '(?:\\d+(?:\\.\\d+)?|[零〇一二两三四五六七八九十百]+)';
const EN_NUM = `(?:\\d+(?:\\.\\d+)?|${Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|')})`;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// 三十五 as 35, 两 as 2, 12 as 12.
export function number(text) {
  if (/^\d/.test(text)) return Number(text);
  const lower = text.toLowerCase();
  if (Object.hasOwn(WORDS, lower)) return WORDS[lower];
  let total = 0;
  let digit = null;
  for (const c of text) {
    if (c === '百') total += (digit ?? 1) * 100;
    else if (c === '十') total += (digit ?? 1) * 10;
    else {
      digit = DIGITS[c] ?? NaN;
      continue;
    }
    digit = null;
  }
  return total + (digit ?? 0);
}

const UNIT = [[/^(?:秒钟?|sec|seconds?)$/i, 1000], [/^(?:分钟?|mins?|minutes?)$/i, MINUTE], [/^(?:小时|钟头|hours?|hrs?)$/i, HOUR], [/^(?:天|days?)$/i, DAY]];
const unit = (text) => UNIT.find(([p]) => p.test(text))?.[1] ?? NaN;

const AFTER = [
  [/([一三])刻钟(?:之后|以后|后)/, (m) => (m[1] === '三' ? 45 : 15) * MINUTE],
  [new RegExp(`(${NUM})个半(小时|钟头)(?:之后|以后|后)`), (m) => (number(m[1]) + 0.5) * HOUR],
  [/半个?(?:小时|钟头)(?:之后|以后|后)/, () => 30 * MINUTE],
  [new RegExp(`(${NUM})(?:个)?(小时|钟头)(?:零)?(${NUM})分钟?(?:之后|以后|后)`), (m) => number(m[1]) * HOUR + number(m[3]) * MINUTE],
  [new RegExp(`(${NUM})(?:个)?(秒钟?|分钟?|小时|钟头|天)(?:之后|以后|后)`), (m) => number(m[1]) * unit(m[2])],
  [new RegExp(`\\bin (${EN_NUM}) hours?(?: and)? (${EN_NUM}) min(?:ute)?s?\\b`, 'i'), (m) => number(m[1]) * HOUR + number(m[2]) * MINUTE],
  [new RegExp(`\\bin (${EN_NUM}) and a half hours\\b`, 'i'), (m) => (number(m[1]) + 0.5) * HOUR],
  [/\bin half an hour\b/i, () => 30 * MINUTE],
  [/\bin (?:a|an|one) (?:hour and a half|and a half hours?)\b/i, () => 90 * MINUTE],
  [new RegExp(`\\bin (${EN_NUM})(?: more)? (seconds?|minutes?|mins?|hours?|hrs?|days?)\\b`, 'i'), (m) => number(m[1]) * unit(m[2])],
];

const CLOCK = new RegExp(`(今天|今晚|明天|明早|明晚|后天)?的?(凌晨|清晨|早上|上午|中午|下午|傍晚|晚上|半夜|夜里)?(${NUM})(?:点钟?|时|[:：])(半|一刻|三刻|${NUM})?分?`);
const EN_CLOCK = /\b(?:(today|tonight|tomorrow)\s+)?at\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|o'clock)?(?:\s+(today|tonight|tomorrow))?/i;

const EN_BARE = /\b()(\d{1,2})(?::(\d{2}))?\s*(a\.?m\b\.?|p\.?m\b\.?)/i; // "tomorrow 9am"

// night: twelve is midnight, the one that ends this day. noon: a bare twelve is the middle of the day, whatever the time is now.
function clockTime(now, { hour, minute, days, half, night = false, noon = false }) {
  if (!(hour >= 0 && hour <= 24 && minute >= 0 && minute < 60)) return null;
  const at = (h, d) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, h, minute);
  let h = hour === 24 ? 0 : hour;
  if (night && h === 12) return at(24, days);
  if (noon && !half && h === 12) return at(12, days) > now ? at(12, days) : at(12, days + 1);
  if (half === 'pm' && h < 12) h += 12;
  if (half === 'am' && h === 12) h = 0;
  if (half || h > 12 || days > 0) {
    const t = at(h, days);
    return t > now || days > 0 ? t : at(h, days + 1); // that time has gone by: the next day's
  }
  // "三点" alone: the next three o'clock there is.
  return [at(h, 0), at(h + 12, 0), at(h, 1)].find((t) => t > now);
}

// {at, said}: a time of day in the text. bareNoon: see clockTime.
function clockIn(text, now, { bareNoon = false } = {}) {
  const en = EN_CLOCK.exec(text) ?? EN_BARE.exec(text);
  if (en) {
    const day = (en[1] || en[5] || '').toLowerCase();
    const half = /^p/i.test(en[4] ?? '') || day === 'tonight' ? 'pm' : /^a/i.test(en[4] ?? '') ? 'am' : null;
    const at = clockTime(now, { hour: number(en[2]), minute: Number(en[3] ?? 0), days: day === 'tomorrow' ? 1 : 0, half, night: day === 'tonight', noon: bareNoon });
    if (at) return { at, said: en[0] };
  }
  const zh = CLOCK.exec(text);
  if (zh) {
    const [said, day = '', part = '', h, more = ''] = zh;
    const minute = more === '' ? 0 : more === '半' ? 30 : more === '一刻' ? 15 : more === '三刻' ? 45 : number(more);
    const small = /半夜|夜里/.test(part) && number(h) < 6;
    const late = /下午|傍晚|晚上|半夜|夜里/.test(part) || (/晚/.test(day) && !part);
    const early = small || /凌晨|清晨|早上|上午/.test(part) || day === '明早';
    const night = (/晚上|半夜|夜里/.test(part) || /晚/.test(day)) && !small;
    const at = clockTime(now, { hour: number(h), minute, days: day.startsWith('明') ? 1 : day === '后天' ? 2 : 0, half: early ? 'am' : late ? 'pm' : part === '中午' ? (number(h) < 11 ? 'pm' : null) : null, night, noon: bareNoon || part === '中午' });
    if (at) return { at, said };
  }
  return null;
}

function spoken(text, now, options) {
  for (const [pattern, ms] of AFTER) {
    const m = pattern.exec(text);
    const wait = m ? ms(m) : NaN;
    if (wait > 0 && wait <= 366 * DAY) return { at: new Date(now.getTime() + wait), said: m[0] };
  }
  return clockIn(text, now, options);
}

// Noon and midnight as a time of the clock. Midnight ends the day that is named with it.
const twelve = (text) => text.replace(/\bat noon\b/i, 'at 12 pm').replace(/\bat midnight\b/i, 'tonight at 12');

const HUSH = [
  [/^(?:请|帮我|我)?(?:(?:要|在|去)?开会(?:了)?[\s,，]*)?(?:先)?(?:安静|静音|别出声|不要出声|别吵(?:我)?|勿扰)\s*(?:一会儿)?[\s,，]*到(.+)$/, (m) => m[1]],
  [/^(?:请|帮我|我)?(?:(?:要|在|去)?开会(?:了)?[\s,，]*)?(?:先)?(?:安静|静音|别出声|不要出声|别吵(?:我)?|勿扰)\s*(.+)$/, (m) => `${m[1]}后`],
  [/^(?:please )?(?:be |stay |keep )?(?:quiet|mute|silent|silence|do not disturb)\s+until\s+(.+)$/i, (m) => `at ${m[1]}`],
  [/^(?:please )?(?:be |stay |keep )?(?:quiet|mute|silent|silence|do not disturb)\s+for\s+(.+)$/i, (m) => `in ${m[1]}`],
];

// A meeting without a time: an hour, unless they say before that it is over (meeting_over).
const MEETING = /^(?:我)?(?:现在)?(?:在|去|要去|要|正在|准备)?开会(?:了|呢|中|去了)?(?:[\s，,]*(?:先)?(?:别|不要)(?:再)?(?:吵|打扰|烦|叫)我)?$|^(?:i(?:'m| am) (?:in|going (?:in)?to) a meeting|(?:in )?a meeting|meeting (?:now|time|starts))$/i;

// For what is left of today.
const TODAY = /^(?:今天|今晚|今天晚上)(?:都)?(?:先)?(?:安静|静音|别出声|不要出声|(?:别|不要)(?:再)?(?:吵|打扰|烦)我?|勿扰)(?:了|吧|点)*$|^(?:please )?(?:be |stay |keep )?(?:quiet|mute|silent|do not disturb)(?: me)? (?:for (?:the rest of )?(?:the day|today)|today|tonight)$/i;

// When the quiet of "安静一小时" or "be quiet until 3 pm" ends, or null.
export function readHush(text, now = new Date()) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '');
  if (MEETING.test(said)) return new Date(now.getTime() + 3_600_000);
  if (TODAY.test(said)) return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  for (const [p, time] of HUSH) {
    const m = p.exec(said);
    if (!m) continue;
    const words = twelve(time(m));
    const day = p.source.includes('到(.+)') || /until/.test(p.source) ? timeIn(m[1], now, now) : null; // "明早", "tomorrow morning"
    if (day && !day.timed && !day.rest && partHour(m[1]) !== null && day.at > now && day.at - now <= DAY) return day.at;
    const found = spoken(words, now);
    // Nothing else may stand beside the time, and it is no longer than a day.
    if (found && !words.replace(found.said, '').replace(/[\s后]/g, '') && found.at - now <= DAY) return found.at;
  }
  return null;
}

// "定个明天七点的闹钟", "set an alarm for seven": a reminder that says nothing but that it is time.
const ALARM = [/^(?:请|帮我|给我)*(?:再)?(?:定|设|订|上|开|加)?(?:一个|个|一)?\s*(.{2,}?)(?:的)?\s*闹(?:钟|铃)[。.!！]?$/u, /^(?:please )?(?:(?:set|add|make|give me) )?(?:an? |the |my )?alarm (?:for|at|in) (.+?)[.!]?$/i];
export function alarm(text) {
  const said = String(text ?? '').trim();
  const zh = ALARM[0].exec(said);
  if (zh && !/取消|删|关|去掉|改/.test(zh[1])) return `${zh[1]}提醒我闹钟`;
  const en = ALARM[1].exec(said);
  if (!en) return null;
  const when = /\balarm in /i.test(said) ? `in ${en[1]}` : /^(?:tomorrow|today|tonight|on |every |at |noon|midnight)/i.test(en[1]) ? en[1] : `at ${en[1]}`;
  return `remind me ${when} alarm`;
}

export const ASKS_REMINDER = { test: (text) => ASKS.test(text) || AHEAD.test(text) || Boolean(alarm(text)) };
const ASKS = /提醒(?:我|一下)|叫我一声|(?:后|点|半|刻|分|时|早|晚|上|天|号)[，,]?\s*叫(?:醒)?我(?!妈|爸|们|的|家)|\bwake me\b|(?:后|点|半|刻|分|时)[，,]?\s*(?:让|叫)\s*claude|\bremind me\b|\b(?:have|ask|tell|let) claude\b/i;

const FOR_CLAUDE = /^(?:请|帮我|记得)?(?:让|叫|要)\s*claude\s*(?:去|来|再)?\s*|^(?:have|ask|tell|let|get) claude(?: to)?\s+/i;

// What Claude is to do, when that is what the reminder is about: "让 Claude 跑一下测试". Null for one that is only to be told.
export function forClaude(about) {
  const text = String(about ?? '').trim();
  const rest = text.replace(FOR_CLAUDE, '');
  return rest !== text && rest.trim() ? rest.trim() : null;
}

const TIMER = [
  /^(?:我)?(?:先|去|要)?休息\s*(.+?)$/, // "休息五分钟"
  /^(?:i(?:'ll| will) )?(?:take|have) a (.+?) break$/i,
  /^(?:请|帮我|给我)*(?:再)?(?:倒?计时|定时|倒数|(?:设|定|开|来)(?:个|一个)?(?:倒计时|计时器|定时器))器?[\s,，]*(.+?)$/,
  /^(?:请|帮我|给我)*(?:(?:设|定|开|来)(?:个|一个)?)?(.+?)(?:的)?(?:倒计时|计时器?|定时器?)$/,
  /^(?:please )?(?:(?:set|start) )?(?:a |the )?timer (?:for |of )?(.+?)$/i,
  /^(?:please )?(?:(?:set|start) )?(?:an? )?(.+?)[ -]timer$/i,
];
// The whole of the words as a length of time, in milliseconds, or null.
function length(words) {
  const w = words.trim().replace(/-(?=min|hour)/i, ' ').replace(/^(?:an? )?half(?:[ -]an?)?[ -]hour$/i, 'half an hour');
  const said = /[a-z]/i.test(w) ? `in ${w}` : `${w}后`;
  const start = new Date(0);
  const at = spoken(said, start);
  return at && at.said === said ? at.at.getTime() - start.getTime() : null;
}
const NO_TIMER = /^(?:取消|停止|关掉)(?:倒?计时器?|定时器?)[。.!！]?$|^(?:stop|cancel) the timer[.!]?$/i;

// The minutes of "计时二十五分钟" or "set a timer for 25 minutes", 0 to stop it, or null when it is neither.
// "开始秒表", "秒表停一下", "清掉秒表": 1, 2 or 0 as the S3 takes it, or null. Only when that is all they say.
export function parseStopwatch(text) {
  const t = String(text ?? '').trim().toLowerCase().replace(/[。.!！?？,，\s]+/g, ' ').trim();
  if (Array.from(t).length > 28 || !/秒表|stop ?watch/.test(t)) return null;
  const rest = t.replace(/秒表|stop ?watch/, ' ').replace(/\b(?:the|a|please|my)\b|请|把|一下|了|吧|帮我/g, ' ').replace(/\s+/g, '');
  if (/^(?:清零|清掉|清除|关掉|关闭|关|取消|归零|去掉|reset|clear|turnoff|cancel)$/.test(rest)) return 0;
  if (/^(?:停|暂停|停住|停下|停止|stop|pause|hold)$/.test(rest)) return 2;
  return /^(?:|开始|打开|开|启动|继续|开个|开始一个|start|begin|resume|continue)$/.test(rest) ? 1 : null;
}

// A timer all the same, but for less than a minute or more than four hours: they are told what it can do.
// "计时还剩多久", "how long is left on the timer".
const LEFT = [
  /^(?:倒计时|计时器?|定时器?)(?:还)?(?:剩|有|要)(?:下)?(?:多久|多长时间|几分钟|多少时间|多少分钟|多少)$/,
  /^(?:how (?:long|much(?: time)?)|how many minutes) (?:is|are|does|do i have)?\s*(?:left )?(?:on|does|has) (?:the |my )?timer(?: have)?(?: left)?$/i,
  /^(?:how long|how much time) (?:does )?(?:the |my )?timer (?:has|have|has got)(?: left)?$/i,
  /^(?:check|show)(?: me)? (?:the |my )?timer$/i,
];
// "再加五分钟", "five more minutes": how many are to be added to what is running, or null.
const ADDS = [/^(?:再|多)?(?:加|多加|延长|再来)\s*(.+?分钟|半小时|.+?小时)(?:吧)?$/, /^(?:计时器?|倒计时|定时器?)(?:再|多)?(?:加|延长)\s*(.+?分钟|半小时|.+?小时)$/, /^(?:add |give me )?(.+?) more min(?:ute)?s?$/i, /^(?:add|extend(?: it)? by) (.+? min(?:ute)?s?)(?: to the timer)?$/i];
export function addsTime(text) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '');
  const words = ADDS.map((p) => p.exec(said)?.[1]).find(Boolean);
  if (!words) return null;
  const ms = length(/[a-z]/i.test(words) && !/min/i.test(words) ? `${words} minutes` : words);
  return ms >= 60_000 && ms <= 4 * 3_600_000 ? Math.round(ms / 60_000) : null;
}
export const asksTimer = (text) => LEFT.some((p) => p.test(String(text ?? '').trim().replace(/[。.!！?？]+$/u, '')));
export const wrongTimer = (text) => parseTimer(text) === null && timed(text) !== null;
function timed(text) {
  const words = String(text ?? '').trim().replace(/[。.!！]+$/u, '');
  return TIMER.map((p) => p.exec(words)).map((m) => m && length(m[1])).find(Boolean) ?? null;
}

export function parseTimer(text) {
  const said = String(text ?? '').trim();
  if (NO_TIMER.test(said)) return 0;
  const ms = timed(said) ?? 0;
  const minutes = ms < MINUTE ? NaN : Math.round(ms / MINUTE);
  return minutes >= 1 && minutes <= 240 ? minutes : null;
}

const REMIND = /(?:请|麻烦|帮我|记得|到时候)*(?:提醒(?:我|一下)+|叫我一声|叫我$|叫醒我)(?:要|去)?|\b(?:please )?wake me(?: up)?\b|\b(?:please )?remind me(?: to| that| about)?\b/gi;
const SOON = /(?<=^|提醒我|提醒一下)(?:过|等|待)一?会儿?(?:之后|以后|后|再)?|\b(?:in a (?:bit|while|moment|minute|few minutes)|later|soon)\b/i;
const MORNING = 9; // the hour of a day that was named without one

// Without a time of the clock the sentence has to be a reminder and nothing else: "每天提醒我喝水", and not "做一个每天提醒我喝水的网页".
const ASKED = /^[\s,，的]*(?:(?:请|麻烦|帮我|记得|到时候|please|can you|could you)\s*)*(?:提醒(?:我|一下)|叫醒我|叫我(?!妈|爸|们|的|家)|remind me\b|wake me\b)/i;
// Or work for Claude at a time that can only be ahead: "明天早上让 Claude 跑一下测试", "have Claude run the tests tomorrow".
const AHEAD = /^(?:明天|明早|明晚|今晚|大?后天|下{1,2}个?(?:周|星期|礼拜)[一二三四五六日天]|下个?月.{1,3}[号日]|.{1,3}天后)(?:早上|上午|中午|下午|傍晚|晚上)?[\s,，]*(?:就|再)?(?:让|叫)\s*claude|^(?:请|帮我)?(?:让|叫)\s*claude\s*在?(?:明天|明早|明晚|今晚|大?后天|下{1,2}个?(?:周|星期|礼拜)[一二三四五六日天])|\b(?:have|let) claude\b.*\b(?:tomorrow|tonight|next \w+day)(?: morning| afternoon| evening)?$|^(?:tomorrow|tonight|next \w+day)(?: morning| afternoon| evening)?,? (?:have|let) claude\b/i;

// Whether a day belongs to the time and not to what the reminder is about: "提醒我三点取消明天的会议" is for today.
function placed(text, day, clock) {
  const at = text.indexOf(day);
  const before = text.slice(0, at).trimEnd();
  const after = text.slice(at + day.length).trimStart();
  if (!before || /(?:提醒(?:我|一下)|叫我一声|请|麻烦|帮我|记得|remind me|please)$/i.test(before)) return true;
  if (clock && (before.endsWith(clock.trim()) || after.replace(/^(?:的|at\s)\s*/i, '').startsWith(clock.trim().replace(/^at\s+/i, '')))) return true;
  return /[a-z]/i.test(day) && /^(?:(?:in the )?(?:morning|afternoon|evening))?[.!]?$/i.test(after); // "remind me to send the report tomorrow"
}

// A time that comes once: {at, said: [the words that were it]}, or null.
function once(text, now) {
  const wait = AFTER.map(([p]) => p.exec(text)).find(Boolean);
  const byDays = /天|days?/i.test(wait?.[0] ?? '');
  if (wait && !byDays) return found(spoken(text, now));
  const on = whichDay(text, now, number);
  const early = on?.day ? new Date(on.day.getFullYear(), on.day.getMonth(), on.day.getDate(), 6, 59) : now; // a bare "three" is the afternoon's
  const rest = on ? text.replace(on.said, ' ') : text;
  const clock = on ? clockIn(rest, early, { bareNoon: true }) : null;
  if (on && placed(text, on.said, clock?.said)) {
    if (!on.day) return null; // there is no such day, or it is past: they are asked again
    if (!clock && byDays) return found(spoken(text, now)); // "三天后提醒我": at this time of day
    const part = clock ? null : partOfDay(rest.split(/提醒|叫我一声/)[0]) ?? partOfDay(/(?:提醒我|remind me)\s*(.{0,14})/i.exec(rest)?.[1].match(/^(?:早上|上午|中午|下午|傍晚|晚上|(?:in the )?(?:morning|afternoon|evening)|at noon)/i)?.[0] ?? '');
    if (!clock && !ASKED.test(part ? rest.replace(part.said, ' ') : rest) && !AHEAD.test(text)) return null;
    const last = clock && clock.at.getHours() === 0 && /晚|夜|tonight/i.test(clock.said) ? 1 : 0; // twelve at night
    const at = new Date(early.getFullYear(), early.getMonth(), early.getDate() + last, clock ? clock.at.getHours() : (part?.hour ?? MORNING), clock ? clock.at.getMinutes() : 0);
    if (at <= now && on.weekly) at.setDate(at.getDate() + 7);
    return at > now ? { at, said: [on.said, clock?.said ?? part?.said ?? ''] } : null;
  }
  const time = found(spoken(text, now, { bareNoon: true }));
  if (time) return time;
  // "待会儿提醒我看测试", "remind me in a bit": ten minutes.
  const soon = SOON.exec(text)?.[0];
  if (soon && ASKED.test(text.replace(soon, ' '))) return { at: new Date(now.getTime() + 10 * MINUTE), said: [soon] };
  // "下午提醒我寄快递": the part of the day stands before what is asked. After it, it may belong to what the reminder says.
  const head = /^(.*?)(?:提醒|叫醒我|叫我|(?:让|叫)\s*claude)/i.exec(text)?.[1];
  const next = /(?:提醒(?:我|一下)|叫我一声)\s*((?:今天)?(?:早上|上午|中午|下午|傍晚|晚上)|今晚|明早)/.exec(text)?.[1]; // "提醒我下午寄快递", and not "提醒我买早上喝的牛奶"
  const part = partOfDay(next ?? head ?? /\b(?:tonight|this (?:morning|afternoon|evening))\b/i.exec(text)?.[0] ?? '');
  if (!part || (!ASKED.test(text.replace(part.said, ' ').replace(/^\s*今天/, ' ')) && !AHEAD.test(text))) return null;
  const at = [0, 1].map((d) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, part.hour)).find((t) => t > now);
  return { at, said: [part.said] };
}
const found = (r) => r && { at: r.at, said: [r.said] };

// A reminder for a day that is past or that no month has: it is one all the same, and they are asked for another day.
export function noSuchDay(text, now = new Date()) {
  const said = twelve(String(text ?? '').trim());
  if (parseReminder(said, now)) return false;
  const on = whichDay(said, now, number);
  const time = on && clockIn(said.replace(on.said, ' '), now)?.said;
  return Boolean(on && placed(said, on.said, time) && ASKED.test(said.replace(on.said, ' ').replace(time ?? '', ' ')));
}

// For a reminder that moves (move-reminder.js). "一小时", "half an hour" in milliseconds, or null.
export function wait(words) {
  const w = String(words).trim();
  const start = new Date(0);
  const at = spoken(/[a-z]/i.test(w) ? `in ${w}` : `${w}后`, start)?.at;
  return at ? at.getTime() - start.getTime() : null;
}
export const partHour = (words) => partOfDay(words)?.hour ?? null;

// The time that words like "下周二上午十点" are, for something that was at `was`: a day alone keeps its hour, an hour alone keeps its day. dated and
// timed: what the words said; rest: what is left of them. Null when they hold no time at all, or a day there is not.
export function timeIn(words, was, now) {
  const said = twelve(String(words).trim()).replace(/明早(?:上)?/, '明天早上').replace(/([今明])晚(?:上)?/, '$1天晚上');
  const on = whichDay(said, now, number);
  if (on && !on.day) return null;
  const rest = on ? said.replace(on.said, ' ') : said.replace(/今天|\btoday\b/i, ' ');
  const base = on?.day ?? (rest === said ? was : now);
  const early = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 6, 59);
  const clock = clockIn(rest, early, { bareNoon: true }) ?? clockIn(`at ${rest.trim()}`, early, { bareNoon: true });
  const part = clock ? null : partOfDay(rest);
  if (!on && !clock && !part) return null;
  const last = clock && clock.at.getHours() === 0 && /晚|夜|tonight/i.test(clock.said) ? 1 : 0;
  const [h, m] = clock ? [clock.at.getHours(), clock.at.getMinutes()] : part ? [part.hour, 0] : [was.getHours(), was.getMinutes()];
  const at = new Date(base.getFullYear(), base.getMonth(), base.getDate() + last, h, m);
  if (at <= now && on?.weekly) at.setDate(at.getDate() + 7);
  return { at, day: on?.day ?? base, dated: Boolean(on), timed: Boolean(clock), rest: rest.replace(clock?.said ?? part?.said ?? '', ' ').trim() };
}

// {at, about, every} or null when no time is in it; `every` is null for one that comes once (every.js).
export function parseReminder(text, now = new Date()) {
  const words = twelve(alarm(text) ?? String(text ?? '').trim());
  const { every, rest: said } = readEvery(words);
  // For one that comes back, a bare "three" is the afternoon's and a bare "nine" the morning's, whatever the time is now.
  // "每两小时提醒我喝水" has no time of day: the first is one wait from now. "每月1号提醒我交房租" has none either: in the morning.
  const wait = minutesOf(every);
  const morning = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 6, 59);
  const part = every !== null && !wait ? partOfDay(said.split(/提醒|叫我一声/)[0]) : null;
  const time = wait
    ? { at: new Date(now.getTime() + wait * 60_000), said: [] }
    : every === null
      ? once(said, now)
      : (found(spoken(said, morning, { bareNoon: true })) ?? (ASKED.test(part ? said.replace(part.said, ' ') : said) ? { at: new Date(now.getFullYear(), now.getMonth(), now.getDate(), part?.hour ?? MORNING), said: [part?.said ?? ''] } : null));
  if (!time) return null;
  const about = time.said
    .reduce((left, w) => (w ? left.replace(w, ' ') : left), said)
    .replace(/\s+/g, ' ')
    .replace(REMIND, ' ')
    .replace(/^\s*叫我(?!妈|爸|们|的|家)(?:去)?/, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^(?:[\s,，。.、:：]|的|(?:on|at|to)\s)+|[\s,，。.、:：]+$/g, '');
  return { at: every === null ? time.at : nextTime(every, time.at, now), about, every };
}
