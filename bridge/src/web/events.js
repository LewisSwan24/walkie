// One line of a session file as what the live page shows (the PC handoff spec, 4.3): what they said, what Claude answered, the
// tool it is using and when that tool is done.
import { extractVoice } from '../claude/voice.js';
import { isTurn, textOf, toolUses } from '../handoff/entries.js';

const DETAIL_KEYS = ['file_path', 'notebook_path', 'command', 'path', 'pattern', 'url', 'description'];
const MAX_DETAIL = 200;

function detail(input) {
  for (const key of DETAIL_KEYS) if (typeof input?.[key] === 'string' && input[key]) return input[key].slice(0, MAX_DETAIL);
  return '';
}

export function toEvents(entry) {
  if (!isTurn(entry)) return [];
  const at = typeof entry.timestamp === 'string' ? entry.timestamp : null;
  const content = entry.message?.content;
  const out = [];
  if (entry.type === 'user') {
    for (const part of Array.isArray(content) ? content : []) if (part?.type === 'tool_result') out.push({ event: 'done', data: { id: part.tool_use_id, at } });
    const said = textOf(content).trim();
    const pictures = Array.isArray(content) ? content.filter((p) => p?.type === 'image').length : 0;
    if (said) out.push({ event: 'said', data: { text: said, at, ...(pictures ? { pictures } : {}) } });
    return out;
  }
  const reply = extractVoice(textOf(content)).screen;
  if (reply) out.push({ event: 'reply', data: { text: reply, at } });
  for (const use of toolUses(content)) out.push({ event: 'tool', data: { id: use.id, name: use.name, detail: detail(use.input), at } });
  return out;
}
