// Things to remember without a time: "记一下，登录页的按钮太小". They stand under the reminders, in the list "For me", until they
// send one to Claude or throw it away.
import { dataFile } from '../config/home.js';
import { loadList, saveList } from '../config/list-file.js';
import { pick, strings } from '../i18n.js';
import { LISTS } from '../ui/names.js';
import { unsaved } from '../config/damaged.js';

const MAX = 200;
const LONGEST = 2000;
const T = strings({
  send: [(project) => `发给 ${project}`, (project) => `Send to ${project}`],
  drop: ['删掉', 'Throw it away'],
  back: ['返回', 'Back'],
  full: ['记的事太多了，先删掉几条', 'there are too many notes: throw some away first'],
});

const ASKS = [/^(?:请|帮我|麻烦)*(?:记一下|记下来|记下(?=[\s,，:：])|记一笔|记个事|记个(?:备忘|笔记)|加(?:个|一条)(?:备忘|笔记)|(?:往|在)?(?:我的)?(?:笔记|备忘)里(?:再)?(?:加|记)(?:一条|上|一下)?|备忘(?=[\s,，:：。]))[\s,，:：。]*(.+)$/s, /^(?:please )?(?:(?:make|take) a (?:note|memo)|note(?: down)?|memo)(?: that| to)?[\s,:]+(.+)$/is, /^(?:please )?(?:add|put) (.+?) (?:to|in|into|on) my (?:notes?|memos?)$/is];

// "Take a note" and no more: what it is comes next.
export const ASKS_MEMO = /^(?:请|帮我)?(?:记一下|记个事|记一笔|记个备忘|记个笔记|加个备忘|加一条备忘|加一条笔记|写个备忘)[。.!！]?$|^(?:please )?(?:(?:make|take|add) a (?:note|memo)|new (?:note|memo))[.!]?$/i;

// What is to be remembered, or null when that is not what was asked.
export function readMemo(text) {
  const said = String(text ?? '').trim();
  for (const p of ASKS) {
    const m = p.exec(said);
    if (m?.[1].trim()) return m[1].trim();
  }
  return null;
}

const DROPS = [
  /^(?:请|帮我|把)*(?:删掉|删除|删了|去掉|扔掉|取消)(?:一下)?(?:那条|这条|那个)?(.*?)(?:的|那条|这条|那个)?(?:笔记|备忘)$/,
  /^(?:请|帮我)?把(.*?)(?:的|那条|这条|那个)?(?:笔记|备忘)(?:删掉|删除|删了|去掉|扔掉)$/,
  /^(?:please )?(?:delete|drop|remove|throw away) (?:the |my |that )?(?:note|memo)(?: (?:about|on|to|that) (.+))?$/i,
  /^(?:please )?(?:delete|drop|remove|throw away) (?:the |my |that )?(.+?) (?:note|memo)$/i,
];
// "删掉买牛奶的笔记": the words of the memo that is to go, '' for the last one, or null.
export function readMemoDrop(text) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '').replace(/(?:了|吧)$/u, '').trim();
  for (const p of DROPS) {
    const m = p.exec(said);
    if (m) return (m[1] ?? '').replace(/^(?:最后|刚才|刚刚|上)(?:的)?(?:一)?(?:条|个)?(?:的)?$|^(?:last|latest)$/i, '').trim();
  }
  return null;
}

export const defaultMemosFile = (env = process.env) => dataFile('memos.json', env);

const clean = (list) => {
  if (!Array.isArray(list)) throw new Error('not a list');
  return list.filter((m) => m && typeof m.text === 'string' && m.text.trim() && !Number.isNaN(Date.parse(m.at))).slice(-MAX).map((m) => ({ at: m.at, text: m.text.slice(0, LONGEST), project: typeof m.project === 'string' ? m.project : null }));
};

export function createMemos({ file = defaultMemosFile(), report = () => {}, now = () => new Date() } = {}) {
  let nextId = 1;
  let list = loadList(file, clean, report).map((m) => ({ id: nextId++, ...m }));
  const listeners = new Set();
  function keep() {
    try {
      saveList(file, list.map(({ id, ...m }) => m));
    } catch (err) {
      report(`cannot save the memos (${err.code ?? err.message})`);
      unsaved(file ?? 'memos.json', err);
    }
    for (const fn of listeners) fn();
  }
  const memos = {
    list: () => list.map((m) => ({ ...m })),
    add(text, project = null) {
      const words = String(text ?? '').trim().slice(0, LONGEST);
      if (!words) throw new Error(pick('先写要记住什么', 'there is nothing to remember'));
      if (list.length >= MAX) throw new Error(T.full);
      list.push({ id: nextId++, at: now().toISOString(), text: words, project });
      keep();
    },
    remove(id) {
      list = list.filter((m) => m.id !== id);
      keep();
    },
    onChange: (fn) => listeners.add(fn),
    // Its rows on the S3's list "For me", the newest first. `send(text)` gives it to Claude in the project that is on.
    rows({ send, project, clock }) {
      const page = (m) => ({ title: LISTS.reminders, text: m.text, items: [{ label: T.send(project()), run: async () => { memos.remove(m.id); await send(m.text); } }, { label: T.back, run: () => {} }, { label: T.drop, run: () => memos.remove(m.id) }] });
      return memos.list().reverse().slice(0, 20).map((m) => ({ label: m.text, detail: clock(m.at), open: () => page(m) }));
    },
  };
  return memos;
}
