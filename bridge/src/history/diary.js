// A diary for a folder of theirs, such as a vault of notes: once a day is over, one Markdown file with what they said and what came of it. Off
// until they name the folder. A file that is there already is never written over.
import { statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pick } from '../i18n.js';

const LOOK_MS = 10 * 60_000;
const BACK_DAYS = 7; // days walkie was closed on are caught up with, this far
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const line = (text, max = 240) => {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return Array.from(s).length > max ? `${Array.from(s).slice(0, max).join('')}…` : s;
};
// What was said is text, not Markdown of theirs: it cannot open a heading, a link or a tag in the vault.
const plain = (text) => line(text).replace(/([\\`*_[\]<>#|])/g, '\\$1');

// One day as Markdown, or null for a day on which nothing was said.
export function diaryPage(history, day) {
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime();
  const all = history.find({ since: day, limit: 5000 }).filter((e) => Date.parse(e.at) < next).reverse();
  const said = all.filter((e) => e.kind === 'said' || e.kind === 'reply');
  if (!said.length) return null;
  const time = (e) => {
    const d = new Date(e.at);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };
  const out = [`# ${dayOf(day)}`];
  for (const project of new Set(said.map((e) => e.project))) {
    out.push('', `## ${plain(project)}`, '');
    for (const e of said.filter((x) => x.project === project)) out.push(e.kind === 'said' ? `- ${time(e)} ${plain(e.text)}` : `  - Claude: ${plain(e.voice || e.text)}`);
  }
  return `${out.join('\n')}\n`;
}

export function createDiary({ history, store, log = () => {}, now = () => new Date() }) {
  const folder = () => String(store.pref?.('diaryFolder') ?? '');
  function look() {
    if (!folder()) return;
    const t = now();
    const written = String(store.pref?.('diaryDay') ?? ''); // the last day that is done with
    for (let back = BACK_DAYS; back >= 1; back--) {
      const day = new Date(t.getFullYear(), t.getMonth(), t.getDate() - back);
      const name = dayOf(day);
      if (name <= written) continue;
      const text = diaryPage(history, day);
      try {
        if (text) writeFileSync(path.join(folder(), `walkie-${name}.md`), text, { flag: 'wx' });
      } catch (err) {
        if (err.code !== 'EEXIST') return log(`[diary] ${err.code ?? err.message}: ${folder()}`); // tried again at the next look
      }
      store.setPref?.('diaryDay', name);
    }
  }
  const timer = setInterval(look, LOOK_MS);
  timer.unref?.();
  // One answer as a file of its own, beside the days. Its name, or null when no folder is set.
  function keep({ project, text, asked = '' }) {
    if (!folder()) return null;
    const t = now();
    const stem = `walkie-${dayOf(t)}-${pad(t.getHours())}${pad(t.getMinutes())}${pad(t.getSeconds())}`;
    writeFileSync(path.join(folder(), `${stem}.md`), `# ${plain(asked || project)}\n\n${dayOf(t)} ${pad(t.getHours())}:${pad(t.getMinutes())} · ${plain(project)}\n\n${String(text).trim()}\n`, { flag: 'wx' });
    return `${stem}.md`;
  }
  return {
    look,
    keep,
    get: folder,
    // '' switches it off. The days before today are over: it begins with today.
    set(text) {
      const to = String(text ?? '').trim().replace(/^"|"$/g, '');
      if (to) {
        let ok = false;
        try {
          ok = path.isAbsolute(to) && statSync(to).isDirectory();
        } catch {
          // it is not there
        }
        if (!ok) throw new Error(pick('写一个已经有的文件夹，要完整路径', 'name a folder that exists, with its full path'));
        const t = now();
        store.setPref?.('diaryDay', dayOf(new Date(t.getFullYear(), t.getMonth(), t.getDate() - 1)));
      }
      store.setPref?.('diaryFolder', to);
    },
    close: () => clearInterval(timer),
  };
}
