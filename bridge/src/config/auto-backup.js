// A backup a day by itself, the same as `walkie backup` makes, in walkie's data folder. The last seven that differ are kept; `walkie restore`
// lists them. A day on which nothing was changed makes none.
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { dataFile } from './home.js';

const KEEP = 7;
const LOOK_MS = 60 * 60_000;
const NAME = /^walkie-(\d{4}-\d{2}-\d{2})\.json$/;
const pad = (n) => String(n).padStart(2, '0');

export const backupsFolder = (env = process.env) => dataFile('backups', env);

// [{day, file}], the newest first.
export function listBackups(folder = backupsFolder()) {
  try {
    return readdirSync(folder).filter((n) => NAME.test(n)).sort().reverse().map((n) => ({ day: NAME.exec(n)[1], file: path.join(folder, n) }));
  } catch {
    return [];
  }
}

// collect(): what goes into a backup (commands/backup.js), or null when there is nothing. It throws when a file cannot be read.
export function createAutoBackup({ collect, folder = backupsFolder(), now = () => new Date(), log = () => {} }) {
  let told = '';
  function look() {
    try {
      const t = now();
      const day = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
      const have = listBackups(folder);
      if (have[0]?.day === day) return;
      const all = collect();
      if (!all) return;
      if (have[0]) {
        const { at, ...last } = JSON.parse(readFileSync(have[0].file, 'utf8'));
        if (at && JSON.stringify(last) === JSON.stringify({ walkie: 1, ...all })) return;
      }
      mkdirSync(folder, { recursive: true });
      writeFileSync(path.join(folder, `walkie-${day}.json`), `${JSON.stringify({ walkie: 1, at: t.toISOString(), ...all }, null, 2)}\n`);
      for (const old of listBackups(folder).slice(KEEP)) rmSync(old.file, { force: true });
      told = '';
    } catch (err) {
      const words = err.code ?? err.message;
      if (words !== told) log(`[backup] not made today: ${words}`);
      told = words;
    }
  }
  const timer = setInterval(look, LOOK_MS);
  timer.unref?.();
  return { look, close: () => clearInterval(timer) };
}
