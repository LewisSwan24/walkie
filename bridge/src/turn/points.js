// The numbered points of an answer: "读第二条" reads one, "有哪几条" lists them, and each can be given back to Claude as the one to do. Read from the
// answer that is here already, so it costs no turn.
import { pick, plural, strings } from '../i18n.js';
import { number } from './when.js';

const T = strings({
  title: ['回答里的几条', 'The points'],
  read: ['读出来', 'Read it out'],
  doIt: ['让 Claude 做这条', 'Have Claude do this'],
  back: ['返回', 'Back'],
  none: ['刚才的回答里没有分条。', 'The last answer has no points in it.'],
});

const plain = (s) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|`)/g, '').replace(/\s+/g, ' ').trim();

// [{n, text}]: the longest numbered list in the text, or else its longest list with dots, counted from one. A line that is set in belongs to its point.
export function pointsOf(text) {
  const lists = { numbered: [], dots: [] };
  let open = null;
  let fenced = false;
  let blank = false;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) {
      fenced = !fenced;
      continue;
    }
    if (fenced) continue;
    if (!line.trim()) {
      blank = true;
      continue;
    }
    const n = /^ {0,3}(\d{1,2})[.)、．]\s*(?!\d)(\S.*)$/.exec(line);
    const dot = n ? null : /^ {0,1}[-*•]\s+(\S.*)$/.exec(line);
    if (n) {
      if (open?.kind !== 'numbered' || Number(n[1]) !== open.items.at(-1).n + 1) lists.numbered.push((open = { kind: 'numbered', items: [] }));
      open.items.push({ n: Number(n[1]), text: n[2] });
    } else if (dot && open?.kind !== 'numbered') {
      if (!open) lists.dots.push((open = { kind: 'dots', items: [] }));
      open.items.push({ n: open.items.length + 1, text: dot[1] });
    } else if (open && (/^\s{2,}/.test(line) || dot || !blank)) open.items.at(-1).text += ` ${line.trim().replace(/^[-*•]\s+/, '')}`;
    else open = null;
    blank = false;
  }
  const longest = (all) => all.reduce((best, l) => (l.items.length >= 2 && l.items.length >= (best?.length ?? 0) ? l.items : best), null);
  return (longest(lists.numbered) ?? longest(lists.dots) ?? []).map((p) => ({ n: p.n, text: plain(p.text) }));
}

const NTH = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: -1 };
const ONE = [
  /^(?:再)?(?:读|念|说|听)(?:一下|一遍|一读|一念)?(?:你?(?:刚才|刚刚)?说?的)?(?:第)([\d一二三四五六七八九十]{1,3}|最后)[条点项](?:建议|方案|内容)?$/,
  /^(?:你?(?:刚才|刚刚)?(?:说的)?)第([\d一二三四五六七八九十]{1,3})[条点项](?:建议|方案)?(?:是|说的?是?|讲的?是?)(?:什么|啥)(?:来着)?$/,
  /^(?:再)?(?:读|念)(?:一下|一遍)?(最后)一?[条点项]$/,
  /^(?:把)?(?:第)?(?:([\d一二三四五六七八九十]{1,3})|(最后)一?)[条点项]再(?:说|读|念|讲)(?:一遍|一下|一次)$/,
  /^(?:read|say|repeat) (?:me )?(?:the )?(?:point |number |item )([a-z]+|\d{1,2})(?: again)?$/i,
  /^(?:read|say|repeat) (?:me )?the ([a-z]+|\d{1,2}(?:st|nd|rd|th)) (?:point|one|item)(?: again)?$/i,
  /^what(?:'s| is| was) (?:the ([a-z]+|\d{1,2}(?:st|nd|rd|th)) (?:point|item)|(?:point|number|item) ([a-z]+|\d{1,2}))$/i,
];
const ALL = /^(?:(?:一共|总共)?(?:有)?(?:几|多少)[条点项]|(?:有|是)?哪几[条点项]|(?:把)?(?:那|这)几[条点项](?:列出来|给我看看?)|(?:列出|看看)(?:那|这)几[条点项]|(?:list|show)(?: me)? the points|how many points(?: are there)?|what are the points)$/i;

// {n} for one point (-1: the last), {} for all of them, or null.
export function readPoints(text) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  if (ALL.test(said)) return {};
  for (const p of ONE) {
    const m = p.exec(said);
    const word = (m?.[1] ?? m?.[2])?.toLowerCase();
    if (!word) continue;
    const n = word === '最后' ? -1 : (NTH[word] ?? number(word.replace(/(?:st|nd|rd|th)$/, '')));
    if (n === -1 || (n >= 1 && n <= 99)) return { n };
  }
  return null;
}

const send = (p) => pick(`做你刚才说的第 ${p.n} 条：${p.text}`, `Do point ${p.n} of what you just said: ${p.text}`);

// The page with them. read(text) shows and reads one, ask(text) gives a sentence to Claude.
export const pointsPage = (list, { read, ask }) => ({
  title: T.title,
  items: list.map((p) => ({
    label: `${p.n}. ${p.text}`,
    open: () => ({ title: pick(`第 ${p.n} 条`, `Point ${p.n}`), text: p.text, items: [{ label: T.read, run: () => read(p.text) }, { label: T.doIt, run: () => ask(send(p)) }, { label: T.back, run: () => {} }] }),
  })),
});

// What "读第二条" brings: {read}, or {voice, page}.
export function answerPoints(wanted, list, doors) {
  if (!list.length) return { voice: T.none };
  if (wanted.n === undefined) return { voice: pick(`一共 ${list.length} 条。`, `${plural(list.length, 'point')}.`), page: () => pointsPage(list, doors) };
  const p = wanted.n === -1 ? list.at(-1) : list.find((x) => x.n === wanted.n);
  return p ? { read: p.text } : { voice: pick(`没有第 ${wanted.n} 条，一共 ${list.length} 条。`, `There is no point ${wanted.n}: there are ${list.length}.`), page: () => pointsPage(list, doors) };
}
