// "改完自动测试", for a project that has it switched on: when an answer has changed files and the tests have not run since, Claude is asked to run
// them. Running them needs its yes like any other command. Once for each change: a turn that only ran the tests changes nothing, so it ends there.
import { hasTests, nextSteps, RUN_TESTS } from './next-steps.js';

const DELAY_MS = 2500; // the answer can be seen first; shorter than the wait of queue.js, so that the tests come before what is lined up

export function createAutoTest({ manager, choices, scripts, send, delayMs = DELAY_MS }) {
  const timers = new Map();
  const drop = (project) => {
    clearTimeout(timers.get(project));
    timers.delete(project);
  };
  manager.on('reply', ({ project, kind }) => {
    drop(project);
    if (kind === 'compact' || !choices.get(project).check) return;
    const [step] = nextSteps(manager.did(project), { canTest: () => hasTests(scripts(project)) });
    if (step?.id !== RUN_TESTS) return;
    const timer = setTimeout(() => {
      timers.delete(project);
      send(project, step.text);
    }, delayMs);
    timer.unref?.();
    timers.set(project, timer);
  });
  manager.on('working', ({ project }) => drop(project)); // they went on with something else
  return { close: () => [...timers.keys()].forEach(drop) };
}
