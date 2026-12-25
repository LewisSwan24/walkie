// One conversation of a project, to look at without going on with it: what was said and answered, the end of it when it is long. Read only.
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import path from 'node:path';
import { extractVoice } from '../claude/voice.js';
import { SESSION_ID } from '../config/state.js';
import { conversation, parseEntries, textOf } from './entries.js';

const MAX_BYTES = 6 * 1024 * 1024; // from the end of the file
const MAX_PARTS = 80;
const MAX_TEXT = 6000;
const MAX_COMMANDS = 200;

// dir: the project's folder of session files (projectDir). {parts: [{who: 'you' | 'claude', at, text}], more, commands: [{at, command, about}]}, the oldest first: `commands`
// are those that Claude ran or wanted to run, a refused one among them. Throws
// when there is no such file.
export function readTalk(dir, id) {
  if (!SESSION_ID.test(String(id ?? ''))) throw new Error('there is no such conversation');
  const fd = openSync(path.join(dir, `${id}.jsonl`), 'r');
  let text;
  let cut = false;
  try {
    const { size } = fstatSync(fd);
    const from = Math.max(0, size - MAX_BYTES);
    const b = Buffer.alloc(size - from);
    text = b.subarray(0, readSync(fd, b, 0, b.length, from)).toString('utf8');
    if (from) {
      cut = true;
      text = text.slice(text.indexOf('\n') + 1); // the first line is a part of one
    }
  } finally {
    closeSync(fd);
  }
  const parts = [];
  const commands = [];
  for (const entry of conversation(parseEntries(text))) {
    const own = entry.type === 'user';
    for (const b of own || !Array.isArray(entry.message?.content) ? [] : entry.message.content) {
      if (b?.type === 'tool_use' && ['Bash', 'PowerShell'].includes(b.name) && typeof b.input?.command === 'string') commands.push({ at: entry.timestamp ?? null, command: b.input.command.slice(0, MAX_TEXT), about: String(b.input.description ?? '').slice(0, 200) });
    }
    const said = own ? textOf(entry.message?.content).trim() : extractVoice(textOf(entry.message?.content)).screen;
    if (!said) continue;
    const last = parts.at(-1);
    // What Claude says between two tools belongs to one answer.
    if (!own && last?.who === 'claude') last.text = `${last.text}\n\n${said}`.slice(0, MAX_TEXT);
    else parts.push({ who: own ? 'you' : 'claude', at: entry.timestamp ?? null, text: said.slice(0, MAX_TEXT) });
  }
  return { parts: parts.slice(-MAX_PARTS), more: cut || parts.length > MAX_PARTS, commands: commands.slice(-MAX_COMMANDS) };
}
