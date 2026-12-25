// Programs of their own that walkie starts when something happens: a lamp for a request that waits, a line in a log for each answer. They
// are named in bridge/config.json (`run`), get what happened as one line of JSON on stdin, and can answer nothing: what they print is dropped.
import { spawn } from 'node:child_process';
import { OWN_SESSION } from '../commands/hooks.js';

const LONGEST_MS = 30_000;
const AT_ONCE = 4;

// run: {reply, failure, request, question}, each the program and its arguments, or an empty list.
export function createRunner({ run, manager, approvals, questions = null, log = () => {}, start = spawn, now = () => new Date() }) {
  let going = 0;
  function fire(event, what) {
    const [program, ...args] = run[event] ?? [];
    if (!program) return;
    if (going >= AT_ONCE) return log(`[run] ${event}: ${AT_ONCE} programs are still at work, this one is left out`);
    going++;
    let over = false;
    const done = (why) => {
      if (over) return;
      over = true;
      going--;
      if (why) log(`[run] ${event}: ${why}`);
    };
    let child;
    try {
      // OWN_SESSION: a claude started by it does not report back to walkie, which would go round in circles.
      child = start(program, args, { windowsHide: true, timeout: LONGEST_MS, stdio: ['pipe', 'ignore', 'ignore'], env: { ...process.env, [OWN_SESSION]: '1' } });
    } catch (err) {
      return done(`${program}: ${err.code ?? err.message}`);
    }
    child.on('error', (err) => done(`${program}: ${err.code ?? err.message}`));
    child.on('close', (code) => done(code ? `${program} ended with ${code}` : ''));
    child.stdin.on('error', () => {}); // it does not read what it is given
    child.stdin.end(`${JSON.stringify({ event, at: now().toISOString(), ...what })}\n`);
  }

  manager.on('reply', (r) => r.kind === 'reply' && fire('reply', { project: r.project, voice: r.voice ?? '', text: r.screen || r.voice || r.text || '' }));
  manager.on('failure', (f) => fire('failure', { project: f.project ?? manager.project(), text: f.message ?? '' }));
  approvals.on('show', (r) => fire('request', { project: r.project ?? manager.project(), tool: r.tool, preview: r.preview, risky: Boolean(r.risk) }));
  questions?.on('show', () => fire('question', { project: questions.current()?.project ?? manager.project() }));
}
