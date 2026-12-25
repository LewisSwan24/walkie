// A small list of theirs kept as JSON in walkie's data folder: read once, written whole, and never half.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setAside } from './damaged.js';

// `clean` turns what a file holds into the list, or throws. `file` null keeps it in memory only.
export function loadList(file, clean, report = () => {}) {
  if (!file) return [];
  try {
    return clean(JSON.parse(readFileSync(file, 'utf8')));
  } catch (err) {
    if (err.code !== 'ENOENT') report(`cannot use ${file} (${err.code ?? err.message})${setAside(file)}`);
    return [];
  }
}

export function saveList(file, list) {
  if (!file) return;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(list, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}
