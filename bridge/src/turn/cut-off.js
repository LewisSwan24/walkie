// Work that was cut off because walkie ended in the middle of it: the PC restarted for an update, or it was closed. Which projects were at work is
// written down when a turn begins and struck out when it ends, so what is still there at the next start was never finished. They are told once and
// asked whether Claude should go on. A turn that failed while walkie ran on is listed too, until something else is done there. Nothing starts by itself, and what needs approval is asked as ever.
import { continueText } from '../claude/manager.js';
import { dataFile } from '../config/home.js';
import { loadList, saveList } from '../config/list-file.js';
import { strings } from '../i18n.js';
import { CHIME } from '../link/messages.js';

const OLD_MS = 7 * 86_400_000;
const LOOK_MS = 5000;
const T = strings({
  row: ['做到一半停下的', 'Cut off halfway'],
  title: [(project) => `${project} 做到一半`, (project) => `${project} was cut off`],
  text: [(at, said) => `walkie 上次关掉的时候，Claude 还没做完。${at} 开始的${said ? `：${said}` : '。'}`, (at, said) => `Claude was not done when walkie last ended. Begun at ${at}${said ? `: ${said}` : '.'}`],
  failed: [(at, said) => `Claude 没做完就停了。${at} 开始的${said ? `：${said}` : '。'}`, (at, said) => `Claude stopped before it was done. Begun at ${at}${said ? `: ${said}` : '.'}`],
  go: ['接着做', 'Go on with it'],
  drop: ['不用了', 'Never mind'],
  notSent: ['现在接不了，过一会儿再试。', 'It cannot take that now. Try again in a moment.'],
});

export const defaultAtWorkFile = (env = process.env) => dataFile('at-work.json', env);
const clean = (all) => {
  if (!Array.isArray(all)) throw new Error('not a list');
  return all.filter((w) => w && typeof w.project === 'string' && Date.now() - w.at < OLD_MS).map(({ project, at, failed }) => ({ project, at, ...(failed === true ? { failed } : {}) }));
};

// said(project): what they said there last, or ''. send(project, text): true when Claude has it. clock(at): a time as the lists show it.
export function createCutOff({ file = null, manager, device, list, said = () => '', send, announce, clock, free = () => true, now = () => Date.now(), log = () => {} }) {
  let cut = loadList(file, clean, log); // from the last time, and `failed` since
  let working = []; // [{project, at}] now
  let told = !cut.length;
  let closed = false;
  const listeners = new Set();

  function save() {
    if (closed) return; // what is at work while walkie ends is cut off
    try {
      saveList(file, [...cut, ...working.filter((w) => !cut.some((c) => c.project === w.project))]);
    } catch (err) {
      log(`[cut off] cannot write down what is at work (${err.code ?? err.message})`);
    }
  }
  function drop(project) {
    const before = cut.length;
    cut = cut.filter((w) => w.project !== project);
    if (cut.length === before) return;
    save();
    for (const fn of listeners) fn();
  }
  manager.on('working', ({ project, startedAt }) => {
    if (working.some((w) => w.project === project)) return;
    working.push({ project, at: startedAt ?? now() });
    drop(project); // they have gone on with it, or with something else
    save();
  });
  manager.on('idle', ({ project }) => {
    working = working.filter((w) => w.project !== project);
    save();
  });

  // Both come before the turn's `idle`. The screen has said what went wrong, so no list is opened.
  const stopped = ({ project }) => {
    const w = working.find((x) => x.project === project);
    if (!w) return;
    cut = [...cut.filter((x) => x.project !== project), { ...w, failed: true }];
    save();
    for (const fn of listeners) fn();
  };
  manager.on('failure', stopped);
  manager.on('notice', (n) => n.kind === 'exited' && stopped(n));

  // Of the projects there are now: one that is a copy of another comes a moment after the start.
  const here = () => cut.filter((w) => manager.overview().some((p) => p.name === w.project));

  function go(project) {
    if (!cut.some((w) => w.project === project)) return;
    if (!send(project, continueText())) announce(T.notSent);
  }
  const page = (w) => ({ title: T.title(w.project), text: (w.failed ? T.failed : T.text)(clock(w.at), said(w.project)), items: [{ label: T.go, run: () => go(w.project) }, { label: T.drop, run: () => drop(w.project) }] });
  const all = (list = here()) => (list.length === 1 ? page(list[0]) : { title: T.row, all: true, items: list.map((w) => ({ label: w.project, detail: clock(w.at), open: () => page(w) })) });

  function look() {
    if (told || !here().length || !device.state().connected || !free()) return;
    told = true;
    clearInterval(timer);
    device.chime(CHIME.OTHER);
    list().open(() => all(), { alone: true });
  }
  const timer = setInterval(look, LOOK_MS);
  timer.unref?.();
  if (told) clearInterval(timer);

  return {
    list: () => here().map((w) => ({ ...w, said: said(w.project) })),
    go,
    drop,
    onChange: (fn) => listeners.add(fn),
    row: Object.assign(
      () => {
        const list = here();
        return list.length ? { label: T.row, detail: list.length === 1 ? list[0].project : String(list.length), mark: true, open: () => all() } : null;
      },
      { first: true },
    ),
    close() {
      closed = true;
      clearInterval(timer);
    },
  };
}
