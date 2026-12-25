// Which Code tab conversation the watch picks up (spec 4.1 of 2026-10-04-walkie-pc-handoff-design.md): the newest session file
// in the project's Claude Code directory whose last turn the desktop app wrote. Read only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { extractVoice } from '../claude/voice.js';
import { SESSION_ID } from '../config/state.js';
import { conversation, parseEntries, textOf, toolUses } from './entries.js';

export const DESKTOP = 'claude-desktop';
const LAST_REPLY_CHARS = 120; // the screen shows the start of it, so that they see which conversation was taken
const INTERRUPTED = /^\[Request interrupted by user/;

// Claude Code keeps a folder's sessions in ~/.claude/projects/<the path with every non-alphanumeric character made '-'>.
export function projectDir(folder, home = homedir()) {
  return path.join(home, '.claude', 'projects', folder.replace(/[^A-Za-z0-9]/g, '-'));
}

// A turn is over when Claude's last entry is text with no tool call, or when they interrupted it.
export function settled(last) {
  const content = last.message?.content;
  if (last.type === 'user') return INTERRUPTED.test(textOf(content));
  return toolUses(content).length === 0 && textOf(content).trim() !== '';
}

function lastReply(turns) {
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].type !== 'assistant') continue;
    const text = extractVoice(textOf(turns[i].message?.content)).screen.replace(/\s+/g, ' ').trim();
    if (text) return text.length > LAST_REPLY_CHARS ? `${text.slice(0, LAST_REPLY_CHARS)}…` : text;
  }
  return '';
}

// {id, file, settled, lastReply} of the newest session in `dir` whose last turn the Code tab wrote, or null. `exclude` are
// session ids not to take: the watch's own, whose copied entries can look like the desktop's. The last turn decides, not any
// entry: a fork may copy the desktop's entries with their entrypoint, and a desktop session the CLI resumed ends in the CLI's.
export function latestDesktopSession(dir, { exclude = [], fs = { readdirSync, readFileSync, statSync } } = {}) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }
  const files = [];
  for (const name of names) {
    if (!name.endsWith('.jsonl')) continue;
    const id = name.slice(0, -'.jsonl'.length);
    if (!SESSION_ID.test(id) || exclude.includes(id)) continue;
    const file = path.join(dir, name);
    try {
      files.push({ id, file, mtime: fs.statSync(file).mtimeMs });
    } catch {
      // gone since the listing
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  for (const { id, file } of files) {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const turns = conversation(parseEntries(text));
    const last = turns.at(-1);
    if (last?.entrypoint !== DESKTOP) continue;
    return { id, file, settled: settled(last), lastReply: lastReply(turns) };
  }
  return null;
}
