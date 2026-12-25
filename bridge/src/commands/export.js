// `walkie export <project> [file]`: walkie's conversation in a project as Markdown, or as one web page with --html (or a file ending in .html). It never writes over a file that is there.
import { readFileSync, writeFileSync } from 'node:fs';
import { loadProjects } from '../config/projects.js';
import { createStateStore } from '../config/state.js';
import { UsageError } from '../dev/args.js';
import { exportTalk } from '../handoff/export.js';
import { exportHtml } from '../handoff/export-html.js';
import { projectDir } from '../handoff/find.js';
import { pick } from '../i18n.js';
import path from 'node:path';
import { readFlags } from './flags.js';

export function parseExport(argv) {
  const { words, flags } = readFlags('export', argv, { plain: ['html'] });
  if (!words.length || words.length > 2) throw new UsageError('walkie export needs a project, and may take a file to write');
  return { command: 'export', project: words[0], file: words[1] ?? null, html: Boolean(flags.html) || /\.html?$/i.test(words[1] ?? '') };
}

export function exportCommand({ project, file, html = false }, { say = console.log, err = console.error } = {}) {
  try {
    const p = loadProjects().find((x) => x.name === project);
    if (!p) throw new Error(pick(`没有叫 ${project} 的项目`, `there is no project ${project}`));
    const session = createStateStore().sessionId(project);
    if (!session) throw new Error(pick('这个项目还没有对话', 'this project has no conversation yet'));
    const { name, text } = (html ? exportHtml : exportTalk)(readFileSync(path.join(projectDir(p.path), `${session}.jsonl`), 'utf8'), project);
    const to = path.resolve(file ?? name);
    writeFileSync(to, text, { flag: 'wx' });
    say(to);
    return 0;
  } catch (e) {
    err(`walkie: ${e.code === 'EEXIST' ? pick('这个文件已经在了，换个名字', 'that file is there already: give another name') : e.message}`);
    return 1;
  }
}
