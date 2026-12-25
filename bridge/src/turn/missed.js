// The requests nobody answered in time. Claude was told no, and went on without it or stopped there. When they are back they can have it ask
// again: Claude gets a message that somebody is there now, and the new request waits for its own yes like any other. Nothing is allowed here.
import { dataFile } from '../config/home.js';
import { loadList, saveList } from '../config/list-file.js';
import { pick, plural, strings } from '../i18n.js';

const KEEP = 6;
const T = strings({
  row: ['错过的请求', 'Missed requests'],
  again: ['让它再问一次', 'Have it ask again'],
  drop: ['算了', 'Never mind'],
  dropAll: ['都算了', 'Never mind all'],
  none: ['没有错过的请求。', 'No request was missed.'],
  sent: [(name) => `已经告诉 ${name} 里的 Claude 你回来了，它会再问一次。`, (name) => `Claude in ${name} knows you are back and will ask again.`],
  notSent: ['现在接不了，过一会儿再试。', 'It cannot take that now. Try again in a moment.'],
});

// What Claude reads. In Chinese whatever the walkie is set to, like the denials (perm/approvals.js).
const askAgain = ({ tool, preview }) => `刚才你请求用 ${tool} 时我不在，所以没有人批准：\n${preview}\n我现在回来了。如果还需要做这一步，请重新发起请求，我会在手腕上回答；如果已经不需要，就继续往下做。`;

export const defaultMissedFile = (env = process.env) => dataFile('missed.json', env);

const OLD_MS = 7 * 86_400_000;
const clean = (all) => {
  if (!Array.isArray(all)) throw new Error('not a list');
  return all.filter((m) => m && [m.project, m.tool, m.preview].every((x) => typeof x === 'string') && Date.now() - m.at < OLD_MS).slice(0, KEEP).map(({ at, project, tool, preview }) => ({ at, project, tool, preview }));
};

// file: where they are kept over a restart; null keeps them in memory. send(project, text): true when Claude has it. clock(at): a time as the lists show it.
export function createMissed({ file = null, approvals, manager, send, announce, clock, onChange: changed = () => {}, now = () => Date.now(), log = () => {} }) {
  let nextId = 1;
  let list = loadList(file, clean, log).filter((m) => manager.overview().some((p) => p.name === m.project)).map((m) => ({ id: nextId++, ...m })); // the newest first
  function onChange() {
    try {
      saveList(file, list.map(({ id, ...m }) => m));
    } catch (err) {
      log(`[missed] cannot save them (${err.code ?? err.message})`);
    }
    changed();
  }
  const open = new Map();
  approvals.on('show', (r) => open.set(r.id, { project: r.project ?? manager.project(), tool: r.tool, preview: r.preview }));
  approvals.on('clear', ({ id, outcome }) => {
    const r = open.get(id);
    open.delete(id);
    if (!r) return;
    // The same call that got its answer after all is no longer missed.
    const same = (m) => m.project === r.project && m.tool === r.tool && m.preview === r.preview;
    // One from a session at the PC (desktop/desktop.js) went back to that session when its time was over, and is asked there.
    if (outcome === 'timeout' && !manager.overview().some((p) => p.name === r.project)) return;
    if (outcome === 'timeout') list = [{ id: nextId++, at: now(), ...r }, ...list.filter((m) => !same(m))].slice(0, KEEP);
    else if (outcome === 'allowed' || outcome === 'denied') list = list.filter((m) => !same(m));
    else return;
    onChange();
  });

  const drop = (id) => {
    list = id === undefined ? [] : list.filter((m) => m.id !== id);
    onChange();
  };
  function again(m) {
    if (!send(m.project, askAgain(m))) return announce(T.notSent);
    drop(m.id);
    announce(T.sent(m.project));
  }
  const page = (m) => ({ title: m.tool, text: m.preview, items: [{ label: T.again, run: () => again(m) }, { label: T.drop, run: () => drop(m.id) }] });

  return {
    list: () => list.map((m) => ({ ...m })),
    drop,
    // For the page: by its number.
    againById(id) {
      const m = list.find((x) => x.id === id);
      if (!m) throw new Error(T.none);
      again(m);
    },
    // "刚才那个再问一次": the newest of the project they are in, or of any.
    again() {
      const m = list.find((x) => x.project === manager.project()) ?? list[0];
      if (m) again(m);
      else announce(T.none);
    },
    note: () => (list.length ? pick(`错过 ${list.length} 个请求`, `${plural(list.length, 'request')} missed`) : ''),
    row: Object.assign(
      () =>
        list.length
          ? { label: T.row, detail: String(list.length), mark: true, open: () => ({ title: T.row, items: [...list.map((m) => ({ label: `${m.tool}: ${m.preview.split('\n')[0]}`, detail: `${m.project} ${clock(m.at)}`, open: () => page(m) })), { label: T.dropAll, run: () => drop() }] }) }
          : null,
      { first: true },
    ),
  };
}
