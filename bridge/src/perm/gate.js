// What Claude Code is about to do without asking anybody. Their own allow list, a hook that says yes, or a helper agent that may edit by
// itself would let a call through before the permission tool hears of it (tried with claude 2.1.285). Claude Code asks here before each
// call that can change something, and "ask" sends the call to the watch whatever else would have allowed it. It never allows one.
import path from 'node:path';
import { ASKING_MODES } from '../claude/process.js';

const same = (p) => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
const isPlan = (file, plans) => typeof file === 'string' && path.isAbsolute(file) && /\.md$/i.test(file) && same(path.dirname(file)) === same(plans);
const FILES = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

// riskOf({tool, input, project}): perm/risk.js. An ordinary command that their own list allows runs as it does in a terminal.
// `plans`: the folder where Claude Code keeps its plans. While it plans, writing one there is left to Claude Code, which lets a session write its own
// plan and nothing else; the plan itself comes to the watch when it is ready.
export const createGate = ({ riskOf, plans = null }) => ({ tool, input, mode, project }) => {
  if (FILES.has(tool)) return !(mode === 'plan' && plans && isPlan(input?.file_path, plans));
  return (Boolean(mode) && !ASKING_MODES.has(mode)) || Boolean(riskOf({ tool, input, project }));
};
