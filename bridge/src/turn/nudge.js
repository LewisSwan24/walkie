// A word when Claude has been at one thing for long: after ten minutes, half an hour and an hour, so that a turn which is stuck does not go
// unnoticed. And a choice when a single command has run for five minutes, such as a server that never ends: wait, stop, or have it run in the
// background. It can be switched off, and it says nothing while an answer of theirs is what Claude waits for.
import { strings } from '../i18n.js';

const AFTER = [10, 30, 60]; // minutes
const COMMAND_MS = 5 * 60_000;
const T = strings({
  command: ['命令还没结束', 'Still running'],
  stuck: [(name, what) => `${name} 的这条命令跑了 5 分钟还没结束：\n${what}`, (name, what) => `${name} has had this command running for 5 minutes:\n${what}`],
  wait: ['再等等', 'Keep waiting'],
  stop: ['停下来', 'Stop it'],
  behind: ['改成在后台运行', 'Run it in the background'],
  ask: ['刚才那条命令一直没有结束，我停掉了。把它放到后台运行，然后接着做。', 'That command never ended, so I stopped it. Run it in the background and go on.'],
  long: [(name, n, what) => `${name} 已经忙了 ${n} 分钟${what ? `，现在在做：${what}` : ''}。`, (name, n, what) => `${name} has been at work for ${n} minutes${what ? `, now on: ${what}` : ''}.`],
});

// approvals: a command waits for its yes first, and its time begins after that. list(): the S3's lists (createMenu).
export function createNudge({ manager, turn, store, approvals = null, list = () => null, waiting = () => false, commandMs = COMMAND_MS }) {
  const running = new Map(); // project -> {startedAt, timers}
  const on = () => store.pref?.('nudge') !== false;

  function stop(project) {
    running.get(project)?.timers.forEach(clearTimeout);
    running.delete(project);
  }
  function tell(project, minutes) {
    const p = manager.overview().find((x) => x.name === project);
    if (!on() || !p?.busy || waiting(project)) return;
    turn().nudge(T.long(project, minutes, p.todo?.now || p.summary || ''));
  }
  manager.on('working', ({ project, startedAt }) => {
    if (running.get(project)?.startedAt === startedAt) return;
    stop(project);
    const timers = AFTER.map((n) => {
      const t = setTimeout(() => tell(project, n), Math.max(0, startedAt + n * 60_000 - Date.now()));
      t.unref?.();
      return t;
    });
    running.set(project, { startedAt, timers });
  });
  manager.on('idle', ({ project }) => stop(project));

  const commands = new Map(); // project -> {what, timer}
  function ended(project) {
    clearTimeout(commands.get(project)?.timer);
    commands.delete(project);
  }
  function began(project, what) {
    ended(project);
    const timer = setTimeout(() => {
      if (!on() || waiting(project)) return;
      const act = async (then) => {
        await manager.stop(project);
        if (then) turn().task(project, then, 'nudge');
      };
      list()?.open(() => ({ title: T.command, text: T.stuck(project, what), items: [{ label: T.wait, run: () => {} }, { label: T.stop, run: () => act() }, { label: T.behind, run: () => act(T.ask) }] }), { alone: true });
    }, commandMs);
    timer.unref?.();
    commands.set(project, { what, timer });
  }
  manager.on('command', ({ project, summary }) => began(project, summary));
  manager.on('command-end', ({ project }) => ended(project));
  manager.on('idle', ({ project }) => ended(project));
  approvals?.on('clear', () => {
    for (const [project, { what }] of [...commands]) began(project, what);
  });

  return {
    get: on,
    set: (value) => store.setPref?.('nudge', value === true),
    close() {
      [...running.keys()].forEach(stop);
      [...commands.keys()].forEach(ended);
    },
  };
}
