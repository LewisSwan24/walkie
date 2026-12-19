// A projects file for tests that start a bin: bridge/projects.json is not committed, so a fresh clone has none.
// It lists one project, walkie, at this repository, a folder that exists; the bin is pointed at it by WALKIE_PROJECTS.
// It sits in a folder of its own, not in the run's %APPDATA%, whose contents some tests check, and goes when the process exits.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
let file = null;

// The file's path, written on first use.
export function projectsFile() {
  if (file) return file;
  const dir = mkdtempSync(path.join(tmpdir(), 'walkie-projects-'));
  process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
  file = path.join(dir, 'projects.json');
  writeFileSync(file, JSON.stringify([{ name: 'walkie', aliases: [], path: REPO.replace(/\\/g, '/') }]));
  return file;
}
