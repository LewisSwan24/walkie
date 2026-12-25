// `walkie find`: words in the conversations Claude Code keeps for a project, and how to go on with one.
import { UsageError } from '../dev/args.js';
import { loadProjects } from '../config/projects.js';
import { projectDir } from '../handoff/find.js';
import { searchTalks } from '../handoff/search.js';
import { pick } from '../i18n.js';
import { readFlags } from './flags.js';

export function parseFind(argv) {
  const { words, flags } = readFlags('find', argv, { valued: ['project'] });
  if (!words.length) throw new UsageError('walkie find needs the words to look for');
  return { command: 'find', query: words.join(' '), project: flags.project ?? null };
}

export async function findCommand({ query, project }, { say = console.log, err = console.error } = {}) {
  try {
    const projects = loadProjects().filter((p) => !project || p.name === project);
    if (!projects.length) throw new Error(pick(`没有叫 ${project} 的项目`, `there is no project ${project}`));
    let n = 0;
    for (const p of projects) {
      const { list, all } = await searchTalks(projectDir(p.path), query, { limit: 10 });
      for (const t of list) {
        n++;
        say(`${p.name}  ${new Date(t.at).toLocaleString(pick('zh-CN', 'en-GB'))}  ${t.title}`);
        for (const h of t.hits) say(`    ${h.who === 'user' ? '>' : ' '} ${h.text}`);
        say(`    claude --resume ${t.id}`);
      }
      if (!all) say(pick(`${p.name} 里还有更早的没翻到，多写几个字再找。`, `${p.name} has older ones that were not looked at: use more words.`));
    }
    if (!n) say(pick('没有找到。', 'Nothing found.'));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}
