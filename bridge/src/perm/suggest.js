// Rules worth writing, read from what they have allowed on the wrist again and again and never refused. Only a proposal: it gives the
// commands to type at the PC, and nothing here writes a rule.
import path from 'node:path';
import { cleanRule } from './rules.js';

const COMMANDS = 3; // times the same command was allowed
const EDITS = 8; // edits of one kind in a project
const EDITORS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const MAX = 8;

const same = (a, b) => (a.tool === b.tool && (a.command ?? null) === (b.command ?? null) && (!a.folder || path.resolve(a.folder) === path.resolve(b.folder ?? '')) && (!a.project || a.project === b.project));

// entries: the history's approvals. projects: with their folders. rules: the ones there are.
export function suggestRules({ entries, projects, allow = [], deny = [] }) {
  const seen = new Map(); // key -> {rule, times, no}
  for (const e of entries) {
    const project = projects.find((p) => p.name === e.project);
    if (e.kind !== 'approval' || !project || !['allowed', 'denied'].includes(e.outcome)) continue;
    const detail = e.text.slice(e.text.indexOf('\n') + 1).trim();
    let rule = null;
    if (e.tool === 'Bash' || e.tool === 'PowerShell') {
      if (e.risk || detail.includes('\n') || detail.includes(' … ') || detail.includes('"')) continue; // more than a line, or cut short
      rule = { tool: e.tool, command: detail, project: project.name };
    } else if (EDITORS.has(e.tool) && detail.startsWith('./')) rule = { tool: e.tool, folder: project.path };
    if (!rule) continue;
    const key = JSON.stringify(rule);
    const s = seen.get(key) ?? { rule, times: 0, no: false };
    if (e.outcome === 'allowed') s.times++;
    else s.no = true;
    seen.set(key, s);
  }
  return [...seen.values()]
    .filter(({ rule, times, no }) => {
      if (no || times < (rule.command ? COMMANDS : EDITS) || [...allow, ...deny].some((r) => same(r, rule))) return false;
      try {
        cleanRule(rule, 'allow'); // what may not be a rule is not proposed
        return true;
      } catch {
        return false;
      }
    })
    .sort((a, b) => b.times - a.times)
    .slice(0, MAX)
    .map(({ rule, times }) => ({ times, command: `walkie rules allow ${rule.tool}${rule.command ? ` "${rule.command}"` : ''}${rule.folder ? ` --folder "${rule.folder}"` : ''}${rule.project ? ` --project ${rule.project}` : ''}` }));
}
