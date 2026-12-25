// Looks for words in the conversations Claude Code keeps for a folder, the PC's and walkie's own: what was said and what Claude answered,
// not the output of tools. Read only, a file at a time, the newest first, and not for longer than a while.
import { createReadStream, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { SESSION_ID } from '../config/state.js';
import { isTurn, textOf } from './entries.js';

const AROUND = 70;
const HITS = 3; // of each conversation
const LONGEST = 2_000_000; // a line longer than this is a tool's output or a picture

function snippet(text, at, length) {
  const from = Math.max(0, at - AROUND);
  const to = Math.min(text.length, at + length + AROUND);
  return `${from > 0 ? '…' : ''}${text.slice(from, to).replace(/\s+/g, ' ').trim()}${to < text.length ? '…' : ''}`;
}

// {list: [{id, at, title, hits: [{who, text}]}], all}; `all` is false when there was no time to look through every conversation. Each word
// of the query has to be in the same message.
export async function searchTalks(dir, query, { limit = 20, forMs = 12_000, now = () => Date.now() } = {}) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return { list: [], all: true };
  let files = [];
  try {
    files = readdirSync(dir)
      .filter((n) => n.endsWith('.jsonl') && SESSION_ID.test(n.slice(0, -6)))
      .flatMap((n) => {
        try {
          return [{ id: n.slice(0, -6), file: path.join(dir, n), at: statSync(path.join(dir, n)).mtimeMs }];
        } catch {
          return [];
        }
      })
      .sort((a, b) => b.at - a.at);
  } catch {
    return { list: [], all: true }; // nothing has been said in this folder
  }
  const end = now() + forMs;
  const list = [];
  for (const { id, file, at } of files) {
    if (list.length >= limit || now() > end) return { list, all: false };
    const found = { id, at, title: '', hits: [] };
    const input = createReadStream(file, { encoding: 'utf8' });
    try {
      for await (const line of createInterface({ input, crlfDelay: Infinity })) {
        if (now() > end) break;
        if (line.length > LONGEST) continue;
        // Most lines are looked at as text only. Words that JSON writes otherwise (a quote, a backslash) still get the full look.
        const lower = line.toLowerCase();
        if (found.title && !words.every((word) => /["\\]/.test(word) || lower.includes(word))) continue;
        let entry;
        try {
          entry = JSON.parse(line);
        } catch {
          continue;
        }
        if (!isTurn(entry)) continue;
        const text = textOf(entry.message?.content);
        if (!text.trim()) continue;
        if (!found.title && entry.type === 'user') found.title = text.replace(/\s+/g, ' ').trim().slice(0, 80);
        const low = text.toLowerCase();
        if (!words.every((word) => low.includes(word))) continue;
        found.hits.push({ who: entry.type, text: snippet(text, low.indexOf(words[0]), words[0].length) });
        if (found.hits.length >= HITS && found.title) break;
      }
    } catch {
      // a file that went away, or cannot be read
    } finally {
      input.destroy();
    }
    if (found.hits.length) list.push(found);
  }
  return { list, all: true };
}
