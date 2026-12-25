// "再见", "圣诞快乐", "merry christmas": answered in kind, without a turn of Claude's.
import { pick } from '../i18n.js';

const WISHES = [
  [/^(?:再见|拜拜|回头见|回见|明天见|bye|bye bye|goodbye|good bye|see you|see you (?:later|tomorrow))$/iu, () => pick('回头见。', 'See you.')],
  [/^圣诞(?:节)?快乐$|^(?:merry|happy) (?:christmas|xmas)$/iu, () => pick('圣诞快乐！', 'Merry Christmas!')],
  [/^(?:新年|元旦|春节|过年)(?:快乐|好)$|^happy new year$/iu, () => pick('新年快乐！', 'Happy New Year!')],
  [/^(?:周末|中秋(?:节)?|国庆(?:节)?|节日)(?:愉快|快乐)$|^(?:have a (?:nice|good) (?:weekend|day|one)|happy holidays)$/iu, () => pick('你也是。', 'You too.')],
];

// What to say back, or null.
export function readWish(text) {
  const said = String(text ?? '').trim().replace(/[。.！!~～]+$/u, '');
  return WISHES.find(([p]) => p.test(said))?.[1]() ?? null;
}
