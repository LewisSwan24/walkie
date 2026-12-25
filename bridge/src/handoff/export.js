// A conversation as Markdown, to keep or to send to someone: what was said, what Claude answered, and what it did in between, a line each.
import { extractVoice } from '../claude/voice.js';
import { toolSummary } from '../claude/status.js';
import { strings } from '../i18n.js';
import { conversation, parseEntries, textOf, toolUses } from './entries.js';

const T = strings({
  you: ['你', 'You'],
  steps: [(n) => `做了 ${n} 步`, (n) => (n === 1 ? '1 step' : `${n} steps`)],
  none: ['这段对话里还没有内容', 'There is nothing in this conversation yet'],
});
const pad = (n) => String(n).padStart(2, '0');
const stamp = (at) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
// Nothing in a step's line can end the line or the code it is written as.
const inline = (text) => String(text).replace(/\s+/g, ' ').replaceAll('`', "'");

// What is in it, in order: {who: 'you', at, text}, {who: 'claude', text} and {who: 'steps', steps, title}. Throws when nothing was said.
export function partsOf(jsonl) {
  const out = [];
  let steps = [];
  let first = null;
  const flush = () => {
    if (steps.length) out.push({ who: 'steps', steps, title: T.steps(steps.length) });
    steps = [];
  };
  for (const entry of conversation(parseEntries(jsonl))) {
    const content = entry.message?.content;
    if (entry.type === 'user') {
      const said = textOf(content).trim();
      if (!said) continue;
      flush();
      first ??= entry.timestamp;
      out.push({ who: 'you', at: entry.timestamp, text: said, title: `${T.you} · ${stamp(entry.timestamp)}` });
      continue;
    }
    const reply = extractVoice(textOf(content)).screen;
    if (reply) {
      flush();
      out.push({ who: 'claude', text: reply });
    }
    for (const use of toolUses(content)) steps.push(inline(`${use.name} ${toolSummary(use.name, use.input) ?? ''}`).trim());
  }
  flush();
  if (!first) throw new Error(T.none);
  return { first, parts: out };
}

export const fileName = (project, first, end) => `${project.replace(/[^\p{L}\p{N}._-]+/gu, '-')}-${stamp(first).slice(0, 10)}.${end}`;

// Returns {name, text}: a file name and the Markdown.
export function exportTalk(jsonl, project) {
  const { first, parts } = partsOf(jsonl);
  const as = {
    you: (p) => `## ${p.title}\n\n${p.text}`,
    claude: (p) => `**Claude**\n\n${p.text}`,
    steps: (p) => `<details><summary>${p.title}</summary>\n\n${p.steps.map((s) => `- \`${s}\``).join('\n')}\n\n</details>`,
  };
  return { name: fileName(project, first, 'md'), text: `# ${project}\n\n${parts.map((p) => as[p.who](p)).join('\n\n')}\n` };
}
