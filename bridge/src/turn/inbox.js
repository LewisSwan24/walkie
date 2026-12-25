// Answers that came while another project was on the screen. Each project keeps its newest one until they turn to it, over a restart too.
import { dataFile } from '../config/home.js';
import { loadList, saveList } from '../config/list-file.js';
import { pick, strings } from '../i18n.js';
import { unsaved } from '../config/damaged.js';

const TEXT = strings({
  answered: [(names) => `${names} 有新回答`, (names) => `${names}: new answer`],
  busy: [(names) => `${names} 在忙`, (names) => `${names} busy`],
});

const OLD_MS = 7 * 86_400_000; // what nobody turned to for a week is not news any more: the history has it
const LONGEST = 20_000;
export const defaultInboxFile = (env = process.env) => dataFile('unread.json', env);

const clean = (list) => {
  if (!Array.isArray(list)) throw new Error('not a list');
  return list.filter((u) => u && typeof u.project === 'string' && typeof u.voice === 'string' && typeof u.screen === 'string' && Date.now() - u.at < OLD_MS && u.count > 0);
};

// file: where they are kept; null keeps them in memory only.
export function createInbox({ file = null, report = () => {} } = {}) {
  const unread = new Map(loadList(file, clean, report).map(({ project, ...u }) => [project, u])); // project -> {voice, screen, at, count}
  function save() {
    try {
      saveList(file, [...unread].map(([project, u]) => ({ project, ...u, voice: String(u.voice ?? '').slice(0, LONGEST), screen: String(u.screen ?? '').slice(0, LONGEST) })));
    } catch (err) {
      report(`cannot save what is unread (${err.code ?? err.message})`);
      unsaved(file ?? 'unread.json', err);
    }
  }
  return {
    put(project, { voice, screen, at = Date.now() }) {
      const count = (unread.get(project)?.count ?? 0) + 1;
      unread.delete(project); // so that the newest is last
      unread.set(project, { voice, screen, at, count });
      save();
    },
    // The newest unread answer of `project`, which is read from now on; null when there is none.
    take(project) {
      const one = unread.get(project) ?? null;
      if (unread.delete(project)) save();
      return one;
    },
    // Of one project, or all of them: the history they are part of was cleared.
    clear(project = null) {
      if (project) unread.delete(project);
      else unread.clear();
      save();
    },
    has: (project) => unread.has(project),
    projects: () => [...unread.keys()],
    // The line under the clock: what is new, then what is still at work. `busy`: the names of the background projects at work.
    note(busy = []) {
      const comma = pick('、', ', ');
      const names = [...unread.keys()];
      return [names.length ? TEXT.answered(names.join(comma)) : '', busy.length ? TEXT.busy(busy.join(comma)) : ''].filter(Boolean).join(' · ');
    },
  };
}
