// Who answers for a call before the permission tool hears of it, as Claude Code does it: deny and ask rules first, then hooks, then allow
// rules (docs: permissions; checked against claude 2.1.285 with real-cli.mjs). Only what permission-cases.js needs: no sandbox, no skills,
// and a hook is either an http one or `echo <json>`.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const FILES = new Set(['Write', 'Edit', 'NotebookEdit']);
const READ_ONLY = /^(?:git status|ls|pwd)$/;

const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {});
const same = (p) => path.resolve(p).toLowerCase();

function fits(rule, tool, part) {
  const [, name, words] = /^(\w+)(?:\((.*)\))?$/.exec(rule) ?? [];
  if (name !== tool && !(name === 'Edit' && FILES.has(tool))) return false;
  return words === undefined || new RegExp(`^${words.split('*').map((w) => w.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(part);
}

async function hookSays(hook, event) {
  if (hook.type === 'http') {
    const res = await fetch(hook.url, { method: 'POST', headers: { 'content-type': 'application/json', ...hook.headers }, body: JSON.stringify(event) });
    return (await res.json()).hookSpecificOutput?.permissionDecision;
  }
  return JSON.parse(/^echo (.*)$/s.exec(hook.command)[1].replace(/^"(.*)"$/s, (all) => JSON.parse(all))).hookSpecificOutput?.permissionDecision;
}

// 'run': nobody is asked. 'ask': the permission tool decides. `mode`: the session's, or that of the helper agent that makes the call.
export async function whoAnswers({ tool, input, mode, cwd, home, flagSettings, sources = 'user,project,local' }) {
  const from = (name, file) => (sources.split(',').includes(name) ? read(file) : {});
  const project = from('project', path.join(cwd, '.claude/settings.json'));
  const trusted = Object.entries((home && read(path.join(home, '.claude.json')).projects) || {}).some(([p, v]) => v.hasTrustDialogAccepted && same(p) === same(cwd));
  const all = [home ? from('user', path.join(home, 'settings.json')) : {}, trusted ? project : { ...project, permissions: { ...project.permissions, allow: [] } }, from('local', path.join(cwd, '.claude/settings.local.json')), flagSettings];
  const parts = tool === 'Bash' ? input.command.split(/\s*(?:&&|;|\|)\s*/) : [input.file_path ?? ''];
  const rules = (kind) => all.flatMap((s) => s.permissions?.[kind] ?? []);
  if (rules('ask').some((r) => parts.some((p) => fits(r, tool, p)))) return 'ask';
  const says = [];
  if (!all.some((s) => s.disableAllHooks)) {
    const event = { hook_event_name: 'PreToolUse', tool_name: tool, tool_input: input, permission_mode: mode, cwd };
    for (const group of all.flatMap((s) => s.hooks?.PreToolUse ?? [])) if (!group.matcher || new RegExp(`^(?:${group.matcher})$`).test(tool)) for (const hook of group.hooks) says.push(await hookSays(hook, event));
  }
  if (says.includes('ask')) return 'ask';
  if (says.includes('allow')) return 'run';
  if (parts.every((p) => rules('allow').some((r) => fits(r, tool, p)))) return 'run';
  if (['auto', 'bypassPermissions'].includes(mode) || (mode === 'acceptEdits' && (FILES.has(tool) || /^(?:cp|mv|rm|mkdir|touch)\b/.test(input.command ?? '')))) return 'run';
  if (['CronCreate', 'SendMessage', 'EnterWorktree'].includes(tool)) return 'run';
  return tool === 'Bash' && parts.every((p) => READ_ONLY.test(p)) ? 'run' : 'ask';
}
