// `walkie history`: what was said and answered, searched and saved from the terminal. It reads the same file the bridge writes.
import { writeFileSync } from 'node:fs';
import { loadConfig } from '../config/config.js';
import { UsageError } from '../dev/args.js';
import { createHistory, defaultHistoryFile, KINDS } from '../history/history.js';
import { pick } from '../i18n.js';
import { readFlags } from './flags.js';
import { follow } from './follow.js';

const LINE = 110;

export function parseHistory(argv) {
  const { words, flags } = readFlags('history', argv, { valued: ['project', 'kind', 'days', 'last', 'save'], plain: ['starred', 'follow'] });
  if (flags.follow && (words.length || flags.save || flags.days || flags.starred)) throw new UsageError('--follow goes with --project, --kind and --last only');
  if (flags.kind !== undefined && !KINDS.includes(flags.kind)) throw new UsageError(`--kind is one of ${KINDS.join(', ')}`);
  for (const n of ['days', 'last']) if (flags[n] !== undefined && !/^[1-9]\d{0,4}$/.test(flags[n])) throw new UsageError(`--${n} needs a number`);
  return { command: 'history', follow: flags.follow === true, query: words.join(' '), project: flags.project ?? null, kind: flags.kind ?? null, days: flags.days ? Number(flags.days) : null, last: flags.last ? Number(flags.last) : 20, save: flags.save ?? null, starred: Boolean(flags.starred) };
}

const pad = (n) => String(n).padStart(2, '0');
const stamp = (at) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export const asMarkdown = (entries) => entries.map((e) => `## ${stamp(e.at)} · ${e.project} · ${e.kind}${e.outcome ? ` · ${e.outcome}` : ''}\n\n${e.text}\n`).join('\n');

// For a spreadsheet. A cell that would count as a formula there gets a ' before it: the texts are other people's too.
const cell = (v) => {
  const text = String(v ?? '');
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};
export const asCsv = (entries) => `\ufeff${[['time', 'project', 'kind', 'tool', 'outcome', 'risk', 'seconds', 'text'], ...entries.map((e) => [stamp(e.at), e.project, e.kind, e.tool, e.outcome, e.risk, e.ms ? Math.round(e.ms / 1000) : '', e.text])].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

// Ends with Ctrl+C.
async function followCommand({ project, kind, last }, { say, err }) {
  if (!loadConfig().history.keepDays) {
    err(pick('walkie: 历史没有存到硬盘（keepDays 是 0），看不了。', 'walkie: the history is not kept on disk (keepDays is 0), so there is nothing to follow.'));
    return 1;
  }
  await follow({ file: defaultHistoryFile(), last: Math.min(last, 5), wants: (e) => (!project || e.project === project) && (!kind || e.kind === kind), say });
  return 0;
}

export function historyCommand({ follow: goOn = false, query, project, kind, days, last, save, starred }, { say = console.log, err = console.error, history = null } = {}) {
  if (goOn) return followCommand({ project, kind, last }, { say, err });
  try {
    const all = history ?? createHistory({ keepDays: loadConfig().history.keepDays, report: err });
    const since = days ? new Date(Date.now() - days * 86_400_000) : null;
    const entries = all.find({ query, project, kind, since, starred, limit: save ? Infinity : last }).reverse();
    if (!entries.length) {
      say(pick('没有找到。', 'Nothing found.'));
      return 0;
    }
    if (save) {
      writeFileSync(save, /\.csv$/i.test(save) ? asCsv(entries) : asMarkdown(entries), { flag: 'wx' }); // never over a file that is there
      say(pick(`存了 ${entries.length} 条到 ${save}`, `Saved ${entries.length} to ${save}`));
      return 0;
    }
    for (const e of entries) {
      const text = e.text.replace(/\s+/g, ' ');
      say(`${stamp(e.at)}  ${e.project}  ${e.kind}${e.outcome ? ` ${e.outcome}` : ''}${e.star ? ' *' : ''}\n    ${text.length > LINE ? `${text.slice(0, LINE)}…` : text}`);
    }
    return 0;
  } catch (e) {
    err(`walkie: ${e.code === 'EEXIST' ? pick(`${save} 已经有了，换个名字`, `${save} is there already: choose another name`) : e.message}`);
    return 1;
  }
}
