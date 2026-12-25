// "login.js 的提交记录", "谁改过 login.js", "who changed login.js": the commits that changed one file, without Claude. The file has to be named with
// its ending; a name that is no file of the project is a sentence for Claude.
import { pick, plural } from '../i18n.js';
import { number } from './when.js';

const FILE = String.raw`([\p{L}\p{N}_\-./\\ ]*?[\p{L}\p{N}_\-] ?(?:\.|点| dot ) ?[a-z][a-z0-9]{0,9})`;
const PATTERNS = [
  new RegExp(`^(?:看看|看一下|说说)?${FILE} ?(?:这个文件)?(?:的)?(?:提交记录|提交历史|修改记录|修改历史|改动记录|历史|记录)$`, 'iu'),
  new RegExp(`^(?:最近|上次|最后)?(?:是)?谁(?:最近|上次|最后)?(?:改|动)(?:的|过|了|过了) ?${FILE}$`, 'iu'),
  new RegExp(`^${FILE} ?(?:这个文件)?(?:最近|上次|最后)?(?:一次)?(?:是)?(?:谁|什么时候)(?:改|动)(?:的|过|过的)$`, 'iu'),
  new RegExp(`^(?:who (?:last )?changed|when did (?:we|i) (?:last )?change|(?:show (?:me )?)?(?:the )?(?:history|commits|log) (?:of|for)) (?:the file )?${FILE}$`, 'iu'),
  new RegExp(`^(?:who|when was) ${FILE} (?:last )?changed$`, 'iu'),
  new RegExp(`^(?:是)?谁写(?:的|了) ?${FILE}$|^who wrote ${FILE}$`, 'iu'),
  new RegExp(`^${FILE} ?(?:这个文件)?是谁写的$`, 'iu'),
];

const CHANGED = [
  new RegExp(`^(?:看看|看一下|说说)?${FILE} ?(?:这个文件)?(?:里)?(?:现在|刚才|刚刚)?(?:都)?(?:改了(?:什么|哪些(?:地方)?|哪里|哪几行|啥)|(?:的)?改动)$`, 'iu'),
  new RegExp(`^(?:what (?:has )?changed in|what did (?:you|claude|we) change in|(?:show (?:me )?)?(?:the )?(?:changes|diff) (?:in|of|for|to)) (?:the file )?${FILE}$`, 'iu'),
];

// "看看 login.js", "打开 login.js", "show me login.js".
const SHOWS = [
  new RegExp(`^(?:帮我|请|给我)?(?:看看|看一下|看下|打开|打开一下|读一下|给我看看?|显示)(?:文件)? ?${FILE}(?: ?(?:这个)?文件)?$`, 'iu'),
  new RegExp(`^(?:please )?(?:show(?: me)?|open(?: up)?|read(?: me)?|look at|let me see) (?:the file )?${FILE}$`, 'iu'),
  new RegExp(`^${FILE} ?(?:这个文件)?(?:有多少行|有多长|里(?:面)?(?:有|是|写了)什么)$`, 'iu'),
  new RegExp(`^how (?:long|big) is ${FILE}$`, 'iu'),
  new RegExp(`^${FILE} ?(?:这个文件)?在哪(?:里|儿|个文件夹(?:里)?)?$`, 'iu'),
  new RegExp(`^where(?: is|'s) (?:the file )?${FILE}$`, 'iu'),
];
// "看看 login.js 第 40 行", "line 40 of login.js", as an error names it: the file first in the pattern, or the line.
const AT = [
  [new RegExp(`^(?:帮我|请|给我)?(?:看看|看一下|看下|打开|读一下|跳到)? ?${FILE} ?(?:这个文件)?(?:的)? ?第? ?([\\d零一二两三四五六七八九十百]+) ?行(?:附近|左右)?(?:是什么|写了什么|有什么)?$`, 'iu'), 1, 2],
  [new RegExp(`^(?:please )?(?:show(?: me)?|open|read(?: me)?|look at|go to|jump to)? ?${FILE}(?:,? (?:at |on )?line (\\d+)|:(\\d+)(?::\\d+)?)$`, 'iu'), 1, 2, 3],
  [new RegExp(`^(?:please )?(?:show(?: me)?|open|read(?: me)?|look at|go to|jump to|what(?:'s| is) (?:on|at|in))? ?line (\\d+) (?:of|in) (?:the file )?${FILE}$`, 'iu'), 2, 1],
];
// {name, line}, or null.
export function readFileLine(text) {
  const said = plain(text);
  for (const [p, file, ...line] of AT) {
    const m = p.exec(said);
    const n = m && Math.round(number(line.map((i) => m[i]).find(Boolean)));
    if (n > 0) return { name: tidy(m[file]), line: n };
  }
  return null;
}
export const readFileShow = (text) => named(text, SHOWS);

// The name of the file as it is written, or null.
export const readFileLog = (text) => named(text, PATTERNS);
// "login.js 改了什么", "what changed in login.js": what is not committed yet.
export const readFileChange = (text) => named(text, CHANGED);

const plain = (text) => String(text ?? '').trim().replace(/[。？?！!]+$|\.+$/gu, '');
const tidy = (name) => name.trim().replace(/ ?(?:点| dot ) ?(?=[a-z][a-z0-9]{0,9}$)/iu, '.').replaceAll('\\', '/');

function named(text, patterns) {
  const said = plain(text);
  for (const p of patterns) {
    const name = p.exec(said)?.slice(1).find(Boolean);
    if (name) return tidy(name);
  }
  return null;
}

// Some lines before it and more after it, each with its number; the one they asked for is marked.
const BEFORE = 6;
const AFTER = 14;
function around(all, line) {
  const from = Math.max(1, line - BEFORE);
  return all.slice(from - 1, line + AFTER).map((l, i) => `${from + i === line ? '>' : ' '}${from + i} ${l}`).join('\n');
}

// The changed lines of a diff, without what Git writes above them.
const MOST_SHOWN = 6000;
const lines = (diff) => diff.split('\n').filter((l) => !/^(?:diff --git|index [0-9a-f]|--- |\+\+\+ |(?:new|deleted|old) (?:file )?mode|\\ No newline)/.test(l)).map((l) => l.replace(/^@@ .*? @@ ?/, '… ')).join('\n').trim();

// files: createFiles. tell(text): puts a text on the watch. {voice, page?}, or null when there is no such file.
// changes: {read, diff} of what is not committed. With `open`, that comes first, and the history when there is nothing.
export function createFileLog({ files, tell, when, changes = null, ask = null, openHere = null }) {
  return async function fileLog(project, name, { open: uncommitted = false, card = false, line = 0 } = {}) {
    // "log in.js" is how a transcriber may write login.js.
    const tries = [...new Set([name, name.replace(/ /g, ''), name.replace(/ /g, '-'), name.replace(/ /g, '_')])];
    const wanted = (f) => tries.some((t) => f.toLowerCase() === t.toLowerCase() || f.toLowerCase().endsWith(`/${t.toLowerCase()}`));
    const found = [];
    for (const t of tries) for (const f of await files.find(project, t)) if (wanted(f) && !found.includes(f)) found.push(f);
    if (!found.length) return null;
    const open = async (file) => {
      const r = await of(file);
      return r.page ?? (() => ({ title: file.split('/').at(-1), text: r.voice, items: [] }));
    };
    // What there is to do with one file: its text, its history, Claude, and the editor on the PC.
    const cardOf = async (file) => {
      const short = file.split('/').at(-1);
      let text = null;
      let why = '';
      try {
        ({ text } = await files.read(project, file));
      } catch (err) {
        why = err.message; // it may hold a key, or is too large
      }
      const all = text === null ? [] : text.replace(/\n$/, '').split('\n');
      const count = all.length;
      const inside = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '';
      const there = line > 0 && line <= count;
      const said = !text || !line ? '' : there ? pick(`${short} 第 ${line} 行：${all[line - 1].trim() || '空行'}`, `${short}, line ${line}: ${all[line - 1].trim() || 'empty'}`) : pick(`${short} 只有 ${count} 行。`, `${short} has only ${plural(count, 'line')}.`);
      return {
        voice: why || said || (text === null ? pick(`${short} 是图片。`, `${short} is a picture.`) : pick(`${short}${inside ? `，在 ${inside} 里` : ''}，${count} 行。`, `${short}${inside ? ` in ${inside}` : ''}, ${plural(count, 'line')}.`)),
        page: () => ({
          title: short,
          all: true,
          items: [
            ...(there ? [{ label: pick(`第 ${line} 行附近`, `Around line ${line}`), detail: all[line - 1].trim().slice(0, 60), run: () => tell(around(all, line)) }] : []),
            ...(text ? [{ label: pick('看内容', 'Its text'), detail: pick(`${count} 行`, plural(count, 'line')), run: () => tell(text.length > MOST_SHOWN ? `${text.slice(0, MOST_SHOWN)}\n…` : text) }] : []),
            { label: pick('提交记录', 'Its commits'), load: () => open(file) },
            ...(ask ? [{ label: pick('让 Claude 讲讲', 'Have Claude explain it'), run: () => ask(pick(`讲讲 ${file} 是做什么的，分几块，要注意什么。不要改任何东西。`, `Tell me what ${file} does, its main parts and what to watch out for. Change nothing.`)) }] : []),
            ...(openHere && !why ? [{ label: pick('在电脑上打开', 'Open it on the PC'), run: () => tell(openHere(project, file, there ? line : 0)) }] : []),
          ],
        }),
      };
    };
    if (uncommitted && changes) {
      const list = (await changes.read(project)).files ?? [];
      const now = found.filter((f) => list.some((c) => c.path === f));
      if (now.length === 1) {
        const short = now[0].split('/').at(-1);
        const text = lines((await changes.diff(project, now[0])).text);
        const count = (sign) => text.split('\n').filter((l) => l.startsWith(sign)).length;
        return { voice: pick(`${short} 加了 ${count('+')} 行，删了 ${count('-')} 行，还没提交。`, `${short} has ${plural(count('+'), 'line')} added and ${count('-')} removed, not committed yet.`), screen: `${now[0]}\n${text}` };
      }
    }
    const of = async (file) => {
      const { ok, commits } = await files.history(project, file);
      const short = file.split('/').at(-1);
      if (ok === false) return { voice: pick('这个项目没有用 Git，或者还没有提交过。', 'This project does not use Git, or has no commit yet.') };
      if (!commits.length) return { voice: pick(`${short} 还没有提交过。`, `${short} has never been committed.`) };
      const [last] = commits;
      const people = [...new Set(commits.map((c) => c.who))];
      return {
        voice: [
          pick(`${short} 最后一次是 ${last.who} 改的，${when(last.at)}：${last.subject}。`, `${last.who} changed ${short} last, ${when(last.at)}: ${last.subject}.`),
          commits.length > 1 ? pick(`${commits.length >= 20 ? '最近 20' : `一共 ${commits.length}`} 次提交，${people.length} 个人改过。`, `${commits.length >= 20 ? 'The last 20 commits' : plural(commits.length, 'commit')} by ${people.length === 1 ? 'one person' : `${people.length} people`}.`) : '',
        ].filter(Boolean).join(pick('', ' ')),
        page: () => ({
          title: short,
          items: commits.map((c) => ({ label: c.subject, detail: `${people.length > 1 ? `${c.who} ` : ''}${when(c.at)}`, run: () => files.history(project, file, c.hash).then(({ text }) => tell(`${c.subject}\n${lines(text)}`), (err) => tell(err.message)) })),
        }),
      };
    };
    if (found.length === 1) return card ? cardOf(found[0]) : of(found[0]);
    // The same name in more folders: they pick.
    return {
      voice: pick(`有 ${found.length} 个这样的文件，看哪个？`, `There are ${found.length} files with that name. Which one?`),
      page: () => ({ title: pick('哪个文件', 'Which file'), items: found.slice(0, 20).map((f) => ({ label: f, load: async () => (card ? (await cardOf(f)).page : open(f)) })) }),
    };
  };
}
