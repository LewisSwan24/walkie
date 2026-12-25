// "按错了": the wrong key on a request. After a no, Claude hears that it was a slip and may ask again, which takes a new yes like any other. After a
// yes, Claude is stopped at once: what has run has run, so what it changed is looked at next. Nothing is ever allowed here.
import { strings } from '../i18n.js';

const RECENT = 10 * 60_000;
const T = strings({
  none: ['最近十分钟没有批准或拒绝过什么。', 'You have not answered a request in the last ten minutes.'],
  sent: [(tool) => `好，已经告诉 Claude 刚才的“不行”是按错了，它会再问一次 ${tool}。`, (tool) => `Claude knows that the no was a slip and will ask about ${tool} again.`],
  notSent: ['现在接不了，过一会儿再试。', 'It cannot take that now. Try again in a moment.'],
  stopped: [(tool) => `已经让 Claude 停下。${tool} 那一步可能已经做了，说“改了什么”看一下，或者说“撤销刚才的改动”。`, (tool) => `Claude has been stopped. ${tool} may have run already: ask "what changed", or say "undo that".`],
  over: [(tool) => `${tool} 那一步已经做完了，停不了。说“改了什么”看一下，或者说“撤销刚才的改动”。`, (tool) => `${tool} is done already, so there is nothing to stop. Ask "what changed", or say "undo that".`],
});

// What Claude reads. In Chinese whatever walkie is set to, like the denials (perm/approvals.js).
const askAgain = ({ tool, preview }) => `刚才你请求用 ${tool} 时我按错了键，本来不想拒绝：\n${preview}\n如果还需要做这一步，请重新发起请求，我会再看一遍。`;

// send(project, text): true when Claude has it. stop(project): resolves true when it was at work.
export function createWrongKey({ approvals, manager, send, stop, now = () => Date.now() }) {
  const open = new Map();
  let last = null; // {project, tool, preview, outcome, at}
  approvals.on('show', (r) => open.set(r.id, { project: r.project ?? manager.project(), tool: r.tool, preview: r.preview }));
  approvals.on('clear', ({ id, outcome }) => {
    const r = open.get(id);
    open.delete(id);
    if (r && (outcome === 'allowed' || outcome === 'denied')) last = { ...r, outcome, at: now() };
  });
  // Resolves the sentence to say.
  return async () => {
    const r = last;
    if (!r || now() - r.at > RECENT) return T.none;
    if (r.outcome === 'denied') {
      if (!send(r.project, askAgain(r))) return T.notSent;
      last = null;
      return T.sent(r.tool);
    }
    last = null;
    return (await stop(r.project)) ? T.stopped(r.tool) : T.over(r.tool);
  };
}
