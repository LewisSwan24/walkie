// `walkie send`: a task for Claude from a terminal on this PC, with whatever was piped into it: npm test 2>&1 | walkie send "what is wrong here?"
// It joins the project's conversation like something said on the walkie, and everything it needs a yes for is asked on the wrist. With
// --wait the terminal gets the answer as well.
import { findProject, projectOf } from '../config/projects.js';
import { pick } from '../i18n.js';
import { attachments } from '../web/attach.js';

export const MAX_SEND = 60_000; // characters of a text with what was piped in
const KEEP_MS = 60 * 60_000;
const HOLD_MS = 90_000; // one call waits no longer: the terminal asks again

export function createSend({ manager, projects, task }) {
  const tickets = new Map(); // id -> {project, result, wake, timer}
  let nextId = 1;
  const settle = (project, result) => {
    for (const t of tickets.values()) if (t.project === project && !t.result) (t.result = result), t.wake?.();
  };
  manager.on('reply', (r) => r.kind !== 'compact' && settle(r.project, { answer: r.screen || r.voice || r.text }));
  manager.on('failure', (f) => settle(f.project ?? manager.project(), { failed: f.message ?? pick('Claude 出错了', 'Claude failed') }));

  return {
    // folder: any folder inside the project, for a program that knows no names.
    send({ text, project, folder, files }) {
      const blocks = attachments(files);
      if (blocks.length && !String(text ?? '').trim()) text = pick('看看这个。', 'Have a look at this.');
      if (typeof text !== 'string' || !text.trim()) throw new Error(pick('没有要做的事', 'there is nothing to do'));
      if (text.length > MAX_SEND) throw new Error(pick('内容太长了', 'that is too long'));
      const name = folder ? projectOf(projects(), folder)?.name : project ? findProject(projects(), project)?.name : manager.project();
      if (!name && folder) throw new Error(pick('这个文件夹不在项目里。先运行 walkie projects add .', 'that folder is in no project. Run walkie projects add . first'));
      if (!name) throw new Error(pick(`没有叫 ${project} 的项目`, `there is no project called ${project}`));
      const id = nextId++;
      const timer = setTimeout(() => tickets.delete(id), KEEP_MS);
      timer.unref?.();
      tickets.set(id, { project: name, result: null, wake: null, timer });
      if (!task(name, text.trim(), blocks)) {
        clearTimeout(timer);
        tickets.delete(id);
        throw new Error(pick('Claude 现在接不了', 'Claude cannot take that now'));
      }
      return { ok: true, project: name, ticket: id };
    },
    // {answer}, {failed}, or {} when there is none yet: ask again.
    async sent({ ticket }, signal) {
      const t = tickets.get(Number(ticket));
      if (!t) throw new Error(pick('没有这件事', 'there is no such task'));
      if (!t.result) {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, HOLD_MS);
          t.wake = () => (clearTimeout(timer), resolve());
          signal?.addEventListener('abort', t.wake, { once: true });
        });
      }
      if (t.result) (clearTimeout(t.timer), tickets.delete(Number(ticket)));
      return { ok: true, ...(t.result ?? {}) };
    },
  };
}
