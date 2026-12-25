// `walkie projects`: the list of projects (bridge/projects.json, or the file WALKIE_PROJECTS names) without editing JSON by hand.
import { existsSync, mkdirSync, openSync, readSync, closeSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { defaultProjectsFile, findProject, validateProjects } from '../config/projects.js';
import { UsageError } from '../dev/args.js';
import { git } from '../git/changes.js';
import { pick } from '../i18n.js';
import { readFlags } from './flags.js';

// The checks of the projects file, in the words of the one who types a name.
function valid(list) {
  try {
    return validateProjects(list);
  } catch (err) {
    const both = /"(.+)" names both (\S+) and (\S+)/.exec(err.message);
    if (both) throw new Error(pick(`「${both[1]}」同时是 ${both[2]} 和 ${both[3]} 的叫法，换一个`, `"${both[1]}" would name both ${both[2]} and ${both[3]}: take another`));
    if (/\.name must be/.test(err.message)) throw new Error(pick('项目的名字只能用文字、数字和 . _ -', 'the name of a project is made of letters, digits, . _ and -'));
    throw err;
  }
}

export function parseProjects(argv) {
  const { words, flags } = readFlags('projects', argv, { valued: ['name', 'alias'] });
  const [action = 'list', ...rest] = words;
  if (action === 'list') {
    if (rest.length || Object.keys(flags).length) throw new UsageError('walkie projects list takes nothing more');
    return { command: 'projects', action };
  }
  if (action !== 'add' && action !== 'new' && action !== 'remove') throw new UsageError('walkie projects is add <folder>, new <folder>, remove <name> or list');
  if (rest.length !== 1) throw new UsageError(action !== 'remove' ? `walkie projects ${action} needs one folder` : 'walkie projects remove needs one name');
  if (action === 'remove' && Object.keys(flags).length) throw new UsageError('walkie projects remove takes only a name');
  return { command: 'projects', action, what: rest[0], name: flags.name ?? null, aliases: (flags.alias ?? '').split(/[,，、]/).map((a) => a.trim()).filter(Boolean) };
}

function readList(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw new Error(`projects: ${file} cannot be used (${err.code ?? 'not valid JSON'})`);
  }
}

function writeList(file, list) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(list, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

// A folder's name as a project may be called: letters, digits, dots, hyphens and underscores.
export function nameFor(folder) {
  return asName(path.basename(folder)) || 'project';
}

// Words as a name: anything but letters and digits becomes a hyphen, and Latin letters lose their accents.
function asName(words) {
  const plain = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u.test(words) ? words.normalize('NFKD').replace(/\p{M}/gu, '') : words.normalize('NFC');
  return plain.replace(/[^\p{L}\p{N}\p{M}._-]+/gu, '-').replace(/^[^\p{L}\p{N}]+|-+$/gu, '');
}

// The name of a new one, from what they typed or else from the folder. What was typed can be said as well: "my shop" for my-shop.
function called({ name, aliases, full, list }) {
  const typed = name?.trim();
  const base = (typed && asName(typed)) || nameFor(full);
  const taken = (n) => list.some((p) => p.name === n);
  let free = base;
  if (base === 'project') for (let i = 2; taken(free); i++) free = `${base}-${i}`; // a folder that gives no name at all
  return { name: free, aliases };
}

// Adds one, and gives it back as it is kept. Throws when the folder is not there or the name is taken.
export function addProject({ folder, name = null, aliases = [], file = defaultProjectsFile() }) {
  const full = path.resolve(folder);
  let there = false;
  try {
    there = statSync(full).isDirectory();
  } catch {
    // it is not there
  }
  if (!there) throw new Error(pick(`没有这个文件夹：${full}`, `there is no folder ${full}`));
  const list = readList(file);
  const same = list.find((p) => path.resolve(p.path).toLowerCase() === full.toLowerCase());
  if (same) throw new Error(pick(`这个文件夹已经是项目 ${same.name} 了`, `that folder is the project ${same.name} already`));
  const as = called({ name, aliases, full, list });
  const project = { name: as.name, aliases: as.aliases, path: full.replace(/\\/g, '/') };
  if (list.some((p) => p.name === project.name)) throw new Error(pick(`已经有叫 ${project.name} 的项目了，用 --name 换个名字`, `there is a project ${project.name} already: give another --name`));
  writeList(file, valid([...list, project]));
  return project;
}

// Begins one from nothing: makes the folder, with a line of README and a git repository, and adds it. Only in a folder that is there, and never
// over something that is there already. Without git the project has no repository, and everything else works.
export async function newProject({ folder, name = null, aliases = [], file = defaultProjectsFile() }) {
  const full = path.resolve(folder);
  const parent = path.dirname(full);
  if (!existsSync(parent)) throw new Error(pick(`没有 ${parent} 这个文件夹，先建好它`, `there is no folder ${parent}: make that one first`));
  if (existsSync(full) && (!statSync(full).isDirectory() || readdirSync(full).length)) throw new Error(pick(`${full} 里已经有东西了，直接加进来就行`, `there is something in ${full} already: add it as it is`));
  const as = called({ name, aliases, full, list: readList(file) });
  valid([{ name: as.name, aliases: as.aliases, path: full.replace(/\\/g, '/') }]); // a name that cannot be used is found out before anything is made
  if (readList(file).some((p) => p.name === as.name)) throw new Error(pick(`已经有叫 ${as.name} 的项目了，换个名字`, `there is a project ${as.name} already: give another name`));
  mkdirSync(full, { recursive: true });
  writeFileSync(path.join(full, 'README.md'), `# ${path.basename(full)}\n`);
  await git(full, ['init', '-q']).catch(() => {});
  return addProject({ folder: full, ...as, file });
}

// Changes what else a project is called.
export function renameProject({ name, aliases, file = defaultProjectsFile() }) {
  const list = readList(file);
  if (!list.some((p) => p.name === name)) throw new Error(pick(`没有叫 ${name} 的项目`, `there is no project called ${name}`));
  writeList(file, valid(list.map((p) => (p.name === name ? { ...p, aliases } : p))));
}

// Moves a project one place up. The order is the one of the lists on the S3 and on the page.
export function raiseProject({ name, file = defaultProjectsFile() }) {
  const list = readList(file);
  const at = list.findIndex((p) => p.name === name);
  if (at < 0) throw new Error(pick(`没有叫 ${name} 的项目`, `there is no project called ${name}`));
  if (at === 0) return;
  [list[at - 1], list[at]] = [list[at], list[at - 1]];
  writeList(file, validateProjects(list));
}

const HEAD = 64 * 1024;

// Folders they have used Claude Code in lately and that are not projects yet: the newest session file of each folder of ~/.claude/projects
// names the folder it ran in. Read only.
export function suggestFolders({ home = homedir(), known = [], limit = 6 } = {}) {
  const root = path.join(home, '.claude', 'projects');
  const taken = new Set(known.map((p) => path.resolve(p.path).toLowerCase()));
  const found = [];
  let dirs = [];
  try {
    dirs = readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
  } catch {
    return [];
  }
  for (const d of dirs) {
    const dir = path.join(root, d.name);
    let newest = null;
    try {
      for (const f of readdirSync(dir)) {
        if (!f.endsWith('.jsonl')) continue;
        const { mtimeMs } = statSync(path.join(dir, f));
        if (!newest || mtimeMs > newest.at) newest = { file: path.join(dir, f), at: mtimeMs };
      }
    } catch {
      continue;
    }
    if (newest) found.push(newest);
  }
  found.sort((a, b) => b.at - a.at);
  const out = [];
  for (const { file, at } of found) {
    if (out.length >= limit) break;
    const folder = cwdOf(file);
    if (!folder || taken.has(path.resolve(folder).toLowerCase()) || /[\\/]\.claude[\\/]worktrees[\\/]/.test(folder)) continue;
    try {
      if (!statSync(folder).isDirectory()) continue;
    } catch {
      continue;
    }
    taken.add(path.resolve(folder).toLowerCase());
    out.push({ folder, at });
  }
  return out;
}

function cwdOf(file) {
  let fd;
  try {
    fd = openSync(file, 'r');
    const b = Buffer.alloc(HEAD);
    const text = b.subarray(0, readSync(fd, b, 0, HEAD, 0)).toString('utf8');
    const m = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(text);
    return m ? JSON.parse(`"${m[1]}"`) : null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// Takes one off the list; its folder is not touched.
export function removeProject({ name, file = defaultProjectsFile() }) {
  const list = readList(file);
  const p = findProject(list, name);
  if (!p) throw new Error(pick(`没有叫 ${name} 的项目`, `there is no project ${name}`));
  const rest = list.filter((q) => q !== p);
  if (!rest.length) throw new Error(pick('至少要留一个项目', 'at least one project has to stay'));
  writeList(file, rest);
  return p;
}

export async function projectsCommand({ action, what, name, aliases }, { file = defaultProjectsFile(), say = console.log, err = console.error } = {}) {
  try {
    if (action === 'add' || action === 'new') {
      const p = await (action === 'new' ? newProject : addProject)({ folder: what, name, aliases, file });
      say(pick(`加好了：${p.name}（${p.path}）。正在运行的 walkie 几秒后就能切过去。`, `added ${p.name} (${p.path}). A walkie that is running can switch to it in a few seconds.`));
      return 0;
    }
    const list = readList(file);
    if (action === 'remove') {
      const p = removeProject({ name: what, file });
      say(pick(`去掉了 ${p.name}，它的文件夹没有动。`, `removed ${p.name}. Its folder was not touched.`));
      return 0;
    }
    if (!list.length) say(pick('还没有项目：walkie projects add <文件夹>', 'no projects yet: walkie projects add <folder>'));
    for (const p of list) say(`${p.name}${p.aliases?.length ? ` (${p.aliases.join(', ')})` : ''}  ${p.path}`);
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}
