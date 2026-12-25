// The bridge's own lines in a file, for a walkie that was opened by the computer and has no window: what connected, what failed, and why it ended. What
// was said, asked and answered is not in it. `walkie log` prints the end of it.
import { appendFileSync, readFileSync, renameSync, statSync } from 'node:fs';
import { dataFile } from '../config/home.js';
import { UsageError } from '../dev/args.js';
import { pick } from '../i18n.js';
import { mayShare } from './health.js';
import { readFlags } from './flags.js';

const MOST = 1_000_000; // bytes; then it becomes the old one, and the one before that goes
const EVERY_MS = 700;
export const logFile = () => dataFile('bridge.log');
const oldFile = (file) => file.replace(/\.log$/, '.old.log');

export function createLogFile({ file = logFile(), now = () => new Date(), most = MOST } = {}) {
  let broken = false; // a full disk is no reason to stop, nor to try again for every line
  function write(line) {
    if (broken) return;
    try {
      const size = (() => {
        try {
          return statSync(file).size;
        } catch {
          return 0;
        }
      })();
      if (size > most) renameSync(file, oldFile(file));
      const t = now();
      const day = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
      appendFileSync(file, `${day} ${line}\n`, { mode: 0o600 });
    } catch {
      broken = true;
    }
  }
  return {
    add: (line) => mayShare(line) && write(line),
    // Why the bridge ended by itself.
    crash: (err) => write(`${now().toTimeString().slice(0, 8)} [crash] ${String(err?.stack ?? err).split('\n').slice(0, 8).join('\n    ')}`),
  };
}

export function parseLog(argv) {
  const { words, flags } = readFlags('log', argv, { valued: ['last'], plain: ['follow'] });
  if (words.length) throw new UsageError('walkie log takes --last and --follow');
  if (flags.last !== undefined && !/^[1-9]\d{0,4}$/.test(flags.last)) throw new UsageError('--last needs a number');
  return { command: 'log', last: Number(flags.last ?? 40), follow: Boolean(flags.follow) };
}

const read = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

export async function logCommand({ last, follow }, { file = logFile(), say = console.log, err = console.error, signal = null } = {}) {
  let text = read(file);
  const lines = text.split('\n').filter(Boolean);
  const all = lines.length < last ? [...read(oldFile(file)).split('\n').filter(Boolean), ...lines] : lines;
  if (!all.length && !follow) {
    err(pick(`walkie: 还没有日志。walkie 运行以后会写在 ${file}`, `walkie: there is no log yet. walkie writes it to ${file} once it has run`));
    return 1;
  }
  for (const line of all.slice(-last)) say(line);
  while (follow && !signal?.aborted) {
    await new Promise((resolve) => setTimeout(resolve, EVERY_MS));
    const now = read(file);
    const fresh = now.startsWith(text) ? now.slice(text.length) : now; // it was begun anew
    const whole = fresh.slice(0, fresh.lastIndexOf('\n') + 1);
    if (whole) say(whole.trimEnd());
    text = now.startsWith(text) ? text + whole : whole;
  }
  return 0;
}
