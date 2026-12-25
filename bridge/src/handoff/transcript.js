// The handoff transcript (spec 4.2 of 2026-10-04-walkie-pc-handoff-design.md): what was said on the watch after a pickup and
// what Claude answered, verbatim, and the files it changed, as plain text to paste into the Code tab session.
import { readFileSync } from 'node:fs';
import { extractVoice } from '../claude/voice.js';
import { plural, strings } from '../i18n.js';
import { conversation, parseEntries, textOf, toolUses } from './entries.js';

export const NO_TURNS = '接过来之后还没在手表上说过话';
export const NO_FILE = '找不到手表上的这段对话';
const TEXT = strings({
  noTurns: [NO_TURNS, 'Nothing has been said on the walkie since the pickup'],
  noFile: [NO_FILE, 'The walkie conversation was not found'],
  you: ['你：', 'You: '],
  claude: ['Claude：', 'Claude: '],
  head: [(turns, at) => `在手表上接着聊了 ${turns} 轮（${at} 起）：`, (turns, at) => `${plural(turns, 'turn')} on the walkie since ${at}:`],
  files: ['改过的文件：', 'Files changed:'],
});
const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const pad = (n) => String(n).padStart(2, '0');

// entries: the fork's parsed lines. since: the ISO time of the pickup; the fork's copied entries keep their older times
// (measured, plan Task 0), so the time alone tells them apart.
export function buildTranscript(entries, since) {
  const from = Date.parse(since);
  const lines = [];
  const files = [];
  let turns = 0;
  for (const entry of conversation(entries)) {
    if (!(Date.parse(entry.timestamp) >= from)) continue;
    const content = entry.message?.content;
    if (entry.type === 'user') {
      const said = textOf(content).trim();
      if (!said) continue; // a tool's result, not something they said
      turns += 1;
      lines.push(`${TEXT.you}${said}`);
      continue;
    }
    const reply = extractVoice(textOf(content)).screen;
    if (reply) lines.push(`${TEXT.claude}${reply}`);
    for (const use of toolUses(content)) {
      const file = use.input?.file_path ?? use.input?.notebook_path;
      if (EDITS.has(use.name) && typeof file === 'string' && file && !files.includes(file)) files.push(file);
    }
  }
  if (turns === 0) return { ok: false, reason: TEXT.noTurns };
  const d = new Date(from);
  const head = TEXT.head(turns, `${pad(d.getHours())}:${pad(d.getMinutes())}`);
  const changed = files.length ? ['', TEXT.files, ...files.map((f) => `- ${f}`)] : [];
  return { ok: true, turns, text: `${[head, '', ...lines, ...changed].join('\n')}\n` };
}

export function readTranscript(file, since, { read = readFileSync } = {}) {
  let text;
  try {
    text = read(file, 'utf8');
  } catch {
    return { ok: false, reason: TEXT.noFile };
  }
  return buildTranscript(parseEntries(text), since);
}
