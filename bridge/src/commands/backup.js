// `walkie backup <file>` and `walkie restore <file>`: the projects, rules, phrases, reminders and choices in one file, for another PC or a
// day when something went wrong. No key, no pairing, no phone link and nothing that was said is in it.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { listBackups } from '../config/auto-backup.js';
import { cleanPhrases, defaultPhrasesFile } from '../config/phrases.js';
import { defaultProjectsFile, validateProjects } from '../config/projects.js';
import { createStateStore, defaultStateFile } from '../config/state.js';
import { readRunFile } from '../desktop/runfile.js';
import { cleanWords, defaultWordsFile } from '../speech/vocabulary.js';
import { UsageError } from '../dev/args.js';
import { pick } from '../i18n.js';
import { cleanRules, defaultRulesFile } from '../perm/rules.js';
import { defaultRemindersFile, validReminder } from '../turn/reminders.js';
import { cleanSayings, defaultSayingsFile } from '../intent/sayings.js';
import { readFlags } from './flags.js';

// The small choices that are worth taking along. The phone's switch and its secret are not among them.
const PREF = /^(?:language|voice|quiet|quietFrom|quietTo|openaiVoice|geminiVoice|voiceStyle|nudge|awake|shortcut|tray|speed|speakWith|briefAt|progress|budgetUsd|confirmSec|(?:model|effort|plan|check|calm|talk|tongue|voice|colour):.+)$/;
const NAMES = { projects: ['项目', 'projects'], rules: ['规则', 'rules'], phrases: ['短语', 'phrases'], reminders: ['提醒', 'reminders'], words: ['常用词', 'words'], sayings: ['说法', 'sayings'], choices: ['设置', 'choices'] };
const naming = (parts) => parts.map((p) => pick(...NAMES[p])).join(pick('、', ', '));

export function parseBackup(argv) {
  const { words } = readFlags('backup', argv);
  if (words.length !== 1) throw new UsageError('walkie backup needs one file');
  return { command: 'backup', file: words[0] };
}
// Without a file it lists the backups walkie makes by itself; one of those can be named by its day.
export function parseRestore(argv) {
  const { words } = readFlags('restore', argv);
  if (words.length > 1) throw new UsageError('walkie restore takes one file');
  return { command: 'restore', file: words[0] ?? null };
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return undefined;
    throw new Error(pick(`${file} 读不了`, `${file} cannot be read`));
  }
}

function writeJson(file, value) {
  mkdirSync(path.dirname(file), { recursive: true });
  if (existsSync(file)) copyFileSync(file, `${file}.before-restore`);
  writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

// What a backup holds: {projects, rules, ...} with what there is, or null. Throws when one of the files cannot be read.
export function collect() {
  const prefs = Object.entries(readJson(defaultStateFile())?.prefs ?? {}).filter(([name]) => PREF.test(name));
  const all = {
    projects: readJson(defaultProjectsFile()),
    rules: readJson(defaultRulesFile()),
    phrases: readJson(defaultPhrasesFile()),
    reminders: readJson(defaultRemindersFile()),
    words: readJson(defaultWordsFile()),
    sayings: readJson(defaultSayingsFile()),
    choices: prefs.length ? Object.fromEntries(prefs) : undefined,
  };
  for (const name of Object.keys(all)) if (all[name] === undefined) delete all[name];
  return Object.keys(all).length ? all : null;
}

export function backupCommand({ file }, { say = console.log, err = console.error } = {}) {
  try {
    const all = collect();
    if (!all) throw new Error(pick('还没有可以备份的东西', 'there is nothing to back up yet'));
    const parts = Object.keys(all);
    writeFileSync(file, `${JSON.stringify({ walkie: 1, at: new Date().toISOString(), ...all }, null, 2)}\n`, { flag: 'wx' });
    say(pick(`备份到 ${file} 了：${naming(parts)}。里面没有密钥、配对和聊天记录。`, `Backed up to ${file}: ${naming(parts)}. It holds no keys, no pairing and nothing that was said.`));
    return 0;
  } catch (e) {
    err(`walkie: ${e.code === 'EEXIST' ? pick(`${file} 已经有了，换个名字`, `${file} is there already: choose another name`) : e.message}`);
    return 1;
  }
}

export function restoreCommand({ file: asked }, { say = console.log, err = console.error } = {}) {
  const own = listBackups();
  if (asked === null) {
    say(own.length ? pick(`walkie 每天自动留的备份：\n${own.map((b) => `  ${b.day}`).join('\n')}\n恢复其中一份：walkie restore ${own[0].day}`, `The backups walkie made by itself:\n${own.map((b) => `  ${b.day}`).join('\n')}\nTo bring one back: walkie restore ${own[0].day}`) : pick('还没有自动备份，walkie 运行的时候每天会留一份。', 'There are no backups yet. walkie makes one a day while it runs.'));
    return 0;
  }
  const file = own.find((b) => b.day === asked)?.file ?? asked;
  try {
    if (readRunFile()) throw new Error(pick('先关掉正在运行的 walkie', 'close the walkie that is running first'));
    const data = readJson(file);
    if (data?.walkie !== 1) throw new Error(pick(`${file} 不是 walkie 的备份`, `${file} is not a backup of walkie`));
    // Everything is checked before anything is written.
    const all = {
      projects: data.projects === undefined ? undefined : validateProjects(data.projects),
      rules: data.rules === undefined ? undefined : { ...cleanRules(data.rules), autoAllow: false },
      phrases: data.phrases === undefined ? undefined : cleanPhrases(data.phrases),
      reminders: data.reminders === undefined ? undefined : [data.reminders].flat().filter(validReminder),
      words: data.words === undefined ? undefined : cleanWords(data.words),
      sayings: data.sayings === undefined ? undefined : cleanSayings(data.sayings),
    };
    const files = { projects: defaultProjectsFile(), rules: defaultRulesFile(), phrases: defaultPhrasesFile(), reminders: defaultRemindersFile(), words: defaultWordsFile(), sayings: defaultSayingsFile() };
    const parts = Object.keys(files).filter((name) => all[name] !== undefined);
    for (const name of parts) writeJson(files[name], all[name]);
    const choices = Object.entries(data.choices ?? {}).filter(([name, v]) => PREF.test(name) && ['string', 'number', 'boolean'].includes(typeof v));
    if (choices.length) {
      const store = createStateStore({ report: err });
      for (const [name, value] of choices) store.setPref(name, value);
      parts.push('choices');
    }
    say(pick(`恢复了：${naming(parts)}。原来的文件留着，名字后面加了 .before-restore。`, `Restored: ${naming(parts)}. The files that were there are kept, with .before-restore after their names.`));
    if (all.rules?.allow.length) say(pick('自动允许的规则先停着，看过以后用 walkie rules on 打开。', 'Allow rules are switched off: read them, then run walkie rules on.'));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}
