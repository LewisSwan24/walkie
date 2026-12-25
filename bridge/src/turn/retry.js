// When Claude is too busy or cannot be reached, the work is taken up again by itself: after 45 seconds, and once more after three minutes.
// Anything they do in that project in the meantime, a stop included, ends it. What needs approval is still asked.
import { continueText } from '../claude/manager.js';
import { strings } from '../i18n.js';

const WAITS = [45_000, 180_000];
const KINDS = new Set(['overloaded', 'network']);
const T = strings({
  soon: [(sec) => `${sec < 60 ? `${sec} 秒` : `${sec / 60} 分钟`}后自动再试。`, (sec) => `Trying again in ${sec < 60 ? `${sec} seconds` : `${sec / 60} minutes`}.`],
});

// send(project, text): true when Claude has it.
export function createRetry({ manager, send, log = () => {} }) {
  const tries = new Map(); // project -> how many there were since its last answer
  const timers = new Map();
  const stop = (project) => {
    clearTimeout(timers.get(project));
    timers.delete(project);
  };
  manager.on('working', ({ project }) => stop(project));
  manager.on('reply', ({ project }) => tries.delete(project));
  return {
    // What to add to a failure's message: '' when nothing is tried again. Called once for each failure.
    after(f) {
      const project = f.project;
      const n = tries.get(project) ?? 0;
      if (!project || !KINDS.has(f.kind) || n >= WAITS.length) {
        tries.delete(project);
        return '';
      }
      stop(project);
      tries.set(project, n + 1);
      const timer = setTimeout(() => {
        timers.delete(project);
        log(`[retry] ${project}: try ${n + 1}`);
        send(project, continueText());
      }, WAITS[n]);
      timer.unref?.();
      timers.set(project, timer);
      return T.soon(WAITS[n] / 1000);
    },
    // They have said stop: nothing starts by itself.
    drop(project) {
      stop(project);
      tries.delete(project);
    },
    close: () => [...timers.keys()].forEach(stop),
  };
}
