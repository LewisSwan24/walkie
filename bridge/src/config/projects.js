// bridge/projects.json: [{name, aliases, path}], the projects they can switch between by voice (spec 6.3).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { amid, pick } from '../i18n.js';

// WALKIE_PROJECTS, when set, names the projects file; otherwise it is bridge/projects.json, which is not committed.
export function defaultProjectsFile(env = process.env) {
  return env.WALKIE_PROJECTS || fileURLToPath(new URL('../../projects.json', import.meta.url));
}

const MISSING_HINT = ': copy bridge/projects.example.json to bridge/projects.json and list your own projects, or set WALKIE_PROJECTS to the path of a projects file';

// "on the beat", "On-The-Beat" and "on_the_beat" are the same name: case, spaces, hyphens and underscores do not count.
// Letters of any language. It goes into the address a session asks its permissions at, encoded (perm/server.js), and into names of files.
export const NAME = /^[\p{L}\p{N}][\p{L}\p{N}\p{M}._-]*$/u;

export function normalizeName(text) {
  return String(text).toLowerCase().replace(/[\s\-_.,，。、]+/g, '');
}

export function validateProjects(list) {
  if (!Array.isArray(list) || list.length === 0) throw new Error('projects: the file must be a list with at least one project');
  const taken = new Map();
  const claim = (word, owner) => {
    const key = normalizeName(word);
    if (taken.has(key) && taken.get(key) !== owner) throw new Error(`projects: "${word}" names both ${taken.get(key)} and ${owner}`);
    taken.set(key, owner);
  };
  return list.map((p, i) => {
    const at = `projects[${i}]`;
    if (p === null || typeof p !== 'object') throw new Error(`projects: ${at} must be an object`);
    if (typeof p.name !== 'string' || !NAME.test(p.name)) throw new Error(`projects: ${at}.name must be letters, digits, . _ - (got ${JSON.stringify(p.name)})`);
    if (!Array.isArray(p.aliases) || p.aliases.some((a) => typeof a !== 'string' || !normalizeName(a))) throw new Error(`projects: ${p.name}.aliases must be a list of words`);
    if (typeof p.path !== 'string' || !path.isAbsolute(p.path)) throw new Error(`projects: ${p.name}.path must be an absolute path`);
    claim(p.name, p.name);
    for (const a of p.aliases) claim(a, p.name);
    return { name: p.name, aliases: [...p.aliases], path: p.path };
  });
}

export function loadProjects({ file = defaultProjectsFile(), read = readFileSync } = {}) {
  let text;
  try {
    text = read(file, 'utf8');
  } catch (err) {
    throw new Error(`cannot read the projects file ${file} (${err.code ?? 'error'})${err.code === 'ENOENT' ? MISSING_HINT : ''}`);
  }
  let list;
  try {
    list = JSON.parse(text);
  } catch {
    throw new Error(`projects: ${file} is not valid JSON`);
  }
  return validateProjects(list);
}

// The project a folder belongs to, the innermost when they lie in one another, or null.
export function projectOf(projects, folder) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder)) return null;
  const inside = (p) => {
    const from = path.relative(p.path, folder);
    return from === '' || (!from.startsWith('..') && !path.isAbsolute(from));
  };
  return projects.filter(inside).sort((a, b) => b.path.length - a.path.length)[0] ?? null;
}

// The project whose name or alias is `text`, or null.
export function findProject(projects, text) {
  const key = normalizeName(text ?? '');
  if (!key) return null;
  return projects.find((p) => normalizeName(p.name) === key || (p.aliases ?? []).some((a) => normalizeName(a) === key)) ?? null;
}

// "on-the-beat: 手环项目, on the beat; verbatim; walkie: 语音助手": the table the classifier prompt carries.
export function projectTable(projects) {
  return projects.map((p) => (p.aliases.length ? `${p.name}: ${p.aliases.join(', ')}` : p.name)).join('; ');
}

// When the folder of a project is not where it should be: said aloud without `folder`, for nobody wants to hear a path.
export const folderGone = (name, folder = '') => pick(`找不到${amid(name)}的文件夹${folder ? `：${folder}` : ''}。它可能改名了，或者那个盘没有接上。`, `The folder of ${name} is not there${folder ? `: ${folder}` : ''}. It may have a new name, or its drive is not connected.`);

// Every name and alias, for the transcription prompt.
export function projectWords(projects) {
  return projects.flatMap((p) => [p.name, ...p.aliases]);
}
