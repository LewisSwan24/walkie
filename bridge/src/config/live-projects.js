// The projects while the bridge runs: a change to projects.json, from the page, `walkie projects` or an editor, counts within a few
// seconds and without a restart. The list everything else holds is changed in place. The active project stays, even when the file no longer
// has it, until they switch to another.
import { statSync } from 'node:fs';
import { namesInText } from '../i18n.js';
import { defaultProjectsFile, loadProjects } from './projects.js';

const LOOK_MS = 4000;

// broken(why): the file was saved with a mistake in it. extra(): projects that are in no file, such as the copies walkie makes (git/copies.js).
export function createLiveProjects({ projects, active, extra = () => [], file = defaultProjectsFile(), log = () => {}, broken = () => {}, everyMs = LOOK_MS }) {
  const listeners = new Set();
  const stampOf = () => {
    try {
      const s = statSync(file);
      return `${s.mtimeMs}:${s.size}`;
    } catch {
      return null;
    }
  };
  let seen = stampOf();

  function look() {
    const stamp = stampOf();
    if (stamp === seen || stamp === null) return;
    seen = stamp;
    let next;
    try {
      next = loadProjects({ file });
    } catch (err) {
      log(`[projects] ${err.message}; the projects stay as they were`);
      broken(err.message);
      return;
    }
    for (const p of extra()) if (!next.some((x) => x.name === p.name)) next.push(p);
    const on = projects.find((p) => p.name === active());
    if (on && !next.some((p) => p.name === on.name)) next.push(on);
    if (JSON.stringify(next) === JSON.stringify(projects)) return;
    projects.splice(0, projects.length, ...next);
    namesInText(projects.map((p) => p.name));
    log(`[projects] now ${projects.map((p) => p.name).join(', ')}`);
    for (const fn of listeners) fn();
  }

  const timer = setInterval(look, everyMs);
  timer.unref?.();
  return {
    file,
    look,
    // Something else has changed the list.
    changed: () => listeners.forEach((fn) => fn()),
    list: () => projects.map((p) => ({ ...p })),
    onChange: (fn) => listeners.add(fn),
    close: () => clearInterval(timer),
  };
}
