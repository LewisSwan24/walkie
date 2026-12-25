// `walkie rules`: the standing answers to tool calls (perm/rules.js), written at the PC and never from the wrist.
import path from 'node:path';
import { loadProjects } from '../config/projects.js';
import { pick } from '../i18n.js';
import { UsageError } from '../dev/args.js';
import { cleanRule, createRules, defaultRulesFile, ruleText } from '../perm/rules.js';
import { loadConfig } from '../config/config.js';
import { createHistory } from '../history/history.js';
import { suggestRules } from '../perm/suggest.js';
import { readFlags } from './flags.js';

const RULES_EN = `walkie rules                                      the rules, numbered
walkie rules allow Bash "npm test" [--project x]  allow exactly this command; "npm run *" allows what follows it too
walkie rules allow Edit --folder C:\\code\\site     allow edits in a folder (also Write, Read, Glob, Grep, NotebookEdit)
walkie rules allow WebFetch --host nodejs.org     allow one site
walkie rules allow mcp__x__y --any                allow a tool walkie knows nothing about
walkie rules deny Bash "git push"                 always say no to a command that has these words in it
      --for 30m | 2h | 1d                         either kind, for a while only
walkie rules remove <number>                      take one away
walkie rules suggest                              rules worth writing, from what you keep allowing on the wrist
walkie rules on | off                             whether allow rules count at all (they start off; deny rules always count)`;

const RULES_ZH = `walkie rules                                      列出规则，带编号
walkie rules allow Bash "npm test" [--project x]  只允许这一条命令。"npm run *" 连后面的也允许
walkie rules allow Edit --folder C:\\code\\site     允许改一个文件夹（Write、Read、Glob、Grep、NotebookEdit 也行）
walkie rules allow WebFetch --host nodejs.org     允许一个网站
walkie rules allow mcp__x__y --any                允许一个 walkie 不认识的工具
walkie rules deny Bash "git push"                 命令里有这几个词就一直拒绝
      --for 30m | 2h | 1d                         两种都可以只管一段时间
walkie rules remove <编号>                        拿掉一条
walkie rules suggest                              你在手表上总是允许的，可以写成的规则
walkie rules on | off                             允许的规则管不管用（一开始关着，拒绝的规则一直有效）`;

export const rulesUsage = () => pick(RULES_ZH, RULES_EN);

const FOR = /^(\d+)(m|h|d)$/;
const UNIT = { m: 60_000, h: 3_600_000, d: 86_400_000 };

export function parseRules(argv) {
  const { words, flags } = readFlags('rules', argv, { valued: ['folder', 'host', 'project', 'for', 'note'], plain: ['any'] });
  const [action = 'list', ...rest] = words;
  if (['list', 'on', 'off', 'suggest'].includes(action)) {
    if (rest.length || Object.keys(flags).length) throw new UsageError(`walkie rules ${action} takes nothing more`);
    return { command: 'rules', action };
  }
  if (action === 'remove') {
    if (!/^\d+$/.test(rest[0] ?? '') || rest.length > 1) throw new UsageError('walkie rules remove needs the number of a rule');
    return { command: 'rules', action, number: Number(rest[0]) };
  }
  if (action !== 'allow' && action !== 'deny') throw new UsageError(`walkie rules has no ${action}`);
  const [tool, command, ...more] = rest;
  if (!tool) throw new UsageError(`walkie rules ${action} needs the name of a tool`);
  if (more.length) throw new UsageError('put the command in quotes, as one word');
  const length = flags.for === undefined ? null : FOR.exec(flags.for);
  if (flags.for !== undefined && !length) throw new UsageError('--for takes a number and m, h or d, such as 30m');
  return {
    command: 'rules',
    action,
    rule: { tool, ...(command ? { command } : {}), ...(flags.folder ? { folder: path.resolve(flags.folder) } : {}), ...(flags.host ? { host: flags.host } : {}), ...(flags.project ? { project: flags.project } : {}), ...(flags.note ? { note: flags.note } : {}), ...(flags.any ? { any: true } : {}) },
    forMs: length ? Number(length[1]) * UNIT[length[2]] : null,
  };
}

const numbered = (r) => [...r.deny.map((rule) => ({ effect: 'deny', rule })), ...r.allow.map((rule) => ({ effect: 'allow', rule }))];

export function rulesCommand({ action, rule, forMs, number }, { rules = createRules(), projects = null, now = Date.now, say = console.log, err = console.error } = {}) {
  const all = rules.all();
  const { paused, ...kept } = all;
  try {
    if (action === 'on' || action === 'off') {
      rules.save({ ...kept, autoAllow: action === 'on' });
      say(action === 'on' ? pick('好，允许的规则从现在起生效。每次用到都会显示，也会留在历史记录里。', 'allow rules count from now on; every use of one is printed and kept in the history') : pick('好，允许的规则不再生效，每个请求都会问你。', 'allow rules no longer count: everything is asked about'));
      return 0;
    }
    if (action === 'remove') {
      const entry = numbered(all)[number - 1];
      if (!entry) throw new Error(pick(`没有第 ${number} 条规则`, `there is no rule ${number}`));
      rules.save({ ...kept, [entry.effect]: all[entry.effect].filter((r) => r !== entry.rule) });
      say(`${pick('拿掉了', 'removed')}: ${entry.effect} ${ruleText(entry.rule)}`);
      return 0;
    }
    if (action === 'allow' || action === 'deny') {
      const names = rule.project ? (projects ?? loadProjects)().map((p) => p.name) : [];
      if (rule.project && !names.includes(rule.project)) throw new Error(pick(`没有叫 ${rule.project} 的项目（有 ${names.join('、')}）`, `there is no project ${rule.project} (there are ${names.join(', ')})`));
      const clean = cleanRule({ ...rule, ...(forMs ? { until: new Date(now() + forMs).toISOString() } : {}) }, action);
      rules.save({ ...kept, [action]: [...all[action], clean] });
      say(`${pick(action === 'allow' ? '加上了，允许' : '加上了，拒绝', action)}: ${ruleText(clean)}`);
      if (action === 'allow' && !kept.autoAllow) say(pick('允许的规则现在关着，这一条还不起作用。打开：walkie rules on', 'allow rules are off, so this one does nothing yet: walkie rules on'));
      return 0;
    }
    if (action === 'suggest') {
      const entries = createHistory({ keepDays: loadConfig().history.keepDays, report: err }).find({ kind: 'approval', limit: 2000 });
      const found = suggestRules({ entries, projects: (projects ?? loadProjects)(), ...all });
      for (const s of found) say(`${s.command}   # ${pick(`允许过 ${s.times} 次`, `allowed ${s.times} times`)}`);
      if (!found.length) say(pick('还没有。一条命令要允许过三次，而且从没拒绝过，才会列在这里。', 'nothing yet: a command has to be allowed three times and never refused'));
      return 0;
    }
    const list = numbered(all);
    if (!list.length) say(pick(`还没有规则，Claude 的每个请求都会在手表上问你。规则写在 ${defaultRulesFile()}`, `no rules in ${defaultRulesFile()}: every tool call Claude asks about is asked on the wrist`));
    list.forEach((e, i) => say(`${String(i + 1).padStart(3)}  ${e.effect}  ${ruleText(e.rule)}${e.rule.until && Date.parse(e.rule.until) <= now() ? pick('  （过期了）', '  (over)') : ''}${e.rule.note ? `  # ${e.rule.note}` : ''}`));
    say(kept.autoAllow ? pick('允许的规则开着', 'allow rules are on') : pick('允许的规则关着，打开：walkie rules on', 'allow rules are off; walkie rules on turns them on'));
    return 0;
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 1;
  }
}
