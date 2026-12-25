// What Claude is to do after what it is doing now: "等做完再跑测试", or the steps of a phrase written "run the tests >> commit". Each project has its
// own line. The next one goes when the turn before it has ended with an answer; after a failure or a stop the line waits until they say go on,
// so that nothing is built on work that did not get done. Every step asks for its approvals as usual. After a restart the lines are there still, and
// wait for their yes: what was being done before them may not have been finished.
import { dataFile } from '../config/home.js';
import { loadList, saveList } from '../config/list-file.js';
import { strings } from '../i18n.js';
import { LISTS } from '../ui/names.js';
import { withNews } from './after.js';

const DELAY_MS = 5000; // the answer can be seen before the next one starts
const MAX = 20; // in one project
const T = strings({
  waits: ['停着', 'waiting'],
  heldText: [(name, n) => `${name} 刚才没有做完，后面还排着 ${n} 件事。`, (name, n) => `${name} did not finish the last one. Still lined up: ${n}.`],
  firstFailed: [(name, n) => `${name} 没有做完，还有 ${n} 件事在等着。`, (name, n) => `${name} did not finish. Waiting for it: ${n}.`],
  startNow: ['现在就开始', 'Start them now'],
  goOn: ['接着做', 'Go on'],
  dropAll: ['都不做了', 'Drop them all'],
  keep: ['先留着', 'Leave them'],
  back: ['返回', 'Back'],
  drop: ['不做这件了', 'Drop this one'],
  first: ['先做这件', 'Do this one first'],
  full: ['排队的事太多了，先去掉几件', 'too many are lined up: drop some first'],
});

const LATER = [
  /^(?:请|帮我|麻烦)?(?:等|等到)(?:它|他|这个|这件事|这轮|现在这个|手上的|Claude)?(?:都)?(?:做完|忙完|完成|跑完|弄完|干完|结束)(?:了)?(?:之后|以后|后)?[\s,，]*(?:再|就|然后|请|帮我)*[\s,，]*(.+)$/is,
  /^(?:please )?(?:when|once|after) (?:(?:it|he|that|this|claude)(?:'s| is| has)?|you(?:'re| are))(?: (?:done|finished|over|ready))?(?: with (?:that|this|it))?[\s,]+(?:then )?(?:please )?(.+)$/is,
];

// What is to be done later, or null when that is not what was asked.
export function readLater(text) {
  const said = String(text ?? '').trim();
  for (const p of LATER) {
    const m = p.exec(said);
    if (m?.[1].trim()) return m[1].trim();
  }
  return null;
}

export const defaultQueueFile = (env = process.env) => dataFile('queue.json', env);

const DROPS = [
  /^(?:请|帮我)?把\s*(.+?)\s*(?:从|由)(?:队列|排队)(?:里|中|里面)?(?:去掉|删掉|拿掉|取消|删除|移除)$/u,
  /^(?:请|帮我)?(?:取消|去掉|删掉|不要)(?:排队|队列|排着)(?:里|中)?的\s*(.+)$/u,
  /^(?:please )?(?:take|remove|drop|delete) (?:the )?(.+?) (?:from|out of|off) the (?:queue|line|list of things lined up)$/iu,
  /^(?:please )?(?:drop|cancel|remove) the (?:queued|lined[- ]up) (.+)$/iu,
];
// "把更新文档从队列里去掉", "take the docs out of the queue": the words of what is not to be done, or null.
export function readUnqueue(text) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '').replace(/(?:了|吧)$/u, '');
  for (const p of DROPS) {
    const words = p.exec(said)?.[1].trim();
    if (words && !/^(?:事|事情|活|任务|全部|所有)$/u.test(words)) return words;
  }
  return null;
}

// phrases(): the phrases they have here; only one of those is read as steps, since ">>" in anything else may be part of a command.
// send(project, text): true when Claude has it. list(): the S3's lists (createMenu).
// timed(): rows of what Claude is to do at a set time (reminders.js), which stand under the line in the list "For Claude".
export function createQueue({ manager, phrases, send, list, timed = () => [], delayMs = DELAY_MS, file = null, log = () => {} }) {
  let items = []; // [{id, project, text, after?}], the next one first. `after`: the project whose answer it waits for; until then it is in no line
  let nextId = 1;
  const held = new Set(); // projects whose line waits for them
  const answered = new Set(); // projects whose turn has given its answer
  const timers = new Map();
  const listeners = new Set();
  const changed = () => {
    try {
      saveList(file, items.map(({ project, text, after }) => ({ project, text, ...(after ? { after } : {}) })));
    } catch (err) {
      log(`[queue] cannot be kept (${err.code ?? err.message}); a restart will forget it`);
    }
    for (const project of held) if (!of(project).length) held.delete(project);
    for (const fn of listeners) fn();
  };
  const of = (project) => items.filter((i) => i.project === project && !i.after);
  const waitFor = (project) => items.filter((i) => i.after === project);
  const answers = new Map(); // project -> its last answer
  const busy = (project) => manager.overview().some((p) => p.name === project && p.busy);

  function next(project) {
    clearTimeout(timers.get(project));
    timers.delete(project);
    const item = of(project)[0];
    if (!item || held.has(project) || busy(project)) return;
    items = items.filter((i) => i !== item);
    if (!send(project, item.text)) {
      items = [item, ...items];
      held.add(project);
    }
    changed();
  }
  function hold(project) {
    if (!of(project).length || held.has(project)) return;
    held.add(project);
    log(`[queue] ${project}: ${of(project).length} wait`);
    changed();
    list()?.open(
      () => ({
        title: LISTS.queue,
        text: T.heldText(project, of(project).length),
        items: [{ label: T.goOn, run: () => queue.goOn(project) }, { label: T.keep, run: () => {} }, { label: T.dropAll, run: () => queue.clear(project) }],
      }),
      { alone: true },
    );
  }

  // What was lined up when walkie last ended. The one that some waited for is not running any more, so they stand in their own lines.
  const known = new Set(manager.overview().map((p) => p.name));
  for (const { project, text } of loadList(file, (list) => list.filter((i) => typeof i?.project === 'string' && typeof i.text === 'string' && i.text.trim()), log).slice(0, 5 * MAX)) {
    if (!known.has(project)) continue;
    items.push({ id: nextId++, project, text: text.slice(0, 8000) });
    held.add(project);
  }

  manager.on('working', ({ project }) => answered.delete(project));
  manager.on('reply', ({ project, text }) => {
    answered.add(project);
    answers.set(project, text);
  });
  // The first of two is done: what waited for it takes its place in the line of its own project.
  function release(project, answer) {
    const ready = waitFor(project);
    items = items.filter((i) => !ready.includes(i));
    for (const i of ready) queue.add(i.project, [withNews(i.text, project, answer)]);
  }
  manager.on('idle', ({ project }) => {
    if (waitFor(project).length) {
      if (answered.has(project)) release(project, answers.get(project));
      else {
        list()?.open(
          () => ({
            title: LISTS.queue,
            text: T.firstFailed(project, waitFor(project).length),
            items: [{ label: T.keep, run: () => {} }, { label: T.startNow, run: () => release(project, '') }, { label: T.dropAll, run: () => ((items = items.filter((i) => i.after !== project)), changed()) }],
          }),
          { alone: true },
        );
      }
    }
    if (!of(project).length) return;
    if (!answered.delete(project)) return hold(project);
    clearTimeout(timers.get(project));
    const timer = setTimeout(() => next(project), delayMs);
    timer.unref?.();
    timers.set(project, timer);
  });

  const queue = {
    list: () => items.map((i) => ({ ...i })),
    held: (project) => held.has(project),
    busy,
    // Puts texts at the end of a project's line. With nothing to wait for, the first of them goes at once.
    add(project, texts) {
      const clean = texts.map((t) => String(t).trim()).filter(Boolean);
      if (of(project).length + clean.length > MAX) throw new Error(T.full);
      items.push(...clean.map((text) => ({ id: nextId++, project, text })));
      held.delete(project);
      changed();
      if (!timers.has(project)) next(project);
    },
    // Once `after` has given its answer. False when nothing is being done there: then it goes now.
    addAfter(after, project, text) {
      if (!busy(after)) {
        queue.add(project, [text]);
        return false;
      }
      if (items.length >= MAX) throw new Error(T.full);
      items.push({ id: nextId++, project, text: String(text).trim(), after });
      changed();
      return true;
    },
    steps(text) {
      if (!text.includes('>>') || !phrases().includes(text)) return null;
      const steps = text.split('>>').map((s) => s.trim()).filter(Boolean);
      return steps.length > 1 ? steps : null;
    },
    goOn(project) {
      held.delete(project);
      changed();
      next(project);
    },
    remove(id) {
      items = items.filter((i) => i.id !== id);
      changed();
    },
    // One that was taken out, as it was. A line that is held after a stop stays held: this starts nothing there.
    putBack({ after, ...item }) {
      if (of(item.project).length >= MAX) throw new Error(T.full);
      items.push(after && busy(after) ? { ...item, after } : item);
      changed();
      if (!held.has(item.project) && !timers.has(item.project)) next(item.project);
    },
    // Puts one at the front of its project's line.
    first(id) {
      const item = items.find((i) => i.id === id);
      if (!item || item.after) return;
      items = [item, ...items.filter((i) => i !== item)];
      changed();
    },
    // Changes what one says, before it is sent.
    edit(id, text) {
      const words = String(text ?? '').trim();
      if (!words) return queue.remove(id);
      items = items.map((i) => (i.id === id ? { ...i, text: words.slice(0, 8000) } : i));
      changed();
    },
    clear(project) {
      items = items.filter((i) => i.project !== project);
      changed();
    },
    onChange: (fn) => listeners.add(fn),
    close: () => timers.forEach((t) => clearTimeout(t)),
    row() {
      const later = timed();
      if (!items.length && !later.length) return null;
      const waiting = [...held];
      const page = (i) => ({ title: i.project, text: i.text, items: [{ label: T.back, run: () => {} }, ...(!i.after && of(i.project)[0] !== i ? [{ label: T.first, run: () => queue.first(i.id) }] : []), { label: T.drop, run: () => queue.remove(i.id) }] });
      return {
        label: LISTS.queue,
        detail: waiting.length ? T.waits : String(items.length + later.length),
        mark: waiting.length > 0,
        open: () => ({ title: LISTS.queue, items: [...waiting.map((p) => ({ label: `${T.goOn}: ${p}`, run: () => queue.goOn(p) })), ...items.map((i) => ({ label: i.text, detail: i.after ? `${i.after} → ${i.project}` : i.project, open: () => page(i) })), ...(items.length > 1 ? [{ label: T.dropAll, detail: String(items.length), open: () => ({ title: T.dropAll, items: [{ label: T.keep, run: () => {} }, { label: T.dropAll, run: () => ((items = []), changed()) }] }) }] : []), ...timed()] }),
      };
    },
  };
  Object.assign(queue.row, { key: 'queue' }); // its name opens it (ui/names.js)
  return queue;
}
