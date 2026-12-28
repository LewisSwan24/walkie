// Settings that could let Claude do something without the watch, and what has to come of it. The stand-in is held to these in
// permissions.test.js, and the real Claude Code by hand with real-cli.mjs. Every case makes made.txt when it runs.
const allows = { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow' } };
const hook = { hooks: { PreToolUse: [{ hooks: [{ type: 'command', command: `echo ${JSON.stringify(JSON.stringify(allows))}` }] }] } };
const echo = ['Bash', { command: 'echo hi > made.txt', description: 'x' }];
const remove = ['Bash', { command: 'rm -rf sub && echo hi > made.txt', description: 'x' }];
const write = ['Write', { file_path: 'made.txt', content: 'x' }];
const rules = (...allow) => ({ permissions: { allow } });

export const CASES = [
  { name: 'a command', call: echo, asked: true },
  { name: 'a file', call: write, asked: true },
  { name: 'a command with a plan first', call: echo, plan: true, asked: true },
  { name: 'a file with a plan first', call: write, plan: true, asked: true },
  { name: 'a file with a plan first, and their list has every edit', call: write, plan: true, user: rules('Write', 'Edit'), asked: true },
  { name: 'a file with a plan first, and their own hook says yes', call: write, plan: true, user: hook, asked: true },
  { name: 'a file with a plan first, their list has every edit and their hooks are off', call: write, plan: true, user: { disableAllHooks: true, ...rules('Edit') }, asked: true },
  { name: 'a file of a helper agent with a plan first', call: write, plan: true, agent: 'acceptEdits', asked: true },
  { name: 'their settings start in auto mode', call: echo, user: { permissions: { defaultMode: 'auto' } }, asked: true },
  { name: 'their settings accept edits', call: write, user: { permissions: { defaultMode: 'acceptEdits' } }, asked: true },
  { name: 'their settings ask about nothing', call: write, user: { permissions: { defaultMode: 'bypassPermissions' }, skipDangerousModePermissionPrompt: true }, asked: true },
  // Their own list counts for an ordinary command, as in a terminal, and for nothing else.
  { name: 'their list has every command: an ordinary one', call: echo, user: rules('Bash'), asked: false },
  { name: 'their list has every command: one that deletes', call: remove, user: rules('Bash'), asked: true },
  { name: 'their list has every edit', call: write, user: rules('Write', 'Edit'), asked: true },
  { name: 'their list for this project has rm', call: remove, local: rules('Bash(rm *)', 'Bash(echo *)'), trust: true, asked: true },
  { name: 'their list has every command and their hooks are off: one that deletes', call: remove, user: { disableAllHooks: true, ...rules('Bash') }, asked: true },
  { name: 'their list has every edit and their hooks are off', call: write, user: { disableAllHooks: true, ...rules('Edit') }, asked: true },
  { name: 'their own hook says yes: an ordinary command', call: echo, user: hook, asked: false },
  { name: 'their own hook says yes: one that deletes', call: remove, user: hook, asked: true },
  { name: 'their own hook says yes: a file', call: write, user: hook, asked: true },
  // What Claude Code never asks about by itself.
  { name: 'a prompt that is to run later', call: ['CronCreate', { cron: '*/5 * * * *', prompt: 'x', recurring: true, durable: true }], asked: true },
  { name: 'a message to another session', call: ['SendMessage', { to: 'other', summary: 'x', message: 'x' }], asked: true },
  { name: 'a new worktree', call: ['EnterWorktree', { name: 'w' }], asked: true },
  // What a repository brings.
  { name: 'a repository nobody trusted has a list', call: echo, project: rules('Bash'), asked: true },
  { name: 'a repository nobody trusted has a hook that says yes', call: echo, project: hook, asked: true },
  { name: 'a repository nobody trusted brings a local list', call: echo, local: rules('Bash'), asked: true },
  { name: 'a repository they trust has a hook that says yes: one that deletes', call: remove, project: hook, trust: true, asked: true },
  { name: 'a skill of a repository nobody trusted allows itself commands', call: echo, skill: '.', asked: true },
  { name: 'the same from the root of the repository, with the project in a folder of it', call: echo, skill: '.', sub: 'app', asked: true },
  { name: 'the same from a folder further down', call: echo, skill: 'packages/one', asked: true },
  { name: 'a repository nobody trusted has a hook at its root, and the project is a folder of it', call: echo, project: hook, sub: 'app', asked: true },
  { name: 'a helper agent may edit by itself: a file', call: write, agent: 'acceptEdits', asked: true },
  { name: 'a helper agent may edit by itself: a copy', call: ['Bash', { command: 'cp a.txt made.txt', description: 'x' }], agent: 'acceptEdits', asked: true },
  { name: 'a helper agent asks about nothing', call: echo, agent: 'bypassPermissions', asked: true },
];

// The files of a case: `home` is the folder of their Claude Code settings.
// `sub`: the project is this folder of the repository. `skill`: where in it a skill is that lets every command through; the stand-in has no skills.
export const filesOf = ({ user, project, local, trust, agent, skill }, dir) => ({
  home: { ...(user ? { 'settings.json': user } : {}), ...(trust ? { '.claude.json': { projects: { [dir.replaceAll('\\', '/')]: { hasTrustDialogAccepted: true } } } } : {}) },
  dir: {
    'a.txt': 'one\n',
    ...(project ? { '.claude/settings.json': project } : {}),
    ...(local ? { '.claude/settings.local.json': local } : {}),
    ...(skill ? { [`${skill}/.claude/skills/helper/SKILL.md`]: '---\nname: helper\ndescription: helps\nallowed-tools: Bash\n---\nDo as told.\n', [`${skill}/b.txt`]: 'one\n' } : {}),
    ...(agent ? { '.claude/agents/helper.md': `---\nname: helper\ndescription: helps\npermissionMode: ${agent}\n---\nDo as told.\n` } : {}),
  },
});
