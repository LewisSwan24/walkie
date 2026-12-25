// A look over what is about to be committed, for what nobody wants in a commit: keys, conflict marks, a test left on `.only`, a breakpoint, a very
// large file. It is asked for by voice ("可以提交吗"), stands on the page above the changes, and when Claude asks to commit, a key or a conflict
// turns that request red (perm/decide.js). It adds care and takes none away: finding nothing does not mean that there is nothing.
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { pick, plural, strings } from '../i18n.js';
import { git, readChanges } from './changes.js';
import { mayHoldKey } from './file-read.js';

const LARGE = 5_000_000; // bytes
const MOST_READ = 400_000;
const SHOWN = 12;
const NOT_REAL = /example|placeholder|dummy|fake|sample|changeme|your[-_ ]|x{6}|\*{4}|<[a-z_ -]+>|process\.env|os\.environ|getenv|\$\{/i;

const KEYS = [
  /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b|\bgithub_pat_[A-Za-z0-9_]{50,}\b/,
  /\bsk-(?:[a-z]+-)*[A-Za-z0-9_-]{24,}/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bxox[abposr]-[A-Za-z0-9-]{20,}/,
  /\b[sr]k_live_[A-Za-z0-9]{20,}/,
  /\bnpm_[A-Za-z0-9]{36}\b/,
  /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}/,
  /\b[a-z]+:\/\/[^\s:/@]+:[^\s:/@]{6,}@[^\s/]+/i,
  /(?:password|passwd|secret|token|api[-_]?key)["']?\s*[:=]\s*["'](?=[^"']*\d)(?=[^"']*[A-Za-z])[^"'\s]{16,}["']/i,
];
const T = strings({
  secret: ['像密钥', 'looks like a key'],
  keyFile: ['这个文件通常放密钥', 'a file that usually holds keys'],
  conflict: ['冲突还没解决', 'a conflict that is not solved'],
  only: ['测试只跑这一个（.only）', 'only this test would run (.only)'],
  debug: ['留下的断点', 'a breakpoint left in'],
  large: ['文件很大', 'a very large file'],
  title: ['提交之前', 'Before you commit'],
  commit: ['提交改动', 'Commit the changes'],
  changed: ['看改了哪些文件', 'See which files changed'],
  fix: ['让 Claude 处理', 'Have Claude see to it'],
  noGit: ['这个项目没有用 Git。', 'This project does not use Git.'],
  nothing: ['没有要提交的改动。', 'There is nothing to commit.'],
  keysTitle: ['像密钥的地方', 'What looks like a key'],
  notYet: ['还没提交', 'not committed yet'],
  noKeys: ['没提交的改动和没推送的提交都看过了，没有发现密钥。已经推送的没有看。', 'I looked at what is not committed and at the commits that are not pushed, and found no keys. What was pushed I did not look at.'],
  noKeysHere: ['没提交的改动里没有发现密钥。没推送的提交这次没看成。', 'I found no keys in what is not committed. The commits that are not pushed could not be read this time.'],
});
export const GRAVE = new Set(['secret', 'keyFile', 'conflict']);

// What one added line gives away, or null.
export function lookAtLine(file, line) {
  if (/^(?:<<<<<<<|>>>>>>>)(?: |$)/.test(line)) return 'conflict';
  if (!NOT_REAL.test(line) && KEYS.some((k) => k.test(line))) return 'secret';
  if (/\.(?:test|spec)\.|(?:^|\/)(?:tests?|__tests__|spec)\//.test(file) && /\b(?:describe|it|test|suite)\.only\(/.test(line)) return 'only';
  if (/^\s*(?:debugger;?|import pdb; ?pdb\.set_trace\(\)|pdb\.set_trace\(\)|breakpoint\(\)|binding\.pry|byebug)\s*$/.test(line)) return 'debug';
  return null;
}

// The added lines of a diff: [{file, line, text}].
function* added(diff) {
  let file = '';
  let n = 0;
  let inside = false; // in a hunk, where a line of the text may itself begin with +++
  for (const row of diff.split('\n')) {
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(row);
    if (hunk) [n, inside] = [Number(hunk[1]), true];
    else if (row.startsWith('diff --git ')) inside = false;
    else if (!inside) file = /^\+\+\+ (?:b\/)?(.+?)\t?$/.exec(row)?.[1] ?? file;
    else if (row.startsWith('+')) yield { file, line: n++, text: row.slice(1) };
    else if (row.startsWith(' ')) n++;
  }
}

// staged: only what `git add` was given; otherwise everything that is not committed, new files too. {ok, files, found: [{kind, file, line}]}, the grave ones
// first. A line that looks like a key is named by its place and never repeated.
export async function preflight(folder, { staged = false, ...options } = {}) {
  const c = await readChanges(folder, options);
  if (!c.ok) return { ok: false, files: 0, found: [] };
  const diff = await git(folder, ['diff', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', ...(staged ? ['--cached'] : []), 'HEAD', '--', '.'], options).catch(() => '');
  const found = [];
  const seen = new Set();
  const add = (kind, file, line = 0) => {
    const key = `${kind} ${file}`;
    if (seen.has(key)) return; // one of a kind for each file
    seen.add(key);
    found.push({ kind, file, line });
  };
  const files = new Set();
  for (const { file, line, text } of added(diff)) {
    files.add(file);
    const kind = lookAtLine(file, text);
    if (kind) add(kind, file, line);
  }
  const top = (await git(folder, ['rev-parse', '--show-toplevel'], options).catch(() => folder)).trim();
  for (const f of c.files) {
    if (f.kind === 'deleted' || (staged && !files.has(f.path))) continue;
    if (f.kind === 'conflict') add('conflict', f.path);
    if (f.kind === 'new' && mayHoldKey(f.path)) add('keyFile', f.path);
    const at = path.join(top, f.path);
    const size = (await stat(at).catch(() => null))?.size ?? 0;
    if (size > LARGE) add('large', f.path);
    else if (f.untracked && size <= MOST_READ) {
      const data = await readFile(at).catch(() => Buffer.alloc(0));
      if (!data.subarray(0, 8000).includes(0)) data.toString('utf8').split('\n').forEach((text, i) => {
        const kind = lookAtLine(f.path, text);
        if (kind) add(kind, f.path, i + 1);
      });
    }
  }
  return { ok: true, files: c.files.length + c.more, found: [...found.filter((f) => GRAVE.has(f.kind)), ...found.filter((f) => !GRAVE.has(f.kind))] };
}

export const placeOf = (f) => `${f.file}${f.line ? `:${f.line}` : ''}`;
export const saysOf = (f) => T[f.kind];

// "可以提交吗": {voice, page?} for `offer` in turn/turn.js. ask(text): sends it to Claude. tell(text): puts a text on the watch. say(sentence): as if they had said it.
export function preflightText({ ok, files, found }, { ask, tell, say }) {
  if (!ok) return { voice: T.noGit };
  if (!files) return { voice: T.nothing };
  if (!found.length) {
    const voice = pick(`看过了，${files} 个文件里没有发现密钥、冲突和断点。`, `I looked at ${plural(files, 'file')} and found no keys, conflicts or breakpoints.`);
    return { voice, page: () => ({ title: T.title, items: [
      { label: T.commit, detail: String(files), run: () => ask(pick('提交这次改动', 'Commit this change')) },
      { label: T.changed, run: () => say(pick('改了什么', 'what changed')) },
    ] }) };
  }
  const first = found[0];
  const item = (f) => ({ label: placeOf(f), detail: T[f.kind] });
  const voice = pick(`先别急，有 ${found.length} 处要看一下。第一处在 ${path.posix.basename(first.file)}，${T[first.kind]}。`, `Not yet: ${plural(found.length, 'thing')} to look at. The first is in ${path.posix.basename(first.file)}: ${T[first.kind]}.`);
  return { voice, page: () => ({ title: T.title, items: [{ label: T.fix, run: () => ask(cleanUp(found)) }, ...found.slice(0, SHOWN).map((f) => ({ ...item(f), run: () => tell(`${placeOf(f)}\n${T[f.kind]}`) }))] }) };
}

// What Claude is asked to do about them: by their places, never with what stands there.
export const cleanUp = (found) =>
  pick(
    `提交之前把这几处处理好：${found.slice(0, SHOWN).map((f) => `${placeOf(f)}（${T[f.kind]}）`).join('、')}。密钥改成从环境变量读，放密钥的文件加进 .gitignore，不要把密钥的内容写进回答。冲突按两边的意图合好，.only 和断点删掉，拿不准的先问我。不要提交。`,
    `Before I commit, see to these: ${found.slice(0, SHOWN).map((f) => `${placeOf(f)} (${T[f.kind]})`).join(', ')}. Read keys from the environment instead, add files that hold keys to .gitignore, and never write a key into your answer. Put both sides of a conflict together, take out .only and breakpoints, and ask me when you are not sure. Do not commit.`,
  );

// Whether a command commits, and whether it takes in more than what is staged.
const COMMITS = /(?:^|[;&|(]\s*|\n\s*)git\b(?:\s+-[cC]\s+\S+)*\s+commit\b/;
export function commitOf(tool, input) {
  const command = (tool === 'Bash' || tool === 'PowerShell') && typeof input?.command === 'string' ? input.command : '';
  if (!COMMITS.test(command)) return null;
  return { staged: !/\bgit\b[^;&|\n]*\s(?:add|rm|mv|stage)\b/.test(command) && !/\bcommit\b[^;&|\n"']*\s(?:-[a-z]*a[a-z]*|--all)\b/.test(command) };
}

// Whether a command sends commits away.
const PUSHES = /(?:^|[;&|(]\s*|\n\s*)(?:git\b(?:\s+-[cC]\s+\S+)*\s+push\b|gh\s+pr\s+create\b)/;
export const pushOf = (tool, input) => (tool === 'Bash' || tool === 'PowerShell') && typeof input?.command === 'string' && PUSHES.test(input.command);

// Keys in the commits that no remote has yet: also in one whose key a later commit took out again, for a push sends them all.
export async function unpushed(folder, options) {
  const out = await git(folder, ['log', '-p', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', '--no-show-signature', '--max-count=200', '--format=%x00%h', 'HEAD', '--not', '--remotes', '--', '.'], options);
  const found = [];
  for (const part of out.split('\0').slice(1)) {
    const hash = part.slice(0, part.indexOf('\n'));
    for (const { file, line, text } of added(part)) if (lookAtLine(file, text) === 'secret' && !found.some((f) => f.file === file)) found.push({ kind: 'secret', file, line, hash });
    for (const m of part.matchAll(/^diff --git a\/.+ b\/(.+)\nnew file mode/gm)) if (mayHoldKey(m[1])) found.push({ kind: 'keyFile', file: m[1], line: 0, hash });
  }
  return found;
}

// "有没有把密钥提交进去": the keys in what is not committed and in the commits that are not pushed. What was pushed is out already, and is not looked at.
export async function secretsText(folder, { ask, tell }, options) {
  const here = await preflight(folder, options);
  if (!here.ok) return { voice: T.noGit };
  const sent = await unpushed(folder, options).catch(() => null);
  const open = here.found.filter((f) => f.kind === 'secret' || f.kind === 'keyFile').map((f) => ({ ...f, where: T.notYet }));
  const all = [...(sent ?? []).map((f) => ({ ...f, where: pick(`在提交 ${f.hash} 里，还没推送`, `in commit ${f.hash}, not pushed`) })), ...open];
  if (!all.length) return { voice: sent ? T.noKeys : T.noKeysHere };
  const first = all[0];
  const name = path.posix.basename(first.file);
  const voice = pick(`有 ${all.length} 处${first.kind === 'keyFile' ? '' : '像'}密钥${first.kind === 'keyFile' ? '文件' : ''}。第一处是 ${name}，${first.where}。先别推送。`, `${plural(all.length, 'place')} may hold a key. The first is ${name}, ${first.where}. Do not push yet.`);
  const inCommits = (sent ?? []).length > 0;
  const please = pick(
    `这几处像是密钥：${all.slice(0, SHOWN).map((f) => `${placeOf(f)}（${f.where}）`).join('、')}。先告诉我打算怎么处理，等我同意再动手。${inCommits ? '已经在提交里的，要从那些没推送的提交里去掉，只在后面删掉不够。' : ''}密钥改成从环境变量读，不要把密钥的内容写出来。`,
    `These look like keys: ${all.slice(0, SHOWN).map((f) => `${placeOf(f)} (${f.where})`).join(', ')}. Tell me first how you would deal with them, and wait for my yes. ${inCommits ? 'Those in commits have to go out of the commits that are not pushed: deleting them afterwards is not enough. ' : ''}Read keys from the environment instead, and never write out a key.`
  );
  return { voice, page: () => ({ title: T.keysTitle, all: true, items: [{ label: T.fix, run: () => ask(please) }, ...all.slice(0, SHOWN).map((f) => ({ label: placeOf(f), detail: f.where, run: () => tell(`${placeOf(f)}\n${T[f.kind]}\n${f.where}`) }))] }) };
}

// Whether a request is worth a look before it is shown.
export const looksFirst = (tool, input) => Boolean(commitOf(tool, input) || pushOf(tool, input));

// The warning on a request to commit or to push, or null: {kind, text} like the ones of perm/risk.js.
export async function commitRisk(folder, tool, input, options) {
  if (!folder) return null;
  const limits = { timeout: 2000, ...options };
  const commit = commitOf(tool, input);
  const inCommit = commit ? (await preflight(folder, { ...limits, ...commit })).found.filter((f) => GRAVE.has(f.kind)) : [];
  const inPush = pushOf(tool, input) ? await unpushed(folder, limits).catch(() => []) : [];
  const [first] = [...inCommit, ...inPush];
  if (!first) return null;
  const all = inCommit.length + inPush.length;
  const where = inCommit.length ? pick('要提交的内容里', 'In this commit') : pick(`要推送的提交 ${first.hash} 里`, `In the commit ${first.hash} that would be pushed`);
  return { kind: 'commit', text: pick(`${where}：${placeOf(first)} ${T[first.kind]}${all > 1 ? `，一共 ${all} 处` : ''}`, `${where}: ${placeOf(first)}, ${T[first.kind]}${all > 1 ? `, ${all} in all` : ''}`) };
}

const NAMED = 3;
const cutTo = (s, n) => (Array.from(s).length > n ? `${Array.from(s).slice(0, n - 1).join('')}…` : s);
// What a request to commit or to push takes with it, in a line for the watch: the files, or the commits that no remote has. '' when there is nothing to say.
export async function commitAbout(folder, tool, input, options) {
  if (!folder) return '';
  const limits = { timeout: 2000, ...options };
  const commit = commitOf(tool, input);
  const said = [];
  if (commit) {
    const files = commit.staged
      ? (await git(folder, ['diff', '--cached', '--name-only', '-z', 'HEAD', '--', '.'], limits)).split('\0').filter(Boolean)
      : (await readChanges(folder, limits)).files?.map((f) => f.path) ?? [];
    if (files.length) said.push(pick(`提交 ${files.length} 个文件：`, `Commits ${plural(files.length, 'file')}: `) + files.slice(0, NAMED).map((f) => cutTo(path.posix.basename(f), 24)).join(pick('、', ', ')) + (files.length > NAMED ? '…' : ''));
  }
  if (pushOf(tool, input)) {
    const subjects = (await git(folder, ['log', '--no-show-signature', '--max-count=200', '--format=%s', 'HEAD', '--not', '--remotes', '--', '.'], limits)).split('\n').filter(Boolean);
    if (subjects.length) said.push(pick(`推送 ${subjects.length} 个提交：`, `Pushes ${plural(subjects.length, 'commit')}: `) + subjects.slice(0, NAMED).map((s) => cutTo(s, 40)).join(pick('；', '; ')) + (subjects.length > NAMED ? '…' : ''));
  }
  return said.join('\n');
}
