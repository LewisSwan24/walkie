// What a file holds before a tool writes it, for the preview of a request: its text; null when there is no such file; undefined when that cannot
// be told (too large, not text, no right to read it), so that nothing is claimed about it.
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const MAX = 512 * 1024;

export const fileNow = (folder) => (file) => {
  try {
    const at = path.isAbsolute(file) ? file : path.resolve(folder ?? '.', file);
    const s = statSync(at);
    if (!s.isFile() || s.size > MAX) return undefined;
    const text = readFileSync(at, 'utf8');
    return text.includes('\0') ? undefined : text;
  } catch (err) {
    return err.code === 'ENOENT' ? null : undefined;
  }
};
