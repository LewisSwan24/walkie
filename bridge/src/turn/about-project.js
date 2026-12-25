// "这个项目是做什么的", "what is this project": its own words, from package.json or pyproject.toml and the first paragraph of the README.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pick, strings } from '../i18n.js';

const LONGEST = 260;
const T = strings({
  none: ['这个项目没有写介绍，README 和 package.json 里都没有。', 'This project does not say what it is, neither in a README nor in package.json.'],
  whole: ['读 README', 'Read the README'],
  ask: ['让 Claude 介绍', 'Have Claude explain it'],
  askText: ['用几句话说说这个项目是做什么的、怎么启动，不要改任何东西。', 'Tell me in a few sentences what this project does and how to start it. Change nothing.'],
});

const read = (folder, file) => readFile(path.join(folder, file), 'utf8').catch(() => '');
async function manifest(folder) {
  try {
    return JSON.parse((await read(folder, 'package.json')).replace(/^\uFEFF/, '')) ?? {};
  } catch {
    return {};
  }
}

// The first paragraph of a README that is a sentence: no heading, badge, picture, list, table or row of links.
export function firstWords(markdown) {
  let fenced = false;
  for (const block of String(markdown ?? '').split(/\r?\n\s*\r?\n/)) {
    const marks = block.match(/^\s*(?:```|~~~)/gm)?.length ?? 0;
    const inside = fenced;
    if (marks % 2) fenced = !fenced;
    if (inside || marks) continue;
    const plain = block
      .replace(/^#{1,6}\s.*$/gm, '')
      .replace(/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/g, '')
      .replace(/\[\s*\]\([^)]*\)/g, '')
      .replace(/<[^>]+>/g, '');
    if (/^\s*(?:[-*+|]|\d+\.)\s/.test(plain)) continue;
    const linkless = plain.replace(/\[[^\]]*\]\([^)]*\)/g, '').replace(/[\s|·•,，。.()（）-]+/g, '');
    const words = plain.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^\s*>\s?/gm, '').replace(/[*_`]+/g, '').replace(/\s+/g, ' ').trim();
    if (linkless.length >= 8 && words.length >= 12) return words;
  }
  return '';
}

const short = (words) => {
  if (words.length <= LONGEST) return words;
  const cut = words.slice(0, LONGEST);
  const end = Math.max(cut.lastIndexOf('。'), cut.lastIndexOf('. '), cut.lastIndexOf('！'), cut.lastIndexOf('？'));
  return end > 40 ? cut.slice(0, end + 1) : `${cut}…`;
};

// readme(): {text} of the README in their language, or it throws. aloud(text), ask(text): what the rows do.
export async function aboutProject(folder, { name, readme, aloud, ask }) {
  const doc = await Promise.resolve().then(readme).catch(() => null);
  // What stands above the first section is the introduction; a paragraph further down only when nothing else says it.
  const top = firstWords(doc?.text?.split(/^##\s/m)[0]);
  const written = top || (await manifest(folder)).description || /^description\s*=\s*"((?:[^"\\]|\\.)*)"/m.exec(await read(folder, 'pyproject.toml'))?.[1] || firstWords(doc?.text);
  return {
    voice: written ? `${name}${pick('：', ': ')}${short(String(written))}` : T.none,
    page: () => ({
      title: name,
      ...(written ? { text: short(String(written)) } : {}),
      items: [...(doc ? [{ label: T.whole, run: () => aloud(doc.text) }] : []), { label: T.ask, run: () => ask(T.askText) }],
    }),
  };
}
