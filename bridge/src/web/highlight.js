// Code in an answer, easier to read: comments step back, words of the language stand out, strings are set apart. One pass over the text with what
// most languages have in common; nothing is understood, so a line that is read wrongly only looks a little different. Runs in the page and in Node.
const WORDS = {
  js: 'as async await break case catch class const continue default delete do else export extends finally for from function get if import in instanceof interface let new null of return set static super switch this throw true false try type typeof undefined var void while yield enum implements private public readonly',
  py: 'and as assert async await break class continue def del elif else except False finally for from global if import in is lambda None nonlocal not or pass raise return True try while with yield self match case',
  go: 'break case chan const continue default defer else fallthrough for func go goto if import interface map nil package range return select struct switch type var true false',
  rs: 'as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while',
  c: 'auto bool break case char class const constexpr continue default delete do double else enum explicit extern false float for if inline int long namespace new nullptr operator private protected public return short signed sizeof static struct switch template this throw true try catch typedef typename union unsigned using virtual void volatile while final fun val var when override package import null string var foreach async await',
  sh: 'if then else elif fi for in do done while until case esac function return export local echo exit set cd',
  sql: 'select from where and or not null insert into values update set delete create table index view join left right inner outer on group by order having limit offset as distinct union all primary key foreign references default',
};
const ALIKE = { javascript: 'js', jsx: 'js', ts: 'js', tsx: 'js', typescript: 'js', mjs: 'js', json: 'js', jsonc: 'js', python: 'py', golang: 'go', rust: 'rs', cpp: 'c', 'c++': 'c', h: 'c', hpp: 'c', cc: 'c', cs: 'c', csharp: 'c', java: 'c', kotlin: 'c', kt: 'c', swift: 'c', php: 'c', bash: 'sh', shell: 'sh', zsh: 'sh', powershell: 'sh', ps1: 'sh', yaml: 'sh', yml: 'sh', toml: 'sh', dockerfile: 'sh', ruby: 'py', rb: 'py' };
const HASH = new Set(['py', 'sh']); // where # begins a comment
const LONGEST = 40_000;

const STRING = String.raw`"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'`;
const rules = new Map();
function ruleOf(kind) {
  if (!rules.has(kind)) {
    const comment = kind === 'sql' ? String.raw`--[^\n]*|/\*[\s\S]*?\*/` : HASH.has(kind) ? String.raw`(?<![\w$&])#[^\n]*` : String.raw`(?<!:)//[^\n]*|/\*[\s\S]*?\*/`;
    const strings = kind === 'js' ? `${STRING}|\`(?:[^\`\\\\]|\\\\.)*\`` : kind === 'py' ? `"""[\\s\\S]*?"""|'''[\\s\\S]*?'''|${STRING}` : STRING;
    rules.set(kind, new RegExp(`(${comment})|(${strings})|\\b(${WORDS[kind].split(' ').join('|')})\\b|\\b(\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?|0x[\\da-f]+)\\b`, kind === 'sql' ? 'gi' : 'g'));
  }
  return rules.get(kind);
}
const CLASS = [null, 'c-note', 'c-text', 'c-word', 'c-num'];

// [{text, kind}], the kind being a class name or null. Joined they are the text again. Null when the language is not one of these.
export function highlight(text, lang) {
  const name = String(lang ?? '').toLowerCase();
  const kind = WORDS[name] ? name : ALIKE[name];
  if (!kind || text.length > LONGEST) return null;
  const out = [];
  let from = 0;
  for (const m of text.matchAll(ruleOf(kind))) {
    if (!m[0]) continue;
    if (m.index > from) out.push({ text: text.slice(from, m.index), kind: null });
    out.push({ text: m[0], kind: CLASS[[1, 2, 3, 4].find((n) => m[n] !== undefined)] });
    from = m.index + m[0].length;
  }
  if (from < text.length) out.push({ text: text.slice(from), kind: null });
  return out;
}

// The same, a line at a time: [[{text, kind}]].
export function linesOf(text, lang) {
  const out = [[]];
  for (const p of highlight(text, lang) ?? [{ text, kind: null }]) {
    p.text.split('\n').forEach((t, i) => {
      if (i) out.push([]);
      if (t) out.at(-1).push({ text: t, kind: p.kind });
    });
  }
  return out;
}
