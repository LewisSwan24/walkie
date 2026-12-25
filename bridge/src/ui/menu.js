// The lists on the S3: what the side key opens, and what each row does. The S3 shows one list at a time and knows nothing of what is
// behind it; the way back is kept here.
//
// A page is a function that gives {title, text?, items} as things are now; `text` stays above the rows, in up to three lines. An item is {label, detail?, mark?, flags?} and one of:
//   open   another page
//   load   something that resolves with another page
//   run    something to do; the list closes first, so that what it shows is not covered
//   wrist  true when the page may not have this row: only a key on the watch does it (turn.js, rowsOf)
//   stay   something to do, after which this page is shown again with its new values
// A page may have more rows than the S3 takes: the last one then opens the rest.
import { LIMITS, MENU_ITEM } from '../link/messages.js';
import { strings } from '../i18n.js';
import { wrapCells } from './lines.js';

const T = strings({
  rest: [(n) => `还有 ${n} 项`, (n) => `${n} more`],
  failed: ['没做成', 'That did not work'],
  ok: ['知道了', 'OK'],
});

// How many rows of a list go on one page: as many as the S3 takes, but fewer when their words would have to be cut to fit one message. Never under LEAST.
const LEAST = 12;
const size = (i) => 3 + Math.min(LIMITS.menuLabel, Buffer.byteLength(String(i.label ?? ''))) + Math.min(LIMITS.menuDetail, Buffer.byteLength(String(i.detail ?? '')));
function pageOf(rows, room, bytes) {
  let left = bytes;
  const over = rows.findIndex((r) => (left -= size(r)) < 0);
  const n = over < 0 ? rows.length : Math.max(LEAST, over);
  return rows.length <= Math.min(room, n) ? rows.length : Math.min(room, n) - 1; // one goes to the row that opens the rest
}

const SPOKEN_MS = 20_000; // a row can be named this long after the list went away
const BACK_MS = 60_000; // and the side key goes back to a list this long after a row of it showed them something
const bare = (text) => String(text ?? '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');
const NTH = [['1', '一', 'first', 'one'], ['2', '二', '两', 'second', 'two'], ['3', '三', 'third', 'three'], ['4', '四', 'fourth', 'four'], ['5', '五', 'fifth', 'five'], ['6', '六', 'sixth', 'six'], ['7', '七', 'seventh', 'seven'], ['8', '八', 'eighth', 'eight'], ['9', '九', 'ninth', 'nine']];
const LAST = /^(?:选|要|打开|就)?最后(?:一)?(?:个|项|条)$|^(?:the)?last(?:one)?$/;
const PLACE = [/^(?:选|要|打开|就)?第(.)(?:个|项|条)(?:吧)?$/, /^(?:the)?(.+?)one$/, /^(?:the)?(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)$/, /^number(.+)$/];

// Which of `labels` they named: "第三个", "the last one", or the whole of a label, or a part of it when `part` says so. -1 for none; words that only hold a label are no pick.
export function rowNamed(said, labels, { part: parts = false } = {}) {
  const text = bare(said);
  if (!text) return -1;
  const exact = labels.findIndex((l) => bare(l) === text);
  if (exact >= 0) return exact;
  if (LAST.test(text)) return labels.length - 1;
  for (const p of PLACE) {
    const word = p.exec(text)?.[1];
    const at = word ? NTH.findIndex((words) => words.includes(word)) : -1;
    if (at >= 0) return at < labels.length ? at : -1;
  }
  // A part of one row's name, and of no other's: "测试" for "上次测试".
  const part = parts && text.length > 1 ? labels.flatMap((l, i) => (bare(l).includes(text) ? [i] : [])) : [];
  return part.length === 1 ? part[0] : -1;
}

const BACK = /^(?:返回|回去|上一级|返回上一级|回到上一级|回上一页|上一页|后退|goback|back|previouspage|upalevel)$/;
const CLOSE = /^(?:关掉|关闭|关了|关掉菜单|关闭菜单|关掉列表|退出|退出菜单|不看了|不选了|都不选|算了|没事了|close|closeit|closethelist|closethemenu|exit|nevermind|noneofthem)$/;

const whyOf = (err) => String(err?.message ?? err).split('\n')[0].slice(0, 160) || T.failed;

export function createMenu({ ui, home, replies = home, log = () => {}, fail = () => {}, now = () => Date.now() }) {
  let left = null; // {stack, items, at}: a list that went away because they began to talk, for the row they may name
  let gone = null; // {stack}: the list whose row was taken last
  let back = null; // {stack, at}: a list to go back to (comeBack)
  let stack = []; // [{page, selected}], the one on the screen last
  let id = 0;
  let items = [];
  let asks = false; // there is a text to read above the rows

  function show() {
    const top = stack.at(-1);
    if (!top) return;
    let list;
    try {
      list = top.page();
    } catch (err) { // a list that reads files, of a folder that is gone: nobody waits for it here, and the bridge must not end over it
      log(`menu: ${err?.stack ?? err}`);
      list = { title: T.failed, text: whyOf(err), items: [{ label: T.ok, run: () => {} }] };
    }
    const above = list.text ? wrapCells(list.text, 3).map((label) => ({ label, flags: MENU_ITEM.TEXT })) : [];
    const n = pageOf(list.items, LIMITS.menuItems - above.length, LIMITS.menu - LIMITS.menuTitle - 4 - above.reduce((sum, i) => sum + size(i), 0));
    const { page } = top;
    const rest = () => {
      const all = page();
      return { title: all.title, items: all.items.slice(n) };
    };
    items = [...above, ...(list.items.length > n ? [...list.items.slice(0, n), { label: T.rest(list.items.length - n), open: rest }] : list.items)];
    asks = above.length > 0;
    if (top.selected >= items.length || top.selected < above.length) top.selected = above.length;
    id = (id + 1) & 0xffff;
    ui.menu({ id, title: list.title, selected: top.selected, items: items.map((i) => ({ label: i.label, detail: i.detail ?? '', flags: (i.flags ?? 0) | (i.mark ? MENU_ITEM.MARK : 0) })) });
  }

  function close() {
    if (!stack.length) return;
    stack = [];
    items = [];
    ui.menu({ id: (id = (id + 1) & 0xffff) });
  }

  // Gives why it did not work, or null.
  async function doIt(fn) {
    try {
      await fn();
      return null;
    } catch (err) {
      log(`menu: ${err?.message ?? err}`);
      return whyOf(err);
    }
  }
  const sorry = (why) => open(() => ({ title: T.failed, text: why, items: [{ label: T.ok, run: () => {} }] }));

  const toGoBack = () => {
    const was = back && now() - back.at < BACK_MS ? back.stack : [];
    back = null;
    return was;
  };

  // `alone`: the way back from this page leads out of the lists. `answer`: it leads to the list in which they asked, when there is one.
  function open(page, { alone = false, answer = false } = {}) {
    if (alone || answer) stack = answer ? toGoBack() : [];
    stack.push({ page, selected: 0 });
    show();
  }

  ui.on('menu', () => {
    stack = toGoBack();
    if (stack.length) show();
    else open(home);
  });
  ui.on('replies', () => open(replies, { alone: true }));
  ui.on('pick', ({ id: which, index }) => {
    if (which !== id || !items[index] || !stack.length) return void show(); // a press on a list that has been replaced since: show the one there is
    return take(index);
  });
  async function take(index) {
    const item = items[index];
    stack.at(-1).selected = index;
    if (item.open) return open(item.open);
    if (item.load) {
      const on = stack.at(-1);
      let next = null;
      const why = await doIt(async () => (next = await item.load()));
      if (stack.at(-1) !== on) return; // they went on to something else meanwhile
      if (why) return sorry(why);
      return next ? open(next) : show();
    }
    if (item.stay) {
      const on = stack.at(-1);
      const why = await doIt(item.stay);
      if (why && stack.at(-1) === on) return sorry(why);
      return stack.at(-1) === on ? show() : undefined; // it may have opened another list, or closed this one
    }
    gone = { stack };
    back = null;
    close();
    const mine = gone;
    const why = item.run ? await doIt(item.run) : null;
    if (why) fail(why); // the list has gone: it is said like an answer
    if (gone === mine) gone = null; // what is shown from here on has nothing to do with this row
  }
  ui.on('back', () => {
    stack.pop();
    show();
  });
  ui.on('closed', () => {
    // A page that asks something is answered with a key, never by what may have been misheard.
    left = stack.length && !asks ? { stack, items, at: now() } : null;
    stack = [];
    items = [];
  });

  // What naming a row of the list that has just gone does, or null when they said something else.
  // part: the words mean nothing else to walkie, so a part of a row's name will do.
  function named(said, { part = false } = {}) {
    const was = left;
    left = null;
    back = null; // they went on to something else
    if (!was || stack.length || now() - was.at > SPOKEN_MS) return null;
    if (CLOSE.test(bare(said))) return () => {};
    if (BACK.test(bare(said))) return () => {
      stack = was.stack.slice(0, -1);
      if (stack.length) show();
    };
    const all = was.stack.at(-1).page().items;
    const at = (list) => rowNamed(said, list.map((i) => i.label), { part });
    const longer = all.length > was.items.length && at(all) >= 0; // the rows behind the last one can be named, too
    const list = longer ? all : was.items;
    const index = at(list);
    if (index < 0) return null;
    return () => {
      stack = was.stack;
      items = list;
      return take(index);
    };
  }

  // For a row that only shows them something: the list it is in is there again at the next press of the side key, as they left it.
  function comeBack() {
    if (gone && !stack.length) back = { stack: gone.stack, at: now() };
    gone = null;
  }

  return { open, close, named, comeBack, refresh: show, isOpen: () => stack.length > 0 };
}
