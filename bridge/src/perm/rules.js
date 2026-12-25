// Standing answers to tool calls, written by the person at the PC: %APPDATA%\walkie\rules.json. Without a rule that fits, a call is
// asked about on the wrist, and that is what happens to everything until they write one.
//
//   {"autoAllow": false, "deny": [rule...], "allow": [rule...]}
//   rule: {tool, command?, folder?, host?, project?, until?, note?}
//
// A deny rule is always in force. An allow rule counts only while autoAllow is true, and only when it says exactly what it allows:
//   Bash, PowerShell                         command: "npm test", or "npm run *" for that and anything after it (two words at least)
//   Write, Edit, MultiEdit, NotebookEdit     folder: files inside it, wherever links lead
//   Read, Glob, Grep, LS                     folder
//   WebFetch                                 host
//   any other tool                           its exact name, and any: true
// and never for a command with anything in it that a shell would act on, a file that decides what later commands do (SENSITIVE), or
// walkie's own settings. What a rule cannot be sure of is asked about.
import { mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { dataFile } from '../config/home.js';

const SHELLS = new Set(['Bash', 'PowerShell']);
const WRITERS = new Map([['Write', 'file_path'], ['Edit', 'file_path'], ['MultiEdit', 'file_path'], ['NotebookEdit', 'notebook_path']]);
const READERS = new Map([['Read', 'file_path'], ['Glob', 'path'], ['Grep', 'path'], ['LS', 'path']]);
const FIELDS = new Set(['tool', 'command', 'folder', 'host', 'project', 'until', 'note', 'any']);
const SHELL_ACTS = /[;&|<>`$(){}[\]*?~!#%^\r\n\0]/;
const SENSITIVE_FOLDER = /^(?:\.git|\.claude|\.github|\.husky|\.vscode|\.idea|\.ssh|node_modules)$/i;
const SENSITIVE_FILE = /^(?:\.env.*|\.npmrc|\.mcp\.json|\.bashrc|\.zshrc|\.profile|\.gitconfig|\.gitmodules|.*\.(?:lnk|pem|key))$/i;
const OWN_COMMAND = /\bwalkie\b/i; // walkie's commands change who may do what: always asked about
const MAX_RULES = 200;

export function defaultRulesFile(env = process.env) {
  return dataFile('rules.json', env);
}

const squeeze = (s) => s.trim().replace(/[ \t]+/g, ' ');

// A rule as it is kept, or an error that says what is wrong with it.
export function cleanRule(rule, effect) {
  const bad = (why) => {
    throw new Error(`rules: ${why}`);
  };
  if (rule === null || typeof rule !== 'object' || Array.isArray(rule)) bad('a rule must be an object');
  for (const key of Object.keys(rule)) if (!FIELDS.has(key)) bad(`unknown field ${key}`);
  const out = {};
  for (const key of ['tool', 'command', 'folder', 'host', 'project', 'until', 'note']) {
    if (rule[key] === undefined || rule[key] === null || rule[key] === '') continue;
    if (typeof rule[key] !== 'string') bad(`${key} must be a text`);
    out[key] = key === 'command' ? squeeze(rule[key]) : rule[key].trim();
  }
  if (rule.any !== undefined && typeof rule.any !== 'boolean') bad('any must be true or false');
  if (rule.any) out.any = true;
  if (!out.tool) bad('a rule needs a tool');
  if (!/^(?:\*|[A-Za-z0-9_.:-]+)$/.test(out.tool)) bad(`${out.tool} is not the name of a tool`);
  if (out.folder && !path.isAbsolute(out.folder)) bad(`the folder must be a full path, not ${out.folder}`);
  if (out.until && Number.isNaN(Date.parse(out.until))) bad(`until must be a date and time, not ${out.until}`);
  if (effect === 'allow') {
    if (out.tool === '*') bad('an allow rule names one tool');
    if (SHELLS.has(out.tool)) {
      if (!out.command) bad(`an allow rule for ${out.tool} says which command`);
      const words = out.command.replace(/ \*$/, '');
      if (SHELL_ACTS.test(words)) bad('an allowed command may not hold characters a shell acts on');
      if (out.command.endsWith(' *') && words.split(' ').length < 2) bad('a command that ends in * needs two words before it, such as "npm run *"');
      if (OWN_COMMAND.test(words)) bad("walkie's own commands are always asked about");
    } else if (WRITERS.has(out.tool) || READERS.has(out.tool)) {
      if (!out.folder) bad(`an allow rule for ${out.tool} says which folder`);
      if (path.parse(out.folder).root === path.resolve(out.folder)) bad('a whole drive is too much to allow');
    } else if (out.tool === 'WebFetch') {
      if (!out.host) bad('an allow rule for WebFetch says which host');
    } else if (!out.any) bad(`an allow rule for ${out.tool} needs any: true, since walkie cannot tell what a call of it does`);
  }
  return out;
}

export function cleanRules(data) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) throw new Error('rules: the file must be an object');
  for (const key of Object.keys(data)) if (!['autoAllow', 'allow', 'deny'].includes(key)) throw new Error(`rules: unknown field ${key}`);
  if (data.autoAllow !== undefined && typeof data.autoAllow !== 'boolean') throw new Error('rules: autoAllow must be true or false');
  const list = (effect) => {
    const rules = data[effect] ?? [];
    if (!Array.isArray(rules)) throw new Error(`rules: ${effect} must be a list`);
    if (rules.length > MAX_RULES) throw new Error(`rules: at most ${MAX_RULES} in ${effect}`);
    return rules.map((r) => cleanRule(r, effect));
  };
  return { autoAllow: data.autoAllow === true, allow: list('allow'), deny: list('deny') };
}

// Where a path really leads: its nearest folder that exists, with links followed, and the rest as written.
function real(target, realpath) {
  let head = path.resolve(target);
  const rest = [];
  for (;;) {
    try {
      return path.join(realpath(head), ...rest);
    } catch {
      const up = path.dirname(head);
      if (up === head) return path.resolve(target);
      rest.unshift(path.basename(head));
      head = up;
    }
  }
}

function inside(folder, target) {
  const rel = path.relative(folder, target); // on Windows it does not mind the case
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

export const ruleText = (r) => [r.tool, r.command ? `"${r.command}"` : '', r.folder ? `in ${r.folder}` : '', r.host ? `at ${r.host}` : '', r.project ? `(project ${r.project})` : '', r.until ? `until ${r.until}` : ''].filter(Boolean).join(' ');

// projects: to resolve a path a tool gives relative to its project's folder. The file is read again whenever it has changed, so a rule
// counts from the moment it is saved. A file that is not valid allows nothing, and denies nothing either: everything is asked about.
export function createRules({ file = defaultRulesFile(), projects = [], report = () => {}, broken = () => {}, now = () => Date.now(), read = readFileSync, stat = statSync, realpath = realpathSync.native, write = writeFileSync, rename = renameSync, mkdir = mkdirSync } = {}) {
  let rules = { autoAllow: false, allow: [], deny: [] };
  let seen = null;
  let paused = false; // from the wrist or the page, until the file is saved again at the PC or the bridge starts again

  function load() {
    if (!file) return;
    let stamp;
    try {
      const s = stat(file);
      stamp = `${s.mtimeMs}:${s.size}`;
    } catch {
      stamp = 'none';
    }
    if (stamp === seen) return;
    seen = stamp;
    paused = false;
    rules = { autoAllow: false, allow: [], deny: [] };
    if (stamp === 'none') return;
    try {
      rules = cleanRules(JSON.parse(read(file, 'utf8')));
    } catch (err) {
      report(`${file} cannot be used (${err.message}); every call is asked about`);
      broken(err.message);
    }
  }

  function save(next) {
    if (!file) throw new Error('there is nowhere to keep rules: %APPDATA% is not set');
    const clean = cleanRules(next);
    mkdir(path.dirname(file), { recursive: true });
    write(`${file}.tmp`, `${JSON.stringify(clean, null, 2)}\n`);
    rename(`${file}.tmp`, file);
    seen = null;
    load();
  }

  const folderOf = (project) => projects.find((p) => p.name === project)?.path ?? null;

  function target(input, key, project) {
    const given = input?.[key];
    if (typeof given === 'string' && given) {
      if (path.isAbsolute(given)) return given;
      const base = folderOf(project);
      return base ? path.join(base, given) : null;
    }
    return key === 'path' ? folderOf(project) : null; // Glob and Grep look in the project's folder when they are not told where
  }

  const current = (r, project) => (!r.project || r.project === project) && (!r.until || Date.parse(r.until) > now());

  function denies(r, { tool, input, project }) {
    if (!current(r, project) || (r.tool !== '*' && r.tool !== tool)) return false;
    if (r.command) {
      const said = typeof input?.command === 'string' ? squeeze(input.command).toLowerCase() : '';
      const words = r.command.replace(/ ?\*$/, '').toLowerCase();
      if (!said.includes(words)) return false; // anywhere in it: a deny that is easy to step around would be no use
    }
    if (r.folder) {
      const key = WRITERS.get(tool) ?? READERS.get(tool);
      const at = key ? target(input, key, project) : null;
      if (!at || !inside(real(r.folder, realpath), real(at, realpath))) return false;
    }
    if (r.host && hostOf(input) !== r.host.toLowerCase()) return false;
    return true;
  }

  function hostOf(input) {
    try {
      return new URL(input?.url).hostname.toLowerCase();
    } catch {
      return null;
    }
  }

  function allows(r, { tool, input, project }) {
    if (!current(r, project) || r.tool !== tool) return false;
    if (SHELLS.has(tool)) {
      if (typeof input?.command !== 'string' || SHELL_ACTS.test(input.command.trim()) || OWN_COMMAND.test(input.command)) return false;
      if (/[\p{Cc}\p{Cf}]/u.test(input.command) || input.run_in_background) return false;
      const said = squeeze(input.command);
      if (!r.command.endsWith(' *')) return said === r.command;
      const words = r.command.slice(0, -2);
      return said === words || said.startsWith(`${words} `);
    }
    const key = WRITERS.get(tool) ?? READERS.get(tool);
    if (key) {
      const at = target(input, key, project);
      if (!at || /[\p{Cc}\p{Cf}]/u.test(at)) return false;
      const to = real(at, realpath);
      if (!inside(real(r.folder, realpath), to)) return false;
      if (file && inside(real(path.dirname(file), realpath), to)) return false;
      const parts = to.split(/[\\/]/);
      if (parts.some((p) => SENSITIVE_FOLDER.test(p)) || SENSITIVE_FILE.test(parts.at(-1))) return false;
      return !to.slice(2).includes(':'); // an NTFS stream of another file
    }
    if (tool === 'WebFetch') return /^https:/i.test(input?.url ?? '') && hostOf(input) === r.host.toLowerCase();
    return r.any === true;
  }

  return {
    // {effect: 'allow' | 'deny', rule} for a call that a rule answers; null when it is to be asked about.
    check(request) {
      load();
      try {
        const no = rules.deny.find((r) => denies(r, request));
        if (no) return { effect: 'deny', rule: no };
        if (!rules.autoAllow || paused) return null;
        const yes = rules.allow.find((r) => allows(r, request));
        return yes ? { effect: 'allow', rule: yes } : null;
      } catch (err) {
        report(`a rule could not be checked (${err.message}); the call is asked about`);
        return null;
      }
    },
    all() {
      load();
      return { ...structuredClone(rules), paused };
    },
    save,
    // Only ever towards asking: nothing here switches allow rules back on but the file.
    pause: () => (paused = true),
    active() {
      load();
      return rules.autoAllow && !paused && rules.allow.some((r) => !r.until || Date.parse(r.until) > now());
    },
  };
}
