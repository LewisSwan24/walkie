// "把链接给我": a link of the last answer as a QR code on the watch, for a phone's camera. The host stands above the code, so that they see where it
// leads before they open it: the link may have come out of a file or a page that Claude read.
import { MAX_CODE } from '../link/messages.js';
import { strings } from '../i18n.js';

const MOST = 12;
const T = strings({
  title: ['哪个链接', 'Which link'],
  none: ['刚才的回答里没有链接。', 'There is no link in the last answer.'],
  own: ['那个链接只有这台电脑能打开。', 'Only this PC can open that link.'],
  long: ['那个链接太长，放不进二维码。', 'That link is too long for a code.'],
  scan: ['用手机相机扫一下。', "Point your phone's camera at it."],
});
const HERE = /^(?:localhost|127(?:\.\d+){3}|0\.0\.0\.0|\[::1?\]|.*\.localhost)$/i;

// The links of a text, each once, as they would be opened: [{url, host, here}]. A name and password in one are never shown.
export function linksOf(text) {
  const found = new Map();
  for (const [raw] of String(text ?? '').matchAll(/https?:\/\/[^\s<>"'`，。；！？、（）「」]+/gi)) {
    let cut = raw.replace(/[.,;:!?*_~\]]+$/, '');
    while (cut.endsWith(')') && cut.split(')').length > cut.split('(').length) cut = cut.slice(0, -1).replace(/[.,;:!?*_~\]]+$/, ''); // the bracket of the Markdown around it
    let u;
    try {
      u = new URL(cut);
    } catch {
      continue;
    }
    if (u.username || u.password) continue;
    found.set(u.href, { url: u.href, host: u.host, path: decodeSafely(u.pathname + u.search), here: HERE.test(u.hostname) });
  }
  return [...found.values()].slice(0, MOST);
}
function decodeSafely(path) {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

// show(title, text): draws the code. {voice, page?, shown?} for turn/turn.js: `shown` when the code is on the screen already.
export function linkCode(text, show) {
  const all = linksOf(text);
  if (!all.length) return { voice: T.none };
  const open = all.filter((l) => !l.here);
  if (!open.length) return { voice: T.own };
  const fit = open.filter((l) => Buffer.byteLength(l.url) <= MAX_CODE);
  if (!fit.length) return { voice: T.long };
  if (fit.length === 1) return { voice: T.scan, shown: () => show(fit[0].host, fit[0].url) };
  return { voice: T.title, page: () => ({ title: T.title, items: fit.map((l) => ({ label: `${l.host}${l.path === '/' ? '' : l.path}`, run: () => show(l.host, l.url) })) }) };
}
