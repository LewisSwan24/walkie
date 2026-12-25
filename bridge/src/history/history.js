// What was said and answered, kept on this PC so that it can be searched and read again: %APPDATA%\walkie\history.jsonl, one JSON object
// to a line. Claude's own transcripts are the full record; this is what passed through walkie, across projects and sessions.
//
//   {id, at, project, kind, text, voice?, ms?, costUsd?, tool?, outcome?, by?, star?}
//   kind: outside (from a Claude Code session at the PC, or `walkie notify`), said (their words), reply (Claude's answer), approval (a tool call and what became of it), notice (a failure or news)
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { dataFile } from '../config/home.js';
import { extractVoice } from '../claude/voice.js';
import { unsaved } from '../config/damaged.js';

export const KINDS = ['said', 'reply', 'approval', 'notice', 'outside'];
const DAY = 86_400_000;
const MAX_KEPT = 20_000; // in memory and in the file; the oldest go first
const MAX_TEXT = 20_000; // of one entry, in characters

export function defaultHistoryFile(env = process.env) {
  return dataFile('history.jsonl', env);
}

const valid = (e) => e !== null && typeof e === 'object' && KINDS.includes(e.kind) && typeof e.text === 'string' && typeof e.at === 'string' && !Number.isNaN(Date.parse(e.at)) && typeof e.project === 'string';

// `keepDays`: how long an entry is kept; 0 keeps nothing on disk and forgets when the bridge ends. A file that cannot be read or
// written is reported and costs the history, never the bridge.
// Answers were once kept with what is to be said aloud still marked in them.
const untagged = ({ kind, text, voice }) => (kind === 'reply' && /<voice>/i.test(text) ? { text: extractVoice(text).screen || voice || text } : {});

export function createHistory({ file = defaultHistoryFile(), keepDays = 30, now = () => new Date(), report = () => {}, read = readFileSync, append = appendFileSync, write = writeFileSync, rename = renameSync, mkdir = mkdirSync } = {}) {
  const target = keepDays > 0 ? file : null;
  const listeners = new Set();
  let entries = [];
  let nextId = 1;
  let ready = false; // the folder exists
  let counted = {}; // see days()

  if (target) load();

  function load() {
    let text;
    try {
      text = read(target, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') report(`cannot read the history ${target} (${err.code ?? 'error'})`);
      return;
    }
    const oldest = now().getTime() - keepDays * DAY;
    let lines = 0;
    for (const line of text.split('\n')) {
      if (!line) continue;
      lines++;
      let e;
      try {
        e = JSON.parse(line);
      } catch {
        continue; // a line cut short by a crash
      }
      if (valid(e) && (e.star === true || Date.parse(e.at) >= oldest)) entries.push(e);
    }
    entries = entries.slice(-MAX_KEPT).map((e) => ({ ...e, ...untagged(e), id: nextId++ }));
    if (entries.length < lines) rewrite();
  }

  function prepare() {
    if (!ready) mkdir(path.dirname(target), { recursive: true });
    ready = true;
  }

  function rewrite() {
    if (!target) return;
    try {
      prepare();
      write(`${target}.tmp`, entries.map(({ id, ...e }) => `${JSON.stringify(e)}\n`).join(''));
      rename(`${target}.tmp`, target);
    } catch (err) {
      report(`cannot rewrite the history ${target} (${err.code ?? 'error'})`);
    }
  }

  function add(kind, project, text, more = {}) {
    const words = String(text ?? '').trim();
    if (!words || !KINDS.includes(kind)) return null;
    const entry = { at: now().toISOString(), project: String(project ?? ''), kind, text: words.slice(0, MAX_TEXT), ...more };
    const kept = { ...entry, id: nextId++ };
    entries.push(kept);
    if (entries.length > MAX_KEPT) entries.splice(Math.max(0, entries.findIndex((e) => !e.star)), 1);
    if (target) {
      try {
        prepare();
        append(target, `${JSON.stringify(entry)}\n`);
      } catch (err) {
        report(`cannot write the history ${target} (${err.code ?? 'error'})`);
        unsaved(target, err);
      }
    }
    for (const fn of listeners) fn(kept);
    return kept;
  }

  // The newest entries first. `query`: every word of it occurs in the text, whatever the case. `before`: ids below this one only.
  function find({ query = '', project = null, kind = null, before = Infinity, since = null, until = null, starred = false, limit = 50 } = {}) {
    const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
    const from = since ? new Date(since).getTime() : -Infinity;
    const to = until ? new Date(until).getTime() : Infinity;
    const out = [];
    for (let i = entries.length - 1; i >= 0 && out.length < limit; i--) {
      const e = entries[i];
      if (e.id >= before || (project && e.project !== project) || (kind && e.kind !== kind) || (starred && !e.star)) continue;
      if (Date.parse(e.at) < from) break;
      if (Date.parse(e.at) >= to) continue;
      const text = words.length ? e.text.toLowerCase() : '';
      if (words.every((w) => text.includes(w))) out.push(e);
    }
    return out;
  }

  return {
    keepDays,
    add,
    find,
    get: (id) => entries.find((e) => e.id === id) ?? null,
    size: () => entries.length,
    // Marks an entry to keep, past keepDays too, or takes the mark away.
    star(id, on = true) {
      const e = entries.find((x) => x.id === id);
      if (!e) return false;
      if (on) e.star = true;
      else delete e.star;
      rewrite();
      for (const fn of listeners) fn(e);
      return true;
    },
    onAdd(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    // Forgets one project's entries, or all of them. Returns how many went.
    clear(project = null) {
      const before = entries.length;
      entries = project ? entries.filter((e) => e.project !== project) : [];
      if (entries.length !== before) rewrite();
      return before - entries.length;
    },
    // The last `n` days that had answers, today first: [{day, replies, ms, costUsd}].
    days(n) {
      const since = now();
      since.setHours(0, 0, 0, 0);
      since.setDate(since.getDate() - n + 1);
      // The page asks with every change of its state, many times while Claude writes: counted again only when there is something new.
      const of = `${n} ${since.getTime()} ${nextId} ${entries.length}`;
      if (counted.of === of) return counted.days;
      const by = new Map();
      for (const e of find({ kind: 'reply', since, limit: MAX_KEPT })) {
        const d = new Date(e.at);
        const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const sum = by.get(day) ?? { day, replies: 0, ms: 0, costUsd: 0 };
        sum.replies++;
        sum.ms += e.ms ?? 0;
        sum.costUsd += e.costUsd ?? 0;
        by.set(day, sum);
      }
      counted = { of, days: [...by.values()] };
      return counted.days;
    },
    // What today cost and how many answers there were, by project; or the last `n` days together.
    today(n = 1) {
      const start = now();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - n + 1);
      const by = new Map();
      for (const e of find({ kind: 'reply', since: start, limit: MAX_KEPT })) {
        const sum = by.get(e.project) ?? { project: e.project, replies: 0, costUsd: 0, ms: 0 };
        sum.replies++;
        sum.costUsd += e.costUsd ?? 0;
        sum.ms += e.ms ?? 0;
        by.set(e.project, sum);
      }
      return [...by.values()];
    },
  };
}
