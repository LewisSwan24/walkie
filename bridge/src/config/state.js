// What the bridge remembers between runs (spec 6.3): %APPDATA%\walkie\state.json holds the active project and the last
// session id of each project, so a restart carries on where it stopped, and each project's last pickup from the PC. A file that is missing, damaged or edited into
// nonsense gives an empty state and a report, never an error: what it costs is a fresh session, not a bridge that will not
// start. A failed save is reported the same way and the bridge goes on with what it has in memory.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setAside, unsaved } from './damaged.js';
import { dataFile } from './home.js';

export function defaultStateFile(env = process.env) {
  return dataFile('state.json', env);
}

// What `claude --resume` is given. Claude's ids are UUIDs; anything shaped otherwise, or able to read as an option, is not one.
const MAX_OWN = 40;
export const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{6,99}$/;

// A pickup from the PC (the PC handoff spec, 4.1): the Code tab session it forked, the fork, and when.
function validHandoff(h) {
  return h !== null && typeof h === 'object' && typeof h.from === 'string' && SESSION_ID.test(h.from) && typeof h.session === 'string' && SESSION_ID.test(h.session) && typeof h.since === 'string' && !Number.isNaN(Date.parse(h.since));
}

// `file` null keeps the state in memory only (no APPDATA). `report(text)` is told about a file it could not use or save.
export function createStateStore({ file = defaultStateFile(), report = () => {}, read = readFileSync, write = writeFileSync, rename = renameSync, mkdir = mkdirSync } = {}) {
  let project = null;
  const sessions = new Map();
  const handoffs = new Map();
  const own = new Map(); // project -> the ids walkie has talked in, the newest last
  const prefs = new Map(); // small choices made while the bridge runs, such as the language

  if (file) {
    let text = null;
    try {
      text = read(file, 'utf8');
    } catch (err) {
      if (err.code !== 'ENOENT') report(`cannot read the state file ${file} (${err.code ?? 'error'}); starting without it`);
    }
    if (text !== null) {
      try {
        const data = JSON.parse(text);
        if (typeof data?.project === 'string' && data.project) project = data.project;
        if (data?.sessions !== null && typeof data?.sessions === 'object' && !Array.isArray(data.sessions)) {
          for (const [name, id] of Object.entries(data.sessions)) if (typeof id === 'string' && SESSION_ID.test(id)) sessions.set(name, id);
        }
        if (data?.handoffs !== null && typeof data?.handoffs === 'object' && !Array.isArray(data.handoffs)) {
          for (const [name, h] of Object.entries(data.handoffs)) if (validHandoff(h)) handoffs.set(name, { from: h.from, session: h.session, since: h.since });
        }
        if (data?.own !== null && typeof data?.own === 'object' && !Array.isArray(data.own)) {
          for (const [name, ids] of Object.entries(data.own)) if (Array.isArray(ids)) own.set(name, ids.filter((id) => typeof id === 'string' && SESSION_ID.test(id)).slice(-MAX_OWN));
        }
        if (data?.prefs !== null && typeof data?.prefs === 'object' && !Array.isArray(data.prefs)) {
          for (const [name, v] of Object.entries(data.prefs)) if (['string', 'number', 'boolean'].includes(typeof v)) prefs.set(name, v);
        }
      } catch {
        report(`the state file ${file} is not valid JSON; starting without it${setAside(file)}`);
      }
    }
  }

  function save() {
    if (!file) return;
    const temp = `${file}.tmp`;
    try {
      mkdir(path.dirname(file), { recursive: true });
      const data = { project, sessions: Object.fromEntries(sessions), ...(handoffs.size ? { handoffs: Object.fromEntries(handoffs) } : {}), ...(own.size ? { own: Object.fromEntries(own) } : {}), ...(prefs.size ? { prefs: Object.fromEntries(prefs) } : {}) };
      write(temp, `${JSON.stringify(data, null, 2)}\n`);
      rename(temp, file);
    } catch (err) {
      report(`cannot save the state file ${file} (${err.code ?? 'error'}); a restart will not remember this`);
      unsaved(file, err);
    }
  }

  return {
    project: () => project,
    setProject(name) {
      if (name === project) return;
      project = name;
      save();
    },
    sessionId: (name) => sessions.get(name) ?? null,
    setSession(name, id) {
      if (!SESSION_ID.test(id) || sessions.get(name) === id) return;
      sessions.set(name, id);
      own.set(name, [...(own.get(name) ?? []).filter((other) => other !== id), id].slice(-MAX_OWN));
      save();
    },
    // The conversations walkie itself has had in this project: these are carried on, any other is copied first.
    ownSessions: (name) => [...(own.get(name) ?? []), ...(sessions.has(name) ? [sessions.get(name)] : [])],
    forgetSession(name) {
      if (sessions.delete(name)) save();
    },
    pref: (name) => prefs.get(name) ?? null,
    setPref(name, value) {
      if (prefs.get(name) === value) return;
      prefs.set(name, value);
      save();
    },
    handoff: (name) => handoffs.get(name) ?? null,
    setHandoff(name, h) {
      if (!validHandoff(h)) return;
      handoffs.set(name, { from: h.from, session: h.session, since: h.since });
      save();
    },
    clearHandoff(name) {
      if (handoffs.delete(name)) save();
    },
  };
}
