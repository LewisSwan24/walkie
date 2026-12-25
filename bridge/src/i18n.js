// The two languages walkie speaks: Chinese (the default) and English. A module that says something writes both beside each other with
// strings(); which one comes out is decided when it is read, so the language can change while the bridge runs.
export const LANGUAGES = ['zh', 'en'];
let current = 'zh';

export const language = () => current;

export function setLanguage(lang) {
  if (!LANGUAGES.includes(lang)) throw new RangeError(`the language must be one of ${LANGUAGES.join(', ')}, not ${lang}`);
  current = lang;
}

// The sentences put a space around a project's name, for "切到 shop 了". A name in Chinese has none: "切到我的网站了".
let close = null;
export function namesInText(names) {
  const han = names.filter((n) => /\p{Script=Han}/u.test(n)).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  close = han.length ? new RegExp(`(?<=[\\p{Script=Han}，。：、]) (?=(?:${han.join('|')}))|(?<=(?:${han.join('|')})) (?=\\p{Script=Han})`, 'gu') : null;
}
const fit = (text) => (close && typeof text === 'string' ? text.replace(close, '') : text);

export const pick = (zh, en) => (current === 'en' ? en : fit(zh));

/**
 * {key: [zh, en]} as an object whose keys read as the current language's text (or function, for a text with something in it).
 * @template {Record<string, any[]>} T
 * @param {T} table
 * @returns {{readonly [K in keyof T]: T[K][number]}}
 */
export function strings(table) {
  const out = /** @type {any} */ ({});
  for (const [key, [zh, en]] of Object.entries(table)) Object.defineProperty(out, key, { enumerable: true, get: () => (typeof zh === 'function' && close && current !== 'en' ? (...given) => fit(zh(...given)) : pick(zh, en)) });
  return Object.freeze(out);
}

// "1 file", "3 files": English needs it, Chinese does not.
// A name before Chinese words: "shop 空闲", but 网站空闲.
export const spaced = (name) => (/[\x21-\x7e]$/.test(name) ? `${name} ` : name);
// The same with Chinese words on both sides: "切到 shop 了".
export const amid = (name) => `${/^[\x21-\x7e]/.test(name) ? ' ' : ''}${spaced(name)}`;
// A date as Intl writes it in Chinese, with room around its numbers: "12 月 25 日星期五".
export const datedText = (text) => text.replace(/(\d)(?=[月日])/g, '$1 ').replace(/月(?=\d)/g, '月 ');
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
