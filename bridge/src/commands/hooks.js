// `walkie notify`, `walkie hook` and `walkie hooks`: how Claude Code sessions at the PC reach the wrist (desktop/desktop.js).
//   notify "text"      says a text on the wrist, from a script or a build
//   ask "q" yes no     asks on the wrist and prints what was chosen, for a script
//   status             what the running bridge is doing
//   hook               what Claude Code runs: its input on stdin, a decision on stdout when there is one. Never fails and never holds it up
//   hooks install      puts `walkie hook` in ~/.claude/settings.json, beside whatever hooks are there; remove takes it out
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openUrl } from '../desktop/open-url.js';
import { callBridge, readRunFile } from '../desktop/runfile.js';
import { UsageError } from '../dev/args.js';
import { pick } from '../i18n.js';
import { readFlags } from './flags.js';

export const OWN_SESSION = 'WALKIE_SESSION'; // set for the claude processes walkie runs itself: their hooks have nothing to add
const BIN = fileURLToPath(new URL('../../bin/walkie.js', import.meta.url));

export function parseNotify(argv) {
  const { words, flags } = readFlags('notify', argv, { valued: ['project'] });
  if (!words.length) throw new UsageError('walkie notify needs a text');
  return { command: 'notify', text: words.join(' '), project: flags.project ?? '' };
}

export function parseAsk(argv) {
  const { words, flags } = readFlags('ask', argv, { valued: ['project', 'wait'] });
  const [question, ...options] = words;
  if (options.length < 2) throw new UsageError('walkie ask needs a question and at least two answers, such as: walkie ask "Deploy now?" yes no');
  if (flags.wait !== undefined && !(/^\d{1,3}$/.test(flags.wait) && Number(flags.wait) >= 5 && Number(flags.wait) <= 280)) throw new UsageError('--wait is 5 to 280 seconds');
  return { command: 'ask', question, options, project: flags.project ?? '', seconds: flags.wait === undefined ? undefined : Number(flags.wait) };
}

// Prints the answer and exits 0; 1 with nothing printed when nobody chose.
export async function askCommand({ question, options, project, seconds }, { say = console.log, err = console.error } = {}) {
  try {
    const { answer } = await callBridge('question', { question, options, project, seconds });
    if (answer !== null) say(answer);
    else err(pick('没有人回答。', 'Nobody answered.'));
    return answer === null ? 1 : 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}

export function parseStatus(argv) {
  const { words, flags } = readFlags('status', argv, { plain: ['live', 'json', 'short'] });
  if (words.length || Object.keys(flags).length > 1) throw new UsageError('walkie status takes --live, --json or --short');
  return { command: 'status', short: flags.short === true, live: flags.live === true, json: flags.json === true };
}

// `--live`: drawn again every two seconds until Ctrl+C. `--json`: what the bridge says, for a script.
// `--short`: one line for a prompt, tmux or a status bar, and nothing at all when walkie does not run.
export function shortStatus(s) {
  const busy = s.projects.filter((p) => p.busy).map((p) => p.name);
  const fresh = s.projects.filter((p) => !p.busy && p.unread).map((p) => p.name);
  return [s.waiting ? pick('! 等你回答', '! waits for you') : '', busy.length ? `… ${busy.join(' ')}` : '', fresh.length ? `* ${fresh.join(' ')}` : ''].filter(Boolean).join('  ') || 'walkie';
}

export async function statusCommand(options = {}, io = {}) {
  if (options.short) {
    const s = await (io.call ?? callBridge)('overview', {}).catch(() => null);
    if (s) (io.say ?? console.log)(shortStatus(s));
    return s ? 0 : 1;
  }
  if (options.json) {
    try {
      console.log(JSON.stringify(await callBridge('overview', {}), null, 2));
      return 0;
    } catch (e) {
      console.error(`walkie: ${e.message}`);
      return 1;
    }
  }
  if (!options.live) return printStatus(io);
  for (;;) {
    const lines = [];
    const code = await printStatus({ say: (l) => lines.push(l), err: (l) => lines.push(l) });
    process.stdout.write(`\x1b[H\x1b[2J${new Date().toLocaleTimeString('en-GB')}\n${lines.join('\n')}\n`);
    if (code) return code;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

async function printStatus({ say = console.log, err = console.error, now = Date.now } = {}) {
  try {
    const s = await callBridge('overview', {});
    const d = s.device;
    say(d.connected ? pick(`手表连着${d.battery === undefined ? '' : `，电量 ${d.battery}%${d.charging ? '，在充电' : ''}`}`, `The walkie is connected${d.battery === undefined ? '' : `, battery ${d.battery}%${d.charging ? ', charging' : ''}`}`) : pick('手表没有连上', 'The walkie is not connected'));
    for (const p of s.projects) {
      const min = p.startedAt ? Math.max(1, Math.round((now() - p.startedAt) / 60_000)) : 0;
      const doing = p.busy ? pick(`忙了 ${min} 分钟`, `busy for ${min} min`) : p.unread ? pick('有新回答', 'a new answer') : pick('闲着', 'idle');
      say(`${p.active ? '*' : ' '} ${p.name}  ${[doing, p.failed ? pick(`测试 ${p.failed} 项没过`, `tests: ${p.failed} failed`) : '', p.busy ? p.steps : '', p.busy ? p.tool : ''].filter(Boolean).join('  ')}`);
    }
    if (s.waiting) say(pick('有请求在等你回答', 'Something is waiting for your answer'));
    if (s.cut?.length) say(pick(`做到一半停下的：${s.cut.join('、')}`, `Cut off halfway: ${s.cut.join(', ')}`));
    if (s.missed) say(pick(`错过 ${s.missed} 个请求，对手表说「再问我一次」`, `Requests you missed: ${s.missed}. Say "ask me again" to the watch`));
    if (s.notes) say(pick(`${s.notes} 条留言还没发`, `Voice notes not sent: ${s.notes}`));
    if (s.queued) say(pick(`排着 ${s.queued} 件事`, `${s.queued} lined up`));
    if (s.next) say(pick(`下一个提醒：${new Date(s.next).toLocaleString('zh-CN')}`, `Next reminder: ${new Date(s.next).toLocaleString('en-GB')}`));
    for (const l of s.limits) say(pick(`${l.name}用了 ${l.percent}%，${l.resets} 重置`, `${l.name}: ${l.percent}% used, resets at ${l.resets}`));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}

export function parseOpen(argv) {
  if (argv.length) throw new UsageError('walkie open takes nothing: it opens the page of the walkie that runs');
  return { command: 'open' };
}

export function openCommand({ say = console.log, err = console.error, run = readRunFile(), show = openUrl } = {}) {
  if (!run) {
    err(pick('walkie: 没有在运行。先运行 walkie。', 'walkie: it is not running. Start walkie first.'));
    return 1;
  }
  const url = `http://127.0.0.1:${run.port}/`;
  show(url);
  say(url);
  return 0;
}

export function parseHook(argv) {
  if (argv.length) throw new UsageError('walkie hook takes nothing: Claude Code runs it');
  return { command: 'hook' };
}

export function parseHooks(argv) {
  const { words, flags } = readFlags('hooks', argv, { plain: ['approvals'] });
  const [action = 'show', ...rest] = words;
  if (!['show', 'install', 'remove'].includes(action) || rest.length) throw new UsageError('walkie hooks is install [--approvals], remove or show');
  if (flags.approvals && action !== 'install') throw new UsageError('--approvals goes with install');
  return { command: 'hooks', action, approvals: Boolean(flags.approvals) };
}

export async function notifyCommand({ text, project }, { say = console.log, err = console.error } = {}) {
  try {
    await callBridge('notify', { kind: 'note', project, text });
    say(pick('告诉手表了。', 'The walkie has been told.'));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}

async function readAll(input) {
  const chunks = [];
  for await (const chunk of input) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const NEEDS_INPUT = new Set(['AskUserQuestion', 'ExitPlanMode']); // a yes to these counts only with their input

// What a hook's input asks of the bridge: {name, body}, or null for nothing.
export function hookCall(data) {
  const project = path.basename(String(data?.cwd ?? ''));
  switch (data?.hook_event_name) {
    case 'Stop':
      if (data.background_tasks?.length) return null; // it is only waiting for something of its own
      return data.last_assistant_message ? { name: 'notify', body: { kind: 'done', project, text: String(data.last_assistant_message) } } : null;
    case 'StopFailure':
      return { name: 'notify', body: { kind: 'failed', project, text: String(data.last_assistant_message ?? data.error ?? 'error') } };
    case 'Notification':
      return data.notification_type === 'permission_prompt' ? { name: 'notify', body: { kind: 'waiting', project } } : null;
    case 'PermissionRequest':
      return { name: 'ask', body: { tool: data.tool_name, input: data.tool_input ?? {}, project } };
    default:
      return null;
  }
}

// Whatever goes wrong here is nobody's concern but the bridge's: the session at the PC goes on as if there were no walkie.
export async function hookCommand({ input = process.stdin, out = (text) => process.stdout.write(text), env = process.env, call = callBridge } = {}) {
  if (env[OWN_SESSION]) return 0;
  try {
    const wanted = hookCall(JSON.parse(await readAll(input)));
    if (!wanted) return 0;
    const answer = await call(wanted.name, wanted.body);
    if (wanted.name === 'ask' && (answer.decision === 'allow' || answer.decision === 'deny')) {
      out(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: answer.decision, ...(answer.decision === 'deny' && answer.message ? { message: answer.message } : {}), ...(answer.decision === 'allow' && answer.updatedInput && NEEDS_INPUT.has(wanted.body.tool) ? { updatedInput: answer.updatedInput } : {}) } } }));
    }
  } catch {
    // walkie is not running, or did not answer
  }
  return 0;
}

const settingsFile = () => path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(homedir(), '.claude'), 'settings.json');
const isOurs = (h) => h?.type === 'command' && Array.isArray(h.args) && h.args.at(-1) === 'hook' && /walkie\.js$/.test(h.args.at(-2) ?? '');

const ourEvents = (settings) => Object.entries(settings.hooks ?? {}).filter(([, groups]) => Array.isArray(groups) && groups.some((g) => g?.hooks?.some?.(isOurs))).map(([event]) => event);
// Whether `walkie hooks install` has been done here.
export function hooksInstalled(file = settingsFile()) {
  try {
    return ourEvents(JSON.parse(readFileSync(file, 'utf8'))).length > 0;
  } catch {
    return false;
  }
}

function withoutOurs(hooks) {
  const out = {};
  for (const [event, groups] of Object.entries(hooks ?? {})) {
    if (!Array.isArray(groups)) {
      out[event] = groups; // not a shape we know: it stays as it is
      continue;
    }
    const kept = groups.map((g) => (Array.isArray(g?.hooks) ? { ...g, hooks: g.hooks.filter((h) => !isOurs(h)) } : g)).filter((g) => !Array.isArray(g?.hooks) || g.hooks.length);
    if (kept.length) out[event] = kept;
  }
  return out;
}

export function hooksCommand({ action, approvals }, { file = settingsFile(), say = console.log, err = console.error } = {}) {
  try {
    let settings = {};
    let there = true;
    try {
      settings = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw new Error(pick(`${file} 用不了（${e.code ?? '不是有效的 JSON'}），没有改动`, `${file} cannot be used (${e.code ?? 'not valid JSON'}); nothing was changed`));
      there = false;
    }
    const on = ourEvents(settings);
    if (action === 'show') {
      say(on.length ? pick(`装好了：${on.join('、')}`, `installed: ${on.join(', ')}`) : pick('没有装。', 'not installed.'));
      say(pick('walkie hooks install：你离开电脑后，电脑上的 Claude Code 做完了会在手表上告诉你。\n  加 --approvals：它要批准的操作也能在手表上回答。', 'walkie hooks install: once you have left the PC, the wrist tells you when Claude Code there is done.\n  With --approvals you can also answer what it asks permission for.'));
      return 0;
    }
    const hooks = withoutOurs(settings.hooks);
    if (action === 'install') {
      const hook = (more = {}) => ({ type: 'command', command: process.execPath, args: [BIN, 'hook'], ...more });
      const add = (event, group) => (hooks[event] = [...(hooks[event] ?? []), group]);
      add('Stop', { hooks: [hook({ async: true, timeout: 30 })] });
      add('StopFailure', { hooks: [hook({ async: true, timeout: 30 })] });
      if (approvals) add('PermissionRequest', { hooks: [hook({ timeout: 600 })] });
      else add('Notification', { matcher: 'permission_prompt', hooks: [hook({ async: true, timeout: 30 })] });
    } else if (!on.length) {
      say(pick('本来就没有装。', 'It was not installed.'));
      return 0;
    }
    const next = { ...settings, hooks };
    if (!Object.keys(hooks).length) delete next.hooks;
    mkdirSync(path.dirname(file), { recursive: true });
    if (there) copyFileSync(file, `${file}.before-walkie`);
    writeFileSync(`${file}.tmp`, `${JSON.stringify(next, null, 2)}\n`);
    renameSync(`${file}.tmp`, file);
    say(action === 'install' ? pick(`装好了，新开的 Claude Code 对话会用上。原来的设置留在 ${file}.before-walkie。`, `Installed. New Claude Code sessions use it. The settings as they were are in ${file}.before-walkie.`) : pick('拿掉了。', 'Removed.'));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}
