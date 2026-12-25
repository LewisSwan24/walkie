// Which of the two languages a text is to be read in: by its characters, and by walkie's own language where they do not tell.
import { language } from '../i18n.js';

export function inChinese(text) {
  const s = String(text ?? '');
  if (/\p{Script=Han}/u.test(s)) return true;
  return !/[A-Za-z]{2}/.test(s) && language() !== 'en';
}
