// What they said to the S3 while it could not reach this PC. It keeps up to eight notes, two minutes in all, and says so in its DEVICE
// frame; when nothing else is going on they are fetched one at a time, heard, and shown. A note never goes to Claude by itself: it may be an
// hour old, so they are asked first.
// What they say while nobody can transcribe it, the internet being away, is kept here too, in memory only, and heard as soon as that works again.
import { EventEmitter } from 'node:events';
import { TakeCollector } from '../audio/takes.js';
import { dataFile } from '../config/home.js';
import { loadList, saveList } from '../config/list-file.js';
import { pick, strings } from '../i18n.js';
import { FLAG } from '../link/frame.js';
import { CHIME, CMD } from '../link/messages.js';
import { unsaved } from '../config/damaged.js';

const T = strings({
  title: ['没连上时说的', 'Said while away'],
  send: [(project) => `发给 ${project}`, (project) => `Send to ${project}`],
  later: ['先留着', 'Keep it for later'],
  gone: ['不要了', 'Throw it away'],
  row: ['没连上时的留言', 'Notes from while away'],
  heldRow: ['还没能听的话', 'Not heard yet'],
  heldTitle: ['刚才没能听的', 'Heard just now'],
  lost: ['有一段留言听不清，没留下来。', 'One note could not be made out and is gone.'],
});
const FETCH_MS = 90_000; // a note of two minutes takes about 40 s
const AGAIN_MS = 5 * 60_000; // after a try that failed
const MAX_WAITING = 20;
const HELD_MS = 30_000; // between two tries to hear what was kept
const MAX_HELD = 5; // takes, each two minutes at most: 4 MB

export const defaultNotesFile = (env = process.env) => dataFile('notes.json', env);

const clean = (all) => {
  if (!Array.isArray(all)) throw new Error('not a list');
  return all.filter((n) => n && typeof n.text === 'string' && n.text.trim() && !Number.isNaN(Date.parse(n.at))).slice(-MAX_WAITING).map((n) => ({ text: n.text, at: n.at }));
};

// file: where the words wait that they have not decided about, for the S3 has dropped its own by then; null keeps them in memory.
export function createNotes({ file = null, link, device, speech, turn, list, project, memos = null, free = () => true, now = () => Date.now(), log = () => {} }) {
  const events = new EventEmitter();
  const collector = new TakeCollector();
  let nextId = 1;
  let waiting = loadList(file, clean, log).map((n) => ({ id: nextId++, ...n })); // [{id, text, at}], the oldest first
  let fetching = null; // the timer that gives a fetch up
  let notBefore = 0;
  let held = []; // [{pcm, at}], the oldest first
  let hearing = false;
  let heldAfter = 0;

  const changed = () => events.emit('change');
  function save() {
    try {
      saveList(file, waiting.map(({ text, at }) => ({ text, at })));
    } catch (err) {
      log(`[notes] cannot save them (${err.code ?? err.message})`);
      unsaved(file ?? 'notes.json', err);
    }
    changed();
  }

  function end(wait = 0) {
    clearTimeout(fetching);
    fetching = null;
    collector.reset();
    notBefore = now() + wait;
  }

  function look() {
    const s = device.state();
    if (fetching || !s.connected || !(s.notes > 0) || now() < notBefore || waiting.length >= MAX_WAITING || !free()) return;
    log(`[notes] fetching one of ${s.notes}`);
    fetching = setTimeout(() => end(AGAIN_MS), FETCH_MS);
    fetching.unref?.();
    link.cmd(CMD.NOTE_SEND);
  }

  function put(note) {
    waiting.push(note);
    save();
    device.chime(CHIME.OTHER);
    list().open(() => page(note), { alone: true });
  }

  // One take that could not be heard when it was said. It is put to them like a note, for by now they may have said it again.
  async function hearHeld({ asked = false } = {}) {
    const [first] = held;
    if (!first || hearing || waiting.length >= MAX_WAITING || (!asked && (now() < heldAfter || !device.state().connected || !free()))) return;
    hearing = true;
    let heard = null;
    try {
      heard = await speech.hear(first.pcm, { currentProject: project(), classify: false });
    } catch (err) {
      log(`[notes] ${err?.message ?? err}`);
    }
    hearing = false;
    if (!heard || heard.reason === 'unavailable') {
      heldAfter = now() + HELD_MS;
      return;
    }
    held = held.filter((h) => h !== first);
    changed();
    if (heard.status !== 'ok') return turn().outside({ name: T.heldTitle, voice: T.lost, screen: T.lost });
    put({ id: nextId++, text: heard.transcript, at: first.at, title: T.heldTitle });
  }

  async function take(pcm, at) {
    clearTimeout(fetching);
    let heard;
    try {
      heard = await speech.hear(pcm, { currentProject: project(), classify: false });
    } catch (err) {
      log(`[notes] ${err?.message ?? err}`);
      return end(AGAIN_MS);
    }
    if (heard.status !== 'ok' && heard.reason === 'unavailable') return end(AGAIN_MS); // it stays on the S3 until it can be heard
    link.cmd(CMD.NOTE_DROP);
    end(1500); // the S3 says how many are left first
    if (heard.status !== 'ok') return turn().outside({ name: T.title, voice: T.lost, screen: T.lost });
    put({ id: nextId++, text: heard.transcript, at });
  }

  link.on('audio-up', (f) => {
    if (!(f.flags & FLAG.NOTE)) return;
    const pcm = collector.push(f);
    if (!pcm) return;
    if (!fetching) return collector.reset();
    if (collector.lastReason) return end(10_000); // cut short: they spoke, or a reply came
    void take(pcm, new Date(now() - (device.state().noteAgeSec ?? 0) * 1000).toISOString());
  });
  link.on('down', () => end());
  device.on('state', look);
  const timer = setInterval(() => {
    look();
    void hearHeld();
  }, 5000);
  timer.unref?.();

  const drop = (id) => {
    waiting = waiting.filter((n) => n.id !== id);
    save();
  };
  async function send(id, via = 'list') {
    const note = waiting.find((n) => n.id === id);
    if (!note) return;
    drop(id);
    await turn().run({ intent: 'to_claude', project: null, text: note.text }, via);
  }

  // Kept for later it is a memo, which a restart does not lose.
  function keep(note) {
    if (!memos) return;
    memos.add(note.text, project());
    drop(note.id);
  }

  function page(note) {
    return { title: `${note.title ?? T.title} ${clock(note.at)}`, text: note.text, items: [{ label: T.send(project()), run: () => send(note.id) }, { label: T.later, run: () => keep(note) }, { label: T.gone, run: () => drop(note.id) }] };
  }
  const clock = (at) => new Date(at).toLocaleTimeString(pick('zh-CN', 'en-GB'), { hour: '2-digit', minute: '2-digit' });

  return {
    // A take that nobody could transcribe: true when it is kept. The oldest goes when there are too many.
    hold(pcm) {
      held = [...held, { pcm, at: new Date(now()).toISOString() }].slice(-MAX_HELD);
      heldAfter = now() + HELD_MS;
      changed();
      return true;
    },
    held: () => held.length,
    heldRow: Object.assign(() => (held.length ? { label: T.heldRow, detail: String(held.length), mark: true, run: () => hearHeld({ asked: true }) } : null), { first: true }),
    list: () => waiting.map((n) => ({ ...n })),
    send,
    drop,
    on: (name, fn) => events.on(name, fn),
    row: Object.assign(
      () =>
        waiting.length
          ? { label: T.row, detail: String(waiting.length), mark: true, open: () => ({ title: T.title, items: waiting.map((n) => ({ label: n.text, detail: clock(n.at), open: () => page(n) })) }) }
          : null,
      { first: true },
    ),
    close() {
      clearInterval(timer);
      held = [];
      clearTimeout(fetching);
    },
  };
}
