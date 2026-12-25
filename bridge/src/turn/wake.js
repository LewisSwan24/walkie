// An alarm, or "叫我起床", is there to wake somebody: it rings whatever the hour, quiet hours too, and again every few seconds until they press a key that says so or a
// minute has gone by. Other reminders keep to the quiet hours.
import { number } from './when.js';

const EVERY_MS = 3000;
const TIMES = 20;
const WAKE = /^(?:闹钟|闹铃|alarm)$|起床|叫醒|醒醒|\bwake up\b|\bget up\b/i;

export const isWake = (about) => WAKE.test(String(about ?? '').trim());

// "再睡十分钟", "snooze", "稍后提醒": {minutes} until the last reminder comes again, or null.
const NUM = '([\\d零一二两三四五六七八九十]+)';
const WORDS = { five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
const LATER = [
  new RegExp(`^(?:让我)?(?:再睡|再躺|再等|过)(?:一会儿?|${NUM}\\s*分钟)(?:再(?:提醒|叫)我)?$`, 'u'),
  new RegExp(`^(?:把(?:它|这个|提醒|闹钟))?(?:推迟|延后|往后推|晚|延迟)\\s*${NUM}\\s*分钟(?:再?(?:提醒|叫)我?)?$`, 'u'),
  new RegExp(`^${NUM}\\s*分钟(?:后|以后|之后)?再(?:提醒|叫)我(?:一次|一遍)?$`, 'u'),
  /^(?:稍后|等会儿?|待会儿?|一会儿?)再?(?:提醒|叫)(?:我)?$/u,
  /^snooze(?: (?:it|that|the alarm|the reminder))?(?:(?: for)? (\d+|five|ten|fifteen|twenty|thirty) min(?:ute)?s?)?$/i,
  /^(?:(\d+)|five|ten) more minutes$/i,
];
export function readSnooze(text) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '');
  for (const p of LATER) {
    const m = p.exec(said);
    if (!m) continue;
    const minutes = WORDS[m[1]?.toLowerCase()] ? WORDS[m[1].toLowerCase()] : m[1] ? Math.round(number(m[1])) : /^five/i.test(said) ? 5 : 10;
    return minutes >= 1 && minutes <= 180 ? { minutes } : null;
  }
  return null;
}

// ring(): one sound from the watch.
export function createWake({ ring, every = EVERY_MS, times = TIMES }) {
  let timer = null;
  let left = 0;
  function stop() {
    clearTimeout(timer);
    timer = null;
    left = 0;
  }
  function next() {
    if (left <= 0) return stop();
    left -= 1;
    ring();
    timer = setTimeout(next, every);
    timer.unref?.();
  }
  return {
    start() {
      stop();
      left = times;
      next();
    },
    stop,
    on: () => timer !== null,
  };
}
