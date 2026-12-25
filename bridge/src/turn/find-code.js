// "在代码里找 login": the lines of the project that hold some words, without Claude. Where a thing is made comes before where it is used, and
// picking a line shows the ones around it.
import { grep } from '../git/grep.js';
import { pick, plural, strings } from '../i18n.js';

const AROUND = 4;
const SHOWN = 20;
const T = strings({
  title: ['代码里找到的', 'Found in the code'],
  noGit: ['这个项目没有用 Git，我找不了。', 'This project does not use Git, so I cannot look.'],
});
const PATTERNS = [
  /^(?:帮我)?(?:在|从)?(?:代码|项目|源码)(?:里面?|中)?(?:找一下|找找|搜一下|搜索|查一下|找|搜)[:：，, ]*(.+?)[。？?！!]*$/,
  /^(?:帮我)?(?:找一下|找找|搜一下|搜索|找|搜)(?:代码|项目|源码)(?:里面?|中)的?[:：，, ]*(.+?)[。？?！!]*$/,
  /^(?:帮我)?(?:看看|找一下)?(.+?) ?(?:这个)?(?:函数|方法|类|组件|变量)?(?:是)?在哪(?:里|儿)?定义的?[。？?！!]*$/,
  // A name out of the code, so that "登录在哪里用到" stays a question for Claude.
  /^(?:哪里|哪儿|哪些地方|什么地方|哪些文件)(?:用到?了?|用着|调用了?) ?([\w$.-]{2,40})[。？?！!]*$/,
  /^([\w$.-]{2,40}) ?(?:这个)?(?:函数|方法|类|组件|变量)?(?:是)?(?:在)?(?:哪里|哪儿|哪些地方)(?:被)?(?:用到?了?|调用了?)[。？?！!]*$/,
  /^([\w$.-]{2,40}) ?(?:这个)?(?:函数|方法|类|组件|变量)在哪(?:里|儿)?[。？?！!]*$/,
  /^(?:搜一下|搜索|搜) ?([\w$.-]{2,40})[。？?！!]*$/,
  /^where (?:is|are) (?:the )?([\w$.-]{2,40}) (?:function |class |method |component |variable )?(?:used|called)[.!?]*$/i,
  /^where (?:is|are) (.+?) defined[.!?]*$/i,
  /^(?:please )?(?:find|search for|look for) (.+?) in (?:the |my )?(?:code|project|source)[.!?]*$/i,
  /^(?:please )?search (?:the |my )?(?:code|project|source) for (.+?)[.!?]*$/i,
];
// Said like this, it is work for Claude: to find a bug, or to find something and then do more.
const WORK = /^(?:一个|一些|一下|几个|有没有|所有|哪|为什么|问题|the |an? |all |any |where |why |how |bugs?\b|errors?\b)|[，,；;]|然后|并且|\band then\b/i;
const MADE = /\b(?:function|class|def|func|fn|interface|type|struct|enum|const|let|var|export)\b/;

// The words to look for, or null.
export function readFindCode(text) {
  const said = String(text ?? '').trim();
  for (const p of PATTERNS) {
    const words = p.exec(said)?.[1]?.trim().replace(/^[「“"'`]|[」”"'`]$/g, '');
    if (words) return words.length > 60 || WORK.test(words) ? null : words;
  }
  return null;
}

// A name is said in words and written as one: "may log in" is mayLogIn, may_log_in or may-log-in.
function* spellings(words) {
  yield words;
  const parts = words.toLowerCase().split(/[\s_-]+/).filter(Boolean);
  if (parts.length < 2) return;
  for (const between of ['', '_', '-']) yield parts.join(between);
}

// files: createFiles. tell(text): puts a text on the watch.
export function createFindCode({ folderOf, files, tell }) {
  async function around(project, hit) {
    const { text } = await files.read(project, hit.file);
    const lines = (text ?? '').split('\n');
    const from = Math.max(0, hit.line - 1 - AROUND);
    const part = lines.slice(from, hit.line + AROUND);
    const pad = Math.min(...part.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)[0].length));
    tell(`${hit.file}:${hit.line}\n${part.map((l, i) => `${from + i + 1 === hit.line ? '>' : ' '}${l.slice(pad)}`).join('\n')}`);
  }
  // {voice, page?} for `offer` in turn/turn.js.
  return async function find(project, words) {
    let hits = [];
    try {
      for (const q of spellings(words)) {
        hits = (await grep(folderOf(project), q)).hits;
        if (hits.length) break;
      }
    } catch {
      return { voice: T.noGit };
    }
    if (!hits.length) return { voice: pick(`代码里没有找到 ${words}。`, `${words} is nowhere in the code.`) };
    const count = new Set(hits.map((h) => h.file)).size;
    const list = [...hits.filter((h) => MADE.test(h.text)), ...hits.filter((h) => !MADE.test(h.text))];
    return {
      voice: pick(`${count} 个文件里有 ${hits.length} 处。`, `${plural(hits.length, 'line')} in ${plural(count, 'file')}.`),
      page: () => ({
        title: T.title,
        items: list.slice(0, SHOWN).map((h) => ({ label: h.text, detail: `${h.file.split('/').at(-1)}:${h.line}`, run: () => around(project, h).catch((err) => tell(err.message)) })),
      }),
    };
  };
}
