// The names they give to conversations. Claude Code's own files are not touched: a name is walkie's, and shows in its lists only.
import { dataFile } from '../config/home.js';
import { loadList, saveList } from '../config/list-file.js';
import { SESSION_ID } from '../config/state.js';

const MAX = 300;
const LONGEST = 60;
export const defaultNamesFile = (env = process.env) => dataFile('talk-names.json', env);

const ASKS = [
  /^(?:把|给)?(?:这个|这段|现在的|当前)?(?:对话|会话)(?:叫做?|命名为|改名(?:叫|为)?|起名(?:叫|为)?|取名(?:叫|为)?)[\s,，:：]*(.+?)[。.!！]*$/u,
  /^(?:please )?(?:call|name|rename) (?:this|the) (?:conversation|chat|talk)(?: to| as)?[\s:,]+(.+?)[.!]*$/i,
];
// The name in "把这个对话叫做登录页", or null.
export function readTalkName(text) {
  for (const p of ASKS) {
    const m = p.exec(String(text ?? '').trim());
    if (m) return m[1].trim().slice(0, LONGEST);
  }
  return null;
}

const clean = (list) => {
  if (!Array.isArray(list)) throw new Error('not a list');
  return list.filter((x) => x && SESSION_ID.test(x.id) && typeof x.name === 'string' && x.name.trim()).slice(-MAX).map((x) => ({ id: x.id, name: x.name.trim().slice(0, LONGEST) }));
};

export function createTalkNames({ file = defaultNamesFile(), report = () => {} } = {}) {
  let list = loadList(file, clean, report);
  return {
    get: (id) => list.find((x) => x.id === id)?.name ?? null,
    // '' takes the name away.
    set(id, name) {
      if (!SESSION_ID.test(String(id ?? ''))) throw new Error('there is no such conversation');
      const words = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, LONGEST);
      list = [...list.filter((x) => x.id !== id), ...(words ? [{ id, name: words }] : [])].slice(-MAX);
      saveList(file, list);
    },
  };
}
