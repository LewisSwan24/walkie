// The conversations Claude Code keeps for a folder, newest first, as something to choose from: what each began with, when it was last
// used, whether the PC or walkie had it last, and what Claude said at the end. Read only, and only the ends of each file.
import { closeSync, fstatSync, openSync, readdirSync, readSync, statSync } from 'node:fs';
import path from 'node:path';
import { extractVoice } from '../claude/voice.js';
import { SESSION_ID } from '../config/state.js';
import { conversation, parseEntries, textOf } from './entries.js';
import { DESKTOP, settled } from './find.js';

const HEAD = 96 * 1024;
const TAIL = 256 * 1024;
const TITLE = 80;
const REPLY = 400;

const flat = (text, max) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
};

function ends(file) {
  const fd = openSync(file, 'r');
  try {
    const { size } = fstatSync(fd);
    const read = (from, length) => {
      const b = Buffer.alloc(length);
      return b.subarray(0, readSync(fd, b, 0, length, from)).toString('utf8');
    };
    return { head: read(0, Math.min(HEAD, size)), tail: read(Math.max(0, size - TAIL), Math.min(TAIL, size)) };
  } finally {
    closeSync(fd);
  }
}

// `only`: the one with that id, however old.
export function listTalks(dir, { limit = 20, only = null } = {}) {
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    return [];
  }
  const files = names
    .filter((n) => n.endsWith('.jsonl') && SESSION_ID.test(n.slice(0, -6)) && (only === null || n === `${only}.jsonl`))
    .map((n) => {
      try {
        return { id: n.slice(0, -6), file: path.join(dir, n), at: statSync(path.join(dir, n)).mtimeMs };
      } catch {
        return null; // gone since the listing
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.at - a.at);
  const out = [];
  for (const { id, file, at } of files) {
    if (out.length >= limit) break;
    let parts;
    try {
      parts = ends(file);
    } catch {
      continue;
    }
    const first = conversation(parseEntries(parts.head)).find((e) => e.type === 'user' && textOf(e.message?.content).trim());
    const turns = conversation(parseEntries(parts.tail));
    const last = turns.at(-1);
    if (!first || !last) continue; // nothing was said in it, or its last entry is too large to be worth it
    const answer = [...turns].reverse().find((e) => e.type === 'assistant' && textOf(e.message?.content).trim());
    const said = answer ? extractVoice(textOf(answer.message.content)) : null;
    out.push({ id, at, title: flat(textOf(first.message.content), TITLE), desktop: last.entrypoint === DESKTOP, settled: settled(last), lastReply: said ? flat(said.screen || said.voice, REPLY) : '' });
  }
  return out;
}
