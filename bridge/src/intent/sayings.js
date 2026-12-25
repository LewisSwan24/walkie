// Short ways of theirs to say longer things: "以后说上线，就是运行 npm run deploy", and from then on "上线" is that sentence. What a saying
// stands for is taken as if they had said it, so it can be work for Claude or one of walkie's own commands, and it allows nothing by itself.
// Only the whole of what they say counts, never a word inside it.
import { dataFile } from '../config/home.js';
import { loadList, saveList } from '../config/list-file.js';
import { normalizeName } from '../config/projects.js';
import { pick } from '../i18n.js';

export const MAX_SAYINGS = 60;
const SHORT = 30;
const LONG = 500;
export const defaultSayingsFile = (env = process.env) => dataFile('sayings.json', env);

const Q = '[「『"“”\'‘’]?';
const E = '[」』"“”\'‘’]?';
const DEFINES = [
  new RegExp(`^(?:以后|今后|从现在起|从今以后)(?:要是|如果|当|只要)?(?:我)?(?:再)?(?:一)?(?:说|讲|喊)(?:到)?\\s*${Q}(.+?)${E}\\s*[,，:：]?\\s*(?:的时候)?[,，]?\\s*(?:就是要?|就等于|等于|意思(?:就)?是|就(?=\\S{2}))\\s*(?:让(?:你|他|它|claude)\\s*)?${Q}(.{2,}?)${E}[。.]?$`, 'iu'),
  new RegExp(`^(?:from now on,? )?(?:when(?:ever)?|if) i say ${Q}(.+?)${E},? (?:it means|i mean|that means|that is|do|then)[:,]? ${Q}(.{2,}?)${E}\\.?$`, 'i'),
];
const FORGETS = [new RegExp(`^(?:忘掉|忘了|删掉|去掉|取消)\\s*${Q}(.+?)${E}\\s*(?:这个|那个)?(?:说法|口令|暗号)[。.]?$`, 'u'), new RegExp(`^forget (?:the )?(?:saying|shortcut|words?) ${Q}(.+?)${E}\\.?$`, 'i')];

// {say, does}, {forget}, or null when it is about neither.
export function readSaying(text) {
  const said = String(text ?? '').trim();
  for (const p of DEFINES) {
    const m = /[?？]$/.test(said) ? null : p.exec(said);
    if (m && Array.from(m[1].trim()).length <= SHORT) return { say: m[1].trim(), does: m[2].trim() };
  }
  for (const p of FORGETS) {
    const m = p.exec(said);
    if (m) return { forget: m[1].trim() };
  }
  return null;
}

const key = (s) => normalizeName(s).replace(/[!！?？]+$/u, '').replace(/(?:吧|啊|呀|哦|啦|呢)+$/u, '');

// Lines as they are written on the page, "上线 = 运行 npm run deploy", or the entries of the file.
export function cleanSayings(list) {
  if (!Array.isArray(list)) throw new Error('sayings: must be a list');
  const out = new Map();
  for (const x of list) {
    let { say, does } = x ?? {};
    if (typeof x === 'string') {
      if (!x.trim()) continue;
      const at = x.search(/[=＝]/);
      if (at < 0) throw new Error(pick(`要写成「短的说法 = 完整的话」，这一行不对：${x.trim()}`, `sayings: write "short = long", not "${x.trim()}"`));
      [say, does] = [x.slice(0, at), x.slice(at + 1)];
    }
    if (typeof say !== 'string' || typeof does !== 'string' || !key(say) || !does.trim()) throw new Error(pick('等号两边都要有字', 'sayings: both sides need words'));
    if (Array.from(say.trim()).length > SHORT || does.trim().length > LONG) throw new Error(pick(`短的说法最多 ${SHORT} 个字，完整的话最多 ${LONG} 个字`, `sayings: at most ${SHORT} and ${LONG} characters`));
    out.set(key(say), { say: say.trim(), does: does.replace(/\s+/g, ' ').trim() });
  }
  if (out.size > MAX_SAYINGS) throw new Error(pick(`自定义说法最多 ${MAX_SAYINGS} 条`, `sayings: at most ${MAX_SAYINGS}`));
  return [...out.values()];
}

export function createSayings({ file = defaultSayingsFile(), report = () => {} } = {}) {
  let list = loadList(file, cleanSayings, report);
  const set = (next) => {
    list = cleanSayings(next);
    saveList(file, list);
  };
  return {
    list: () => list.map((s) => ({ ...s })),
    set,
    add: ({ say, does }) => set([...list.filter((s) => key(s.say) !== key(say)), { say, does }]),
    // False when there is none.
    forget(say) {
      const rest = list.filter((s) => key(s.say) !== key(say));
      if (rest.length === list.length) return false;
      set(rest);
      return true;
    },
    // What they mean by it, or null.
    meaning: (said) => list.find((s) => key(s.say) === key(String(said ?? '')))?.does ?? null,
  };
}
