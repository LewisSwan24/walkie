// Small questions answered at once: the time and the date, and the watch's battery.
import { datedText, language, pick, plural } from '../i18n.js';

export function timeText(d) {
  const day = datedText(new Intl.DateTimeFormat(language() === 'en' ? 'en-GB' : 'zh-CN', { weekday: 'long', month: 'long', day: 'numeric' }).format(d));
  const [h, m] = [d.getHours(), d.getMinutes()];
  return pick(`${h} 点${m ? ` ${m} 分` : '整'}，${day}。`, `It is ${h}:${String(m).padStart(2, '0')} on ${day}.`);
}

// s: device.state().
export function batteryText({ connected = false, battery = null, charging = false, minutesLeft = null }) {
  if (!connected || !Number.isInteger(battery)) return pick('手表还没有告诉我电量。', 'The watch has not told me its charge yet.');
  const hours = Math.round((minutesLeft ?? 0) / 60);
  const left = minutesLeft === null || charging ? '' : minutesLeft < 90 ? pick(`，大约还能用 ${minutesLeft} 分钟`, `, enough for about ${plural(minutesLeft, 'minute')}`) : pick(`，大约还能用 ${hours} 小时`, `, enough for about ${plural(hours, 'hour')}`);
  return pick(`手表还有 ${battery}% 的电${charging ? '，正在充' : left}。`, `The watch has ${battery}% left${charging ? ' and is charging' : left}.`);
}
