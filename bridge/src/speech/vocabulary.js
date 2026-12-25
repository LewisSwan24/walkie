// Words of theirs that a speech model gets wrong: names to listen for, and what to put right afterwards. One to a line, as they write them
// on the page: "Kubernetes" is a name to listen for, "库伯 => Kubernetes" is what is heard and what was meant. "SQL 读作 西扣" (or "SQL is
// read sequel") is a name to listen for that is read aloud in another way.
import { dataFile } from '../config/home.js';
import { loadList, saveList } from '../config/list-file.js';

export const MAX_WORDS = 100;
const LONGEST = 60;
const READ = /^(.+?)\s*(?:读作|\bis read\b)\s*(.+)$/iu;
const ARROW = /\s*(?:=>|＝>|→)\s*/;

export const defaultWordsFile = (env = process.env) => dataFile('words.json', env);

export function cleanWords(list) {
  if (!Array.isArray(list)) throw new Error('words: must be a list of texts');
  const out = [];
  for (const line of list) {
    if (typeof line !== 'string') throw new Error('words: every line must be a text');
    const parts = line.replace(/\s+/g, ' ').trim().split(ARROW);
    if (!parts[0] && parts.length === 1) continue;
    if (parts.length > 2 || parts.some((p) => !p)) throw new Error(`words: write "heard => meant", not "${line.trim()}"`);
    if (parts.some((p) => Array.from(p).length > LONGEST)) throw new Error(`words: at most ${LONGEST} characters each`);
    const text = parts.join(' => ');
    if (!out.includes(text)) out.push(text);
  }
  if (out.length > MAX_WORDS) throw new Error(`words: at most ${MAX_WORDS}`);
  return out;
}

// Claude's own name, which a speech model writes in many ways. "Cloud" is also a word of its own, so it is put right only where someone is asked to
// do something, or before "code": "让 cloud 跑测试", "ask cloud to", "cloud code"; never in "让 cloud run 重启" or "ask cloud storage".
const ITS_NAME = [
  [/克[劳老]德|科劳德|克洛德/g, 'Claude'],
  [/(?<![A-Za-z0-9_])(?:cloud|clawed|clode|clod) code(?![A-Za-z0-9_])/gi, 'Claude Code'],
  [/((?:让|叫)\s*)(?:cloud|clode|clod)(?![A-Za-z0-9_]|\s*(?:run|storage|functions?|sql|build|服务|平台|存储|函数|端)(?![A-Za-z]))/gi, '$1Claude'],
  [/(?<![A-Za-z0-9_])((?:have|ask|tell|let) )(?:cloud|clode|clod)(?= )(?! (?:run|storage|functions?|sql|build|services?|sync|providers?)(?![A-Za-z]) (?!the|all|a |my|it))/gi, '$1Claude'],
];
export const itsName = (text) => ITS_NAME.reduce((out, [p, to]) => out.replace(p, to), String(text ?? '')).replace(/(?<=\p{Script=Han})Claude(?=\p{Script=Han})/gu, ' Claude ');

export function createVocabulary({ file = defaultWordsFile(), report = () => {} } = {}) {
  let lines = loadList(file, cleanWords, report);
  const pairs = () => lines.map((l) => l.split(' => ')).filter((p) => p.length === 2);
  const readings = () => lines.filter((l) => !l.includes(' => ')).map((l) => READ.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]);
  // Words in Latin letters are changed as whole words, whatever their case; the longest first.
  function change(text, list) {
    let out = String(text ?? '');
    for (const [from, to] of [...list].sort((a, b) => b[0].length - a[0].length)) {
      const safe = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const start = /^[\w]/.test(from) ? '(?<![A-Za-z0-9_])' : '';
      const end = /[\w]$/.test(from) ? '(?![A-Za-z0-9_])' : '';
      out = out.replace(new RegExp(`${start}${safe}${end}`, 'gi'), () => to);
    }
    return out;
  }
  return {
    list: () => [...lines],
    set(list) {
      lines = cleanWords(list);
      saveList(file, lines);
    },
    // The names for the transcription's hint, in the spelling that is meant.
    names: () => [...new Set(lines.map((l) => (l.includes(' => ') ? l.split(' => ').at(-1) : (READ.exec(l)?.[1] ?? l))))],
    // What was heard, put right.
    fix: (text) => change(itsName(text), pairs()),
    // What is to be read aloud, spelled the way it sounds.
    read: (text) => change(text, readings()),
  };
}
