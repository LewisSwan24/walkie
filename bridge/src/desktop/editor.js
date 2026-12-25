// Files of a project in the editor on this PC, by the address that VS Code and its relatives answer to: vscode://file/C:/code/shop/src/a.js:12.
// "打开改过的文件" on the watch opens what is changed and not committed, the latest first.
import { spawn } from 'node:child_process';
import { statSync } from 'node:fs';
import path from 'node:path';
import { pick, plural, strings } from '../i18n.js';

export const EDITORS = ['vscode', 'vscode-insiders', 'vscodium', 'cursor', 'windsurf'];
const MOST = 5; // files at once
const T = strings({
  none: ['没有改过的文件。', 'There are no changed files.'],
  noGit: ['这个项目没有用 Git，不知道改了哪些文件。', 'This project does not use Git, so what changed is not known.'],
});

// Every part of the path is encoded, so that a file's name cannot add anything to the address.
export function editorUrl(at, line = 0, editor = 'vscode') {
  const parts = at.replaceAll('\\', '/').split('/').filter(Boolean);
  const drive = /^[a-z]:$/i.test(parts[0]) ? [parts.shift()] : [];
  const encoded = parts.map((p) => encodeURIComponent(p).replace(/['()*!]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`));
  return `${editor}://file/${[...drive, ...encoded].join('/')}${line > 0 ? `:${line}` : ''}`;
}

// No shell on the way: on Windows the program behind every link is asked itself.
export function openFile(url, { start = spawn, platform = process.platform } = {}) {
  const [program, args] = platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const child = start(program, args, { stdio: 'ignore', windowsHide: true });
  child.on('error', () => {});
  child.unref();
}

// changes(project): from git/changes.js. Resolves with the words to say.
export function createEditor({ folderOf, changes, editor = 'vscode', open = openFile, stat = statSync }) {
  return {
    url: (at, line) => editorUrl(at, line, editor),
    openOne(project, file, line = 0) {
      open(editorUrl(path.join(folderOf(project), file), line, editor));
      return pick(`在电脑上打开了 ${file.split('/').at(-1)}。`, `Opened ${file.split('/').at(-1)} on the PC.`);
    },
    async openChanged(project) {
      const folder = folderOf(project);
      const c = await changes(project);
      if (!c.ok) return T.noGit;
      const files = c.files
        .flatMap((f) => {
          try {
            const s = stat(path.join(folder, f.path));
            return s.isFile() ? [{ at: path.join(folder, f.path), when: s.mtimeMs }] : [];
          } catch {
            return []; // it was deleted
          }
        })
        .sort((a, b) => b.when - a.when);
      if (!files.length) return T.none;
      for (const f of files.slice(0, MOST)) open(editorUrl(f.at, 0, editor));
      const more = files.length + c.more - MOST;
      return more > 0
        ? pick(`在电脑上打开了最近改的 ${MOST} 个文件，另外还有 ${more} 个。`, `Opened the last ${MOST} changed files on the PC. There ${more === 1 ? 'is 1 more' : `are ${more} more`}.`)
        : pick(`在电脑上打开了 ${files.length} 个文件。`, `Opened ${plural(files.length, 'file')} on the PC.`);
    },
  };
}
