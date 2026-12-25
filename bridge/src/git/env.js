// "环境变量齐了吗": the names an example file asks for that the real one does not have, and files with keys that Git keeps. Only names are read out of
// these files: what stands behind the = never leaves this function.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pick, plural, strings } from '../i18n.js';
import { git } from './changes.js';
import { mayHoldKey } from './file-read.js';

const EXAMPLE = /^\.env\.(?:example|sample|template|dist|defaults)$|^(?:example|sample)\.env$/i;
const REAL = /^\.env(?:\.(?!example|sample|template|dist|defaults)[\w-]+)*$/i;
const PUBLIC = /\.(?:example|sample|template|dist|defaults)$|(?:^|\/)(?:example|sample)\.env$|\.pub$/i;
const PLACES = ['apps', 'packages', 'services']; // where a repository of several parts keeps them
const MOST_FOLDERS = 40;
const SHOWN = 20;
const T = strings({
  title: ['环境变量', 'Environment'],
  ask: ['让 Claude 说明怎么填', 'Have Claude explain them'],
  missing: ['没有', 'missing'],
  empty: ['空着', 'empty'],
  inGit: ['在 Git 里', 'kept in Git'],
  noExample: ['这个项目没有 .env.example 这样的样例文件，没法比较。', 'This project has no example file like .env.example to compare with.'],
});

// name -> whether something stands behind it.
export function readNames(text) {
  const names = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][\w.]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (m) names.set(m[1], !/^(?:|""|''|#.*)$/.test(m[2]));
  }
  return names;
}

function folders(root) {
  const out = [root];
  for (const place of PLACES) {
    try {
      for (const d of readdirSync(path.join(root, place), { withFileTypes: true })) if (d.isDirectory() && out.length < MOST_FOLDERS) out.push(path.join(root, place, d.name));
    } catch {
      // there is no such folder
    }
  }
  return out;
}
const small = (file) => {
  try {
    return statSync(file).size < 200_000 ? readFileSync(file, 'utf8') : '';
  } catch {
    return '';
  }
};

// {examples, missing: [{name, where, empty}], inGit: [file]}. where: the example file that asks for it. A name that the example itself leaves empty may be empty.
export async function checkEnv(root, options) {
  let examples = 0;
  const missing = [];
  for (const folder of folders(root)) {
    let files;
    try {
      files = readdirSync(folder);
    } catch {
      continue;
    }
    const asks = files.filter((f) => EXAMPLE.test(f));
    if (!asks.length) continue;
    examples += asks.length;
    const has = new Map();
    for (const f of files.filter((x) => REAL.test(x))) for (const [name, filled] of readNames(small(path.join(folder, f)))) has.set(name, filled || Boolean(has.get(name)));
    for (const f of asks) {
      const where = path.relative(root, path.join(folder, f)).replaceAll('\\', '/');
      for (const [name, filled] of readNames(small(path.join(folder, f)))) {
        if (missing.some((x) => x.name === name && path.posix.dirname(x.where) === path.posix.dirname(where))) continue;
        if (!has.has(name)) missing.push({ name, where, empty: false });
        else if (filled && !has.get(name)) missing.push({ name, where, empty: true });
      }
    }
  }
  const kept = await git(root, ['ls-files', '-z', '--', '.'], options).catch(() => '');
  return { examples, missing, inGit: kept.split('\0').filter((f) => f && mayHoldKey(f) && !PUBLIC.test(f)) };
}

// {voice, page?} for `offer` in turn/turn.js. ask(text): sends it to Claude. tell(text): puts a text on the watch.
export function envText({ examples, missing, inGit }, { ask, tell }) {
  const said = [];
  if (inGit.length) said.push(pick(`注意，Git 里有 ${inGit.length} 个可能放密钥的文件：${path.posix.basename(inGit[0])}。`, `Careful: Git keeps ${plural(inGit.length, 'file')} that may hold keys: ${path.posix.basename(inGit[0])}.`));
  if (!examples) said.push(T.noExample);
  else if (!missing.length) said.push(pick('样例里要的环境变量都有了。', 'Every variable in the example is there.'));
  else said.push(pick(`还差 ${missing.length} 个：${missing.slice(0, 3).map((m) => m.name).join('、')}${missing.length > 3 ? ' 等' : ''}。`, `${missing.length} to fill in: ${missing.slice(0, 3).map((m) => m.name).join(', ')}${missing.length > 3 ? ' and more' : ''}.`));
  const voice = said.join(pick('', ' '));
  if (!missing.length && !inGit.length) return { voice };
  const names = missing.slice(0, SHOWN).map((m) => m.name).join(pick('、', ', '));
  return {
    voice,
    page: () => ({
      title: T.title,
      items: [
        ...(missing.length ? [{ label: T.ask, run: () => ask(pick(`这些环境变量还没有填：${names}。看看代码里怎么用它们，告诉我每个是做什么的、去哪里拿、哪些本地开发可以不填。不要读也不要改 .env 文件。`, `These environment variables are not filled in: ${names}. See how the code uses them and tell me what each is for, where to get it, and which can stay empty for local work. Do not read or change the .env file.`)) }] : []),
        ...inGit.slice(0, SHOWN).map((f) => ({ label: f, detail: T.inGit, run: () => tell(pick(`${f}\n这个文件在 Git 里，看得到仓库的人就看得到它。如果里面真有密钥，换一个新的，再把文件从 Git 里拿掉。`, `${f}\nThis file is kept in Git, so whoever sees the repository sees it. If it really holds a key, get a new key, then take the file out of Git.`)) })),
        ...missing.slice(0, SHOWN).map((m) => ({ label: m.name, detail: m.empty ? T.empty : T.missing, run: () => tell(`${m.name}\n${m.empty ? T.empty : T.missing}\n${m.where}`) })),
      ],
    }),
  };
}
