// Reminders they asked for by voice or on the page, kept in %APPDATA%\walkie\reminders.json so that a restart does not lose one. One that
// fell due while walkie was not running is told when it starts, if it is not more than half a day old.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setAside, unsaved } from '../config/damaged.js';
import { dataFile } from '../config/home.js';
import { isEvery, nextTime } from './every.js';
import { pick } from '../i18n.js';

const MAX = 50;
const LATE = 12 * 3_600_000;
const LONGEST = 2 ** 31 - 1; // of a timer

export function defaultRemindersFile(env = process.env) {
  return dataFile('reminders.json', env);
}

export const validReminder = (r) => r !== null && typeof r === 'object' && typeof r.about === 'string' && (r.project === undefined || typeof r.project === 'string') && (r.every === undefined || isEvery(r.every)) && !Number.isNaN(Date.parse(r.at));

// onDue({at, about, late, project?, every?}) is told once for each. start() begins; nothing is due before it.
export function createReminders({ file = defaultRemindersFile(), onDue = () => {}, now = () => new Date(), report = () => {} } = {}) {
  let list = [];
  let nextId = 1;
  let timer = null;
  let on = false;
  const listeners = new Set();

  if (file) {
    try {
      list = JSON.parse(readFileSync(file, 'utf8')).filter(validReminder).slice(0, MAX).map((r) => ({ id: nextId++, at: r.at, about: r.about, ...(r.project ? { project: r.project } : {}), ...(r.every === undefined ? {} : { every: r.every }) }));
    } catch (err) {
      if (err.code !== 'ENOENT') report(`cannot read the reminders ${file} (${err.code ?? 'not valid JSON'})${setAside(file)}`);
    }
  }

  function save() {
    list.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    if (file) {
      try {
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(`${file}.tmp`, `${JSON.stringify(list.map(({ id, ...r }) => r), null, 2)}\n`);
        renameSync(`${file}.tmp`, file);
      } catch (err) {
        report(`cannot save the reminders ${file} (${err.code ?? 'error'}); a restart will not remember this`);
        unsaved(file, err);
      }
    }
    for (const fn of listeners) fn();
    arm();
  }

  function arm() {
    clearTimeout(timer);
    if (!on || !list.length) return;
    timer = setTimeout(tick, Math.min(LONGEST, Math.max(0, Date.parse(list[0].at) - now().getTime())));
    timer.unref?.();
  }

  function tick() {
    const t = now().getTime();
    const due = list.filter((r) => Date.parse(r.at) <= t);
    if (!due.length) return arm();
    list = list.flatMap((r) => (!due.includes(r) ? [r] : r.every === undefined ? [] : [{ ...r, at: nextTime(r.every, new Date(r.at), new Date(t)).toISOString() }]));
    save();
    for (const r of due) if (t - Date.parse(r.at) <= LATE) onDue({ ...r, late: t - Date.parse(r.at) > 90_000 });
  }

  return {
    start() {
      on = true;
      arm();
    },
    // `project`: Claude does it there when the time comes; without one they are told. `every`: it comes back (every.js).
    add(at, about, { project = null, every = null } = {}) {
      if (list.length >= MAX) throw new Error(pick(`提醒最多 ${MAX} 个，先删掉几个`, `at most ${MAX} reminders`));
      const r = { id: nextId++, at: at.toISOString(), about: String(about).slice(0, 1000), ...(project ? { project } : {}), ...(every === null ? {} : { every }) };
      list.push(r);
      save();
      return r;
    },
    move(id, at) {
      const r = list.find((x) => x.id === id);
      if (!r) return false;
      r.at = at.toISOString();
      save();
      return true;
    },
    remove(id) {
      const before = list.length;
      list = list.filter((r) => r.id !== id);
      if (list.length !== before) save();
      return list.length !== before;
    },
    list: () => list.map((r) => ({ ...r })),
    onChange: (fn) => listeners.add(fn),
    close() {
      on = false;
      clearTimeout(timer);
    },
  };
}
