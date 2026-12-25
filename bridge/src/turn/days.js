// "离下周五还有几天", "三天后是几号", "下周五是几号": days counted without Claude.
import { datedText, pick, plural } from '../i18n.js';
import { whichDay } from './which-day.js';

const date = (now, days = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

const full = (d) => datedText(d.toLocaleDateString(pick('zh-CN', 'en-GB'), { month: 'long', day: 'numeric', weekday: 'long' }));
const COUNT = [
  /^(?:现在|今天)?(?:距离?|离|到)?\s*(.{2,12}?)\s*(?:还有|还剩|还差|有)(?:多少|几)天(?:啊|呢)?$/u,
  /^(?:还有|还剩)(?:多少|几)天(?:就)?(?:到|是)?\s*(.{2,12}?)$/u,
  /^(?:how many days|how long)(?: is it| are there)?(?: left)? (?:until|till|to|before) (.{3,30})$/i,
];
const WHEN = [
  /^(.{2,12}?)(?:是|在)?(?:几月几号|几月几日|几号|哪天|哪一天|几日|什么日子|星期几|周几|礼拜几)(?:啊|呢)?$/u,
  /^(?:what (?:date|day)(?: of the week)? is|when is|what's the date) (.{3,30})$/i,
];

// {say, screen} for `figure`, or null.
export function readDays(text, now, number) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '').replace(/(?<=[\p{Script=Han}\d])\s+(?=[\p{Script=Han}\d])/gu, '');
  const find = (words) => {
    const name = words.trim();
    const on = whichDay(name, now, number);
    return on?.day && on.said.trim().length >= name.replace(/^(?:the|这个?)\s*/i, '').length - 1 ? on.day : null; // all of the words are the day
  };
  const count = COUNT.map((p) => p.exec(said)?.[1]).find(Boolean);
  const when = count ? null : WHEN.map((p) => p.exec(said)?.[1]).find(Boolean);
  if (!count && !when) return null;
  const day = find(count ?? when);
  if (!day) return null;
  const n = Math.round((day - date(now)) / 86_400_000);
  const far = n === 0 ? pick('就是今天', 'that is today') : pick(`还有 ${n} 天`, `${plural(n, 'day')} to go`);
  return { say: count ? pick(`${far}，${full(day)}。`, `${far[0].toUpperCase()}${far.slice(1)}: ${full(day)}.`) : pick(`${full(day)}，${far}。`, `${full(day)}, ${far}.`), screen: `${full(day)}\n${far}` };
}
