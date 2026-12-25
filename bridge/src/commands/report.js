// `walkie report`: the last days as Markdown, on the terminal or in a new file. `walkie standup`: since the last working day, short.
import { writeFileSync } from 'node:fs';
import { loadConfig } from '../config/config.js';
import { loadProjects } from '../config/projects.js';
import { UsageError } from '../dev/args.js';
import { createHistory } from '../history/history.js';
import { makeReport } from '../history/report.js';
import { readStandup, standupMarkdown } from '../history/standup.js';
import { pick } from '../i18n.js';
import { readFlags } from './flags.js';

export function parseReport(argv) {
  const { words, flags } = readFlags('report', argv, { valued: ['days', 'project', 'save'] });
  if (words.length) throw new UsageError('walkie report takes --days, --project and --save');
  if (flags.days !== undefined && !/^[1-9]\d{0,2}$/.test(flags.days)) throw new UsageError('--days needs a number');
  return { command: 'report', days: flags.days ? Number(flags.days) : 7, project: flags.project ?? null, save: flags.save ?? null };
}

export function parseStandup(argv) {
  if (argv.length) throw new UsageError('walkie standup takes nothing');
  return { command: 'standup' };
}

export async function standupCommand({ say = console.log, err = console.error } = {}) {
  try {
    say(standupMarkdown(await readStandup({ projects: loadProjects() })));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}

export async function reportCommand({ days, project, save }, { say = console.log, err = console.error } = {}) {
  try {
    const projects = loadProjects();
    if (project && !projects.some((p) => p.name === project)) throw new Error(pick(`没有叫 ${project} 的项目`, `there is no project ${project}`));
    const made = await makeReport({ history: createHistory({ keepDays: loadConfig().history.keepDays, report: err }), projects, days, project });
    if (!made) say(pick('这几天没有什么可写的。', 'There is nothing to report for these days.'));
    else if (save) {
      writeFileSync(save, made.text, { flag: 'wx' }); // never over a file that is there
      say(save);
    } else say(made.text);
    return 0;
  } catch (e) {
    err(`walkie: ${e.code === 'EEXIST' ? pick(`${save} 已经有了，换个名字`, `${save} is there already: choose another name`) : e.message}`);
    return 1;
  }
}
