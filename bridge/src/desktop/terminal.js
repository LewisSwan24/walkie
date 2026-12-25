// "在电脑上接着聊": opens a terminal on this PC, in the project's folder, with Claude Code going on from the conversation there is. It goes on in a
// copy, as picking a conversation up from the PC does the other way round, so that two processes never write to the same one. "接着电脑上的对话" brings
// it back. Nothing that was said or written gets into the command: only an id of the shape Claude gives its conversations.
import { spawn } from 'node:child_process';
import { pick } from '../i18n.js';

const ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SCRIPT = ['on run argv', 'tell application "Terminal"', 'do script "cd " & quoted form of item 1 of argv & " && claude --resume " & item 2 of argv & " --fork-session"', 'activate', 'end tell', 'end run'];

export function terminalCommand({ folder, id, platform = process.platform }) {
  if (!ID.test(id)) throw new Error('that is no conversation of Claude Code');
  const claude = ['claude', '--resume', id, '--fork-session'];
  if (platform === 'win32') return { program: 'cmd', args: ['/c', 'start', 'Claude Code', 'cmd', '/k', ...claude], cwd: folder };
  if (platform === 'darwin') return { program: 'osascript', args: [...SCRIPT.flatMap((line) => ['-e', line]), folder, id], cwd: folder };
  return { program: 'x-terminal-emulator', args: ['-e', ...claude], cwd: folder };
}

// Resolves when the terminal has been asked for; rejects when there is no program to open one with.
export function openTerminal(what, { start = spawn } = {}) {
  const { program, args, cwd } = terminalCommand(what);
  return new Promise((resolve, reject) => {
    const child = start(program, args, { cwd, stdio: 'ignore', detached: process.platform !== 'win32', windowsHide: true });
    child.once('error', () => reject(new Error(pick('打不开终端。', 'No terminal could be opened.'))));
    child.once('spawn', () => {
      child.unref?.();
      resolve();
    });
  });
}

// What `turn` and the page call: go(id?) opens this project's conversation, or the one named, and gives back what to say about it.
export function createToPc({ manager, folderOf, open = openTerminal, log = () => {} }) {
  return async function go(id = null) {
    const project = manager.project();
    const talk = manager.talks().find((t) => (id ? t.id === id : t.current));
    if (!talk) return pick('这里还没有对话可以转过去。', 'There is no conversation here to take over.');
    if (talk.current && manager.overview().find((p) => p.name === project)?.busy) return pick('Claude 还在做事，等它做完再转过去。', 'Claude is still at work. Take it over when that is done.');
    await open({ folder: folderOf(project), id: talk.id });
    log(`[pc] a terminal goes on with a conversation of ${project}`);
    return pick('在电脑上打开了，接着聊就行。回来的时候说「接着电脑上的对话」。', 'It is open on the PC. When you are back here, say "pick up from the PC".');
  };
}
