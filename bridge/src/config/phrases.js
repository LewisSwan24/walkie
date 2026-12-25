// The phrases on the S3's list and on the page: things they often ask Claude, sent with one press. %APPDATA%\walkie\phrases.json is a
// list of texts; without it there are a few to begin with, in the language walkie speaks. One that begins with a project's name and a colon
// ("site: run the preview") is there in that project only, without the name, and before the others.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setAside } from './damaged.js';
import { pick } from '../i18n.js';
import { dataFile } from './home.js';

export const MAX_PHRASES = 20;
export const MAX_PHRASE = 300;

export function defaultPhrasesFile(env = process.env) {
  return dataFile('phrases.json', env);
}

const STARTERS = () =>
  pick(
    ['继续', '跑一遍测试，告诉我结果', '总结一下现在做到哪里了', '刚才改了什么，用两句话说', '看一下 git 状态，有没有没提交的', '提交现在的改动，写好提交说明', '检查一下刚才写的代码有没有问题', '下一步该做什么'],
    ['Continue', 'Run the tests and tell me the result', 'Sum up where things stand', 'What did you just change? Two sentences', 'Look at git status: is anything not committed?', 'Commit the changes with a good message', 'Check the code you just wrote for problems', 'What should be done next?'],
  );

export function cleanPhrases(list) {
  if (!Array.isArray(list)) throw new Error('phrases: must be a list of texts');
  const out = [];
  for (const p of list) {
    if (typeof p !== 'string') throw new Error('phrases: every phrase must be a text');
    const text = p.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    if (Array.from(text).length > MAX_PHRASE) throw new Error(pick(`一条常用回复最多 ${MAX_PHRASE} 个字`, `phrases: a phrase has at most ${MAX_PHRASE} characters`));
    if (!out.includes(text)) out.push(text);
  }
  if (out.length > MAX_PHRASES) throw new Error(pick(`常用回复最多 ${MAX_PHRASES} 条`, `phrases: at most ${MAX_PHRASES}`));
  return out;
}

export function createPhrases({ file = defaultPhrasesFile(), report = () => {}, read = readFileSync, write = writeFileSync, rename = renameSync, mkdir = mkdirSync } = {}) {
  let own = null; // their list, once there is one
  if (file) {
    try {
      own = cleanPhrases(JSON.parse(read(file, 'utf8')));
    } catch (err) {
      if (err.code !== 'ENOENT') report(`cannot use the phrases in ${file} (${err.code ?? err.message}); the starting ones are used${setAside(file)}`);
    }
  }
  const list = () => (own?.length ? [...own] : STARTERS());
  return {
    list,
    // The ones for `project`; `names` are all the projects, so that any other text with a colon in it stays a text.
    of(project, names) {
      const here = [];
      const all = [];
      for (const text of list()) {
        const m = /^([^:：]+?)\s*[:：]\s*(.+)$/.exec(text);
        if (!m || !names.includes(m[1])) all.push(text);
        else if (m[1] === project) here.push(m[2]);
      }
      return [...new Set([...here, ...all])];
    },
    // One more, at the end of the list.
    add(text) {
      const words = String(text).replace(/\s+/g, ' ').trim();
      const now = list();
      if (now.includes(words)) throw new Error(pick('已经有这个短语了', 'that phrase is there already'));
      if (Array.from(words).length > MAX_PHRASE) throw new Error(pick('这句太长了，存不成短语', 'that is too long for a phrase'));
      if (now.length >= MAX_PHRASES) throw new Error(pick('短语满了，先在页面上删掉几个', 'the phrases are full: take some out on the page first'));
      this.set([...now, words]);
    },
    set(list) {
      own = cleanPhrases(list);
      if (!file) return;
      mkdir(path.dirname(file), { recursive: true });
      write(`${file}.tmp`, `${JSON.stringify(own, null, 2)}\n`);
      rename(`${file}.tmp`, file);
    },
  };
}
