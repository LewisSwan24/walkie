// Writes what happens into the history: their words, Claude's answers, the tool calls that asked for a yes, and what went wrong.
export function recordHistory({ history, manager, approvals, turn }) {
  turn.on('sent', ({ project, text, via }) => history.add('said', project, text, via === 'voice' ? {} : { by: via }));
  manager.on('reply', (r) => {
    if (r.kind === 'reply') history.add('reply', r.project, r.screen || r.voice || r.text, { voice: r.voice, ms: r.ms, costUsd: r.costUsd, ...(r.tests ? { tests: r.tests } : {}) });
  });
  const notice = (p) => history.add('notice', p.project ?? manager.project(), p.text ?? p.message);
  manager.on('notice', notice);
  manager.on('failure', notice);
  // Claude's questions write themselves down, with their answers (perm/questions.js).
  const open = new Map();
  approvals.on('show', (r) => open.set(r.id, r));
  approvals.on('clear', ({ id, outcome }) => {
    const r = open.get(id);
    open.delete(id);
    if (r && outcome !== 'asked') history.add('approval', r.project ?? manager.project(), `${r.tool}\n${r.preview}`, { tool: r.tool, outcome, ...(r.risk ? { risk: r.risk } : {}) });
  });
}
