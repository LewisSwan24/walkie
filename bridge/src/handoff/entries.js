// The lines of a Claude Code session file (~/.claude/projects/<dir>/<id>.jsonl), as far as walkie needs them: what was said,
// what Claude answered, and what it did. Read only: nothing here writes a session file.

// Every line that is a JSON object. A line that is not (a last line still being written, a blank) is skipped.
export function parseEntries(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (!line.trim()) continue;
    try {
      const value = JSON.parse(line);
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) out.push(value);
    } catch {
      // skipped
    }
  }
  return out;
}

// The text parts of a message's content (a string, or a list of parts), joined by line breaks; '' when there are none.
export function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((p) => p?.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n');
}

export function toolUses(content) {
  return Array.isArray(content) ? content.filter((p) => p?.type === 'tool_use' && typeof p.name === 'string') : [];
}

// What Claude Code writes around a local command such as /model: neither something said to Claude nor a reply.
const LOCAL_COMMAND = /^\s*<(?:command-name|command-message|command-args|local-command-stdout|local-command-stderr|local-command-caveat)>/;

// A user or assistant entry of the main conversation: not a subagent's (sidechain), not one Claude Code adds for itself
// (meta), not the echo of a local command.
export function isTurn(entry) {
  if (entry?.type !== 'user' && entry?.type !== 'assistant') return false;
  if (entry.isSidechain || entry.isMeta) return false;
  return !(entry.type === 'user' && LOCAL_COMMAND.test(textOf(entry.message?.content)));
}

export const conversation = (entries) => entries.filter(isTurn);
