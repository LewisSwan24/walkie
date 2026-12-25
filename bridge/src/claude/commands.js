// The commands a project gives Claude Code (.claude/commands/*.md and .claude/skills/*/SKILL.md), and the person's own in ~/.claude/commands,
// so that they can be started from the wrist and the page: sent as "/name", as in a terminal. Read only, and only the head of each file.
import { closeSync, openSync, readdirSync, readSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const HEAD = 4096;
const MAX = 40;
const FRESH_MS = 10_000;
const NAME = /^[A-Za-z0-9][\w.-]{0,63}$/;

function entries(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function headOf(file) {
  try {
    const fd = openSync(file, 'r');
    try {
      const b = Buffer.alloc(HEAD);
      return b.subarray(0, readSync(fd, b, 0, HEAD, 0)).toString('utf8');
    } finally {
      closeSync(fd);
    }
  } catch {
    return null;
  }
}

// {about, args, hidden} from the lines between the first two "---", or from the first line of words.
function describe(head) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(head);
  const field = (name) => new RegExp(`^${name}:[ \\t]*(.+)$`, 'm').exec(m?.[1] ?? '')?.[1].trim().replace(/^(['"])(.*)\1$/, '$2') ?? '';
  const first = head.slice(m?.[0].length ?? 0).split(/\r?\n/).map((l) => l.replace(/^#+\s*/, '').trim()).find(Boolean) ?? '';
  const about = field('description');
  return { about: (/^[>|]/.test(about) ? first : about || first).slice(0, 120), args: field('argument-hint').slice(0, 60), hidden: /^(?:false|no)$/i.test(field('user-invocable')) };
}

function mdFiles(dir, deep = 2) {
  return entries(dir).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return deep > 0 ? mdFiles(full, deep - 1) : [];
    return e.isFile() && e.name.endsWith('.md') ? [{ name: e.name.slice(0, -3), file: full }] : [];
  });
}

// [{name, about, args}], the project's own first.
export function listCommands(folder, { home = homedir() } = {}) {
  const found = [
    ...mdFiles(path.join(folder, '.claude', 'commands')),
    ...entries(path.join(folder, '.claude', 'skills')).filter((e) => e.isDirectory()).map((e) => ({ name: e.name, file: path.join(folder, '.claude', 'skills', e.name, 'SKILL.md') })),
    ...mdFiles(path.join(home, '.claude', 'commands')),
  ];
  const out = new Map();
  for (const { name, file } of found) {
    if (out.size >= MAX) break;
    if (!NAME.test(name) || out.has(name)) continue;
    const head = headOf(file);
    if (head === null) continue;
    const { about, args, hidden } = describe(head);
    if (!hidden) out.set(name, { name, about, args });
  }
  return [...out.values()];
}

// The same, asked for often: the folders are read again after ten seconds.
export function createCommands({ folderOf, home, now = () => Date.now() }) {
  const kept = new Map(); // project -> {at, list}
  return {
    of(project) {
      const old = kept.get(project);
      if (old && now() - old.at < FRESH_MS) return old.list;
      const list = listCommands(folderOf(project), { home });
      kept.set(project, { at: now(), list });
      return list;
    },
  };
}
