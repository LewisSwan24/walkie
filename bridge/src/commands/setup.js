// `walkie setup`: the first start, asked one thing at a time in the terminal: the language, Claude Code, the speech keys, the projects, the
// S3 and its pairing. Everything can be left out and done later; running it again changes only what is answered.
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { loadConfig } from '../config/config.js';
import { defaultKeysFile, KEY_NAMES, loadKeys } from '../config/keys.js';
import { loadPairKey } from '../config/pairkey.js';
import { loadProjects } from '../config/projects.js';
import { createStateStore } from '../config/state.js';
import { UsageError } from '../dev/args.js';
import { language, pick, setLanguage } from '../i18n.js';
import { findS3Port } from '../link/serial.js';
import { readSecret } from '../prompt.js';
import { checkClaude, checkNode, checkPair } from './checks.js';
import { show } from './doctor.js';
import { addProject, nameFor, suggestFolders } from './projects.js';

export function parseSetup(argv) {
  if (argv.length) throw new UsageError(`${argv[0]} is not something walkie setup takes`);
  return { command: 'setup' };
}

async function ask(question) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}

const yes = async (question, standard = true) => {
  const said = (await ask(`${question} ${standard ? '[Y/n]' : '[y/N]'} `)).toLowerCase();
  return said ? ['y', 'yes', '是', '好', '1'].includes(said) : standard;
};

// Puts one key in keys.env: in place of the line that names it, or at the end. The other lines stay as they are.
export function saveKey(name, value, file = defaultKeysFile()) {
  if (!file) throw new Error('there is nowhere to keep keys: %APPDATA% is not set');
  if (/[\r\n"']/.test(value)) throw new Error(pick('key 里不能有引号和换行', 'a key holds no quotes or line breaks'));
  mkdirSync(path.dirname(file), { recursive: true });
  let text = '';
  try {
    text = readFileSync(file, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  const line = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*=.*$`, 'm');
  if (line.test(text)) {
    writeFileSync(`${file}.tmp`, text.replace(line, () => `${name}="${value}"`), { mode: 0o600 });
    renameSync(`${file}.tmp`, file);
  } else {
    appendFileSync(file, `${text && !text.endsWith('\n') ? '\n' : ''}${name}="${value}"\n`, { mode: 0o600 });
  }
}

async function chooseLanguage(say) {
  const now = language() === 'en' ? '2' : '1';
  const said = await ask(`语言 / Language: 1 中文, 2 English [${now}] `);
  const lang = { 1: 'zh', 2: 'en' }[said || now] ?? language();
  setLanguage(lang);
  createStateStore({ report: say }).setPref('language', lang);
}

async function keys(say) {
  say(pick('\n说话要用 OpenAI 或 Gemini 的 key 来识别和朗读，有一个就能用，两个都有时一个坏了会自动换另一个。', '\nHearing and speaking need a key for OpenAI or Gemini. One is enough; with both, the second steps in when the first fails.'));
  say(pick(`key 存在这台电脑的 ${defaultKeysFile()}，输入时不显示。直接回车就跳过。`, `They are kept in ${defaultKeysFile()} on this PC. What you type is not shown. Press Enter to skip.`));
  const have = loadKeys();
  for (const name of KEY_NAMES) {
    const value = (await readSecret(`${name}${have[name] ? pick('（已经有了，回车保留）', ' (there is one: Enter keeps it)') : ''}: `)).trim();
    if (!value) continue;
    saveKey(name, value);
    say(pick(`${name} 存好了。`, `${name} is saved.`));
  }
}

async function projects(say) {
  let known = [];
  try {
    known = loadProjects();
  } catch {
    // none yet
  }
  say(known.length ? pick(`\n已经有的项目：${known.map((p) => p.name).join('、')}`, `\nYour projects: ${known.map((p) => p.name).join(', ')}`) : pick('\n告诉 walkie 你的项目在哪里，说“切到某某”就能换。', '\nTell walkie where your projects are. Saying "switch to…" changes between them.'));
  for (;;) {
    const near = suggestFolders({ known });
    if (near.length) {
      say(pick('最近用过 Claude Code 的文件夹：', 'Folders you used Claude Code in lately:'));
      near.forEach((s, i) => say(`  ${i + 1}  ${s.folder}`));
    }
    const said = await ask(near.length ? pick('输入编号或者文件夹的路径，回车结束：', 'A number or a path, or Enter when done: ') : pick('文件夹的路径，回车结束：', 'The path of a folder, or Enter when done: '));
    if (!said) {
      if (known.length) return;
      say(pick('没有项目 walkie 就没法开始，以后用 walkie projects add <文件夹> 加。', 'walkie needs one project to start. Add it later with walkie projects add <folder>.'));
      return;
    }
    const folder = near[Number(said) - 1]?.folder ?? said.replace(/^"|"$/g, '');
    const name = (await ask(pick(`名字 [${nameFor(folder)}]：`, `Name [${nameFor(folder)}]: `))) || null;
    const aliases = (await ask(pick('你平时怎么叫它？几个叫法用逗号分开，回车跳过：', 'What do you call it when you talk? Separate names with commas, or press Enter: '))).split(/[,，、]/).map((a) => a.trim()).filter(Boolean);
    try {
      const p = addProject({ folder, name, aliases });
      known.push(p);
      const also = p.aliases.length ? pick(`，也可以叫它${p.aliases.map((a) => `「${a}」`).join('、')}`, `, which you can also call ${p.aliases.join(', ')}`) : '';
      say(pick(`加好了 ${p.name}${also}。`, `Added ${p.name}${also}.`));
    } catch (err) {
      say(err.message);
    }
  }
}

async function walkie(say, pair) {
  const port = await findS3Port().catch(() => null);
  if (loadPairKey()) return show(checkPair(), say);
  if (!port) {
    say(pick('\n没看到手表。用 USB 线插上 M5StickS3，写好固件（node tools/flash.mjs），再运行 walkie pair 配对。', '\nNo walkie on USB. Plug in the M5StickS3, write the firmware (node tools/flash.mjs), then run walkie pair.'));
    return;
  }
  if (await yes(pick(`\n手表在 ${port}。现在配对吗？配对后连接是加密的，也才能不插线用。`, `\nThe walkie is on ${port}. Pair now? The link is sealed from then on, and only then works without the cable.`))) await pair();
}

export async function setupCommand({ pair, say = console.log, err = console.error }) {
  if (!process.stdin.isTTY) {
    err('walkie setup asks questions: run it in a terminal');
    return 2;
  }
  try {
    setLanguage(createStateStore().pref('language') ?? loadConfig().language);
    await chooseLanguage(say);
    say('');
    show(checkNode(), say);
    show(await checkClaude(loadConfig().claude.command), say);
    await keys(say);
    await projects(say);
    await walkie(say, pair);
    say(pick('\n好了。运行 walkie 开始，出了问题运行 walkie doctor。', '\nDone. Run walkie to start, and walkie doctor when something is wrong.'));
    return 0;
  } catch (e) {
    err(e.message);
    return 1;
  }
}
