// One claude process (spec 6.4): its command line, what comes out of it as events, a way to write to it and a way to end it.
// It decides nothing about a session; the manager does that. Everything that touches the operating system is injectable.
import { spawn as nodeSpawn } from 'node:child_process';
import { createLineSplitter, parseEvent, userLine } from './stream.js';
import { voiceRules } from './voice.js';

export const STDERR_TAIL = 4000; // characters of stderr kept, for the error message when the process dies
export const DRAIN_MS = 200; // how long output may still arrive after the process has exited (a grandchild can hold the pipe open)
// How long kill() waits for the exit after taskkill. Windows tears a process down after taskkill returns, and until then the
// process holds its working folder, so a caller that removes or reuses that folder at once met EPERM.
export const KILL_WAIT_MS = 5000;
export const PERMISSION_TOOL = 'mcp__walkie__approve';
const PROGRESS_TOOL = 'mcp__walkie__progress'; // says a line on the wrist and does nothing else, so it is not asked about
const REMIND_TOOL = 'mcp__walkie__remind'; // sets a reminder, which only tells them something (turn/claude-reminds.js); they hear that it was set

// Every step has to come to the watch. Without a mode of its own a session starts in the one of their settings, and in 'auto' a classifier
// answers in their place; it does so while planning as well. This goes over their settings and changes nothing in the file.
export const ASKING_MODES = new Set(['default', 'manual', 'plan']); // 'manual' is another name for 'default' in newer versions
// An ask rule goes before every allow rule and every hook that says yes; `Edit` stands for all the tools that change a file. The other
// three are ones Claude Code never asks about by itself: a prompt that runs later in whatever session is open in the folder then, a message
// to another session, and a new worktree, where an undo from the watch does not reach. For commands
// perm/gate.js is asked. `onFailure` is for versions that know it (2.1.295).
// A session that begins with a plan writes it into a file of Claude Code's own first, and an ask rule would send that file to the watch before the plan:
// there perm/gate.js alone asks about files.
const askAlways = (mcpUrl, mcpToken, hooksOff, plan) => {
  const gate = { type: 'http', url: mcpUrl.replace(/\/mcp(?=\/|$)/, '/gate'), headers: { Authorization: `Bearer ${mcpToken}` }, timeout: 10, onFailure: 'block' };
  return JSON.stringify({
    permissions: { disableAutoMode: 'disable', disableBypassPermissionsMode: 'disable', ask: [...(plan && !hooksOff ? [] : ['Edit']), 'CronCreate', 'SendMessage', 'EnterWorktree', ...(hooksOff ? ['Bash', 'PowerShell'] : [])] },
    sandbox: { autoAllowBashIfSandboxed: false },
    hooks: { PreToolUse: [{ matcher: 'Bash|PowerShell|Edit|MultiEdit|Write|NotebookEdit', hooks: [gate] }] },
  });
};

// `untrusted` and `hooksOff` come from their-settings.js.
// The arguments after the command, as in spec 6.4. The MCP config is one JSON argument: nothing here passes through a shell.
// `effort` null is Claude Code's own; `plan` starts it in plan mode, where it may read and has to have its plan approved first.
export function claudeArgs({ model, effort = null, plan = false, talk = 'normal', tongue = 'auto', mcpUrl, mcpToken, resume = null, fork = false, untrusted = false, hooksOff = false }) {
  const mcpConfig = { mcpServers: { walkie: { type: 'http', url: mcpUrl, headers: { Authorization: `Bearer ${mcpToken}` } } } };
  return [
    '-p',
    '--input-format', 'stream-json',
    '--output-format', 'stream-json',
    '--verbose',
    '--model', model,
    ...(effort ? ['--effort', effort] : []),
    '--permission-mode', plan ? 'plan' : 'default',
    '--settings', askAlways(mcpUrl, mcpToken, hooksOff, plan),
    ...(untrusted ? ['--setting-sources', 'user'] : []),
    '--strict-mcp-config',
    '--mcp-config', JSON.stringify(mcpConfig),
    '--permission-prompt-tool', PERMISSION_TOOL,
    '--allowedTools', `${PROGRESS_TOOL},${REMIND_TOOL}`,
    '--append-system-prompt', voiceRules(talk, tongue),
    ...(resume ? ['--resume', resume] : []),
    ...(resume && fork ? ['--fork-session'] : []), // a copy of the session with its own id: the one resumed is never written to
  ];
}

// Ends a process and everything it started. On Windows `taskkill /T` is the only thing that reaches the grandchildren (a
// Bash tool that is running, say); elsewhere the process alone is killed. Resolves when the attempt is over, whatever came of it.
export function killTree(pid, { spawn = nodeSpawn, platform = process.platform } = {}) {
  return new Promise((resolve) => {
    if (!Number.isInteger(pid) || pid <= 0) return resolve();
    if (platform !== 'win32') {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // already gone
      }
      return resolve();
    }
    const killer = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    killer.once('error', () => resolve());
    killer.once('exit', () => resolve());
  });
}

// Starts `command` (a program and the arguments that go before `args`) in `cwd`.
//   onEvent(object)     one parsed line of stdout
//   onJunk(line)        a line of stdout that is not a JSON object
//   onExit({code, signal, error, stderr})   once, when the process has ended or could not start; `stderr` is its tail
// Returns {pid, send(text, blocks?), closeInput(), kill(), stderrTail()}. send says whether the text could be written.
export function spawnClaude({ command, args, cwd, env }, { onEvent = () => {}, onJunk = () => {}, onExit = () => {} } = {}, { spawn = nodeSpawn, kill = killTree, killWaitMs = KILL_WAIT_MS } = {}) {
  const [program, ...leading] = command;
  const child = spawn(program, [...leading, ...args], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let stderr = '';
  let finished = false;
  let drain = null;
  let stdinOpen = true;
  let exited = false;
  let onExited = () => {};
  const gone = new Promise((resolve) => (onExited = resolve));
  const ended = () => ((exited = true), onExited());

  const splitter = createLineSplitter((line) => {
    const event = parseEvent(line);
    if (event) onEvent(event);
    else onJunk(line);
  });
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => splitter.push(chunk));
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + chunk).slice(-STDERR_TAIL);
  });
  child.stdin.on('error', () => {
    stdinOpen = false; // the process went away between two writes; its exit says why
  });

  function finish(info) {
    if (finished) return;
    finished = true;
    stdinOpen = false;
    clearTimeout(drain);
    splitter.end();
    onExit({ code: null, signal: null, ...info, stderr });
  }
  child.once('error', (error) => (ended(), finish({ error })));
  child.once('exit', (code, signal) => {
    ended();
    drain = setTimeout(() => finish({ code, signal }), DRAIN_MS);
  });
  child.once('close', (code, signal) => finish({ code, signal }));

  return {
    pid: child.pid,
    send(text, blocks) {
      if (!stdinOpen) return false;
      child.stdin.write(userLine(text, blocks));
      return true;
    },
    // Closes stdin, which makes claude finish what it is doing and exit with code 0.
    closeInput() {
      if (!stdinOpen) return;
      stdinOpen = false;
      child.stdin.end();
    },
    // Done when the process has exited, or killWaitMs after taskkill if no exit is ever seen.
    async kill() {
      await kill(child.pid);
      if (exited) return;
      let timer;
      await Promise.race([gone, new Promise((resolve) => (timer = setTimeout(resolve, killWaitMs)))]);
      clearTimeout(timer);
    },
    stderrTail: () => stderr,
  };
}
