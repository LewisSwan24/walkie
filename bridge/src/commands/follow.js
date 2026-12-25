// `walkie history --follow`: the conversation as it goes on, in a terminal beside the work. It watches the file the bridge writes, so it asks nothing
// of the bridge and may be left open while that is started and stopped.
import { readFileSync, statSync } from 'node:fs';
import { pick } from '../i18n.js';

const EVERY_MS = 700;
const pad = (n) => String(n).padStart(2, '0');
const clock = (at) => ((d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`)(new Date(at));
const WHO = { said: () => pick('你', 'you'), reply: () => 'Claude', approval: () => pick('批准', 'approval'), notice: () => 'walkie', outside: () => pick('外面来的', 'from outside') };
const HUE = { said: 36, reply: 32, approval: 33 };

function readAll(file) {
  try {
    return readFileSync(file, 'utf8').split('\n').flatMap((line) => {
      try {
        const e = JSON.parse(line);
        return e && typeof e.at === 'string' && typeof e.text === 'string' ? [e] : [];
      } catch {
        return []; // empty, or not whole yet: the next look has it
      }
    });
  } catch {
    return [];
  }
}

// What came since the last call, the first time the `last` newest. The file may be written anew in between (a star, an old entry that goes), so an
// entry is known by its time and words and not by its place.
export function createFollower({ file, last = 5, wants = () => true, read = readAll, look = (f) => ((s) => `${s.size} ${s.mtimeMs}`)(statSync(f)) }) {
  let was = null;
  let newest = '';
  let there = new Set(); // those of the newest moment that were told
  const key = (e) => `${e.project}|${e.kind}|${e.text}`;
  return function news() {
    let now;
    try {
      now = look(file);
    } catch {
      return []; // no file yet
    }
    if (now === was) return [];
    const first = was === null;
    was = now;
    const all = read(file);
    const fresh = first ? all : all.filter((e) => e.at > newest || (e.at === newest && !there.has(key(e))));
    for (const e of fresh) {
      if (e.at > newest) [newest, there] = [e.at, new Set()];
      if (e.at === newest) there.add(key(e));
    }
    const wanted = fresh.filter(wants);
    return first ? wanted.slice(-last) : wanted;
  };
}

export function showEntry(e, { colour = false, width = 100 } = {}) {
  const who = (WHO[e.kind] ?? (() => e.kind))();
  const head = `${clock(e.at)}  ${e.project}  ${who}${e.outcome ? ` (${e.outcome})` : ''}`;
  const text = e.text.trim().split('\n').map((l) => `  ${l}`).join('\n');
  // eslint-disable-next-line no-control-regex
  const plain = text.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ''); // nothing in an answer may steer the terminal
  return `${colour ? `\x1b[${HUE[e.kind] ?? 90}m${head}\x1b[0m` : head}\n${plain}\n${'·'.repeat(Math.min(width, 24))}`;
}

export async function follow({ file, last, wants, say = console.log, colour = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR, every = EVERY_MS, signal }) {
  const news = createFollower({ file, last, wants });
  while (!signal?.aborted) {
    for (const e of news()) say(showEntry(e, { colour }));
    await new Promise((resolve) => setTimeout(resolve, every));
  }
}
