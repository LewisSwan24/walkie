// The command line of bin/walkie.js, apart from the process: `walkie [options]` runs the bridge, `walkie pair [--forget] [--port COMx]`
// pairs (or unpairs) the S3 over the cable, `walkie relay [<host>|--forget] [--pc-only]` sets, shows or forgets the relay host (on this PC,
// and on the S3 unless --pc-only), `walkie rules` the standing answers to tool calls, `walkie setup`, `doctor` and
// `projects` what this PC needs, and `walkie wifi add <ssid> | list | remove <ssid>` sets the S3's Wi-Fi networks.
import { parseAutostart } from './commands/autostart.js';
import { parseBackup, parseRestore } from './commands/backup.js';
import { parseCompletion } from './commands/completion.js';
import { parseConfig } from './commands/config.js';
import { parseExport } from './commands/export.js';
import { parseBranch } from './commands/branch.js';
import { parseCheckup } from './commands/checkup.js';
import { parseLog } from './commands/log.js';
import { parseSentences } from './commands/sentences.js';
import { parseReport, parseStandup } from './commands/report.js';
import { parseRun } from './commands/run.js';
import { parseDemo } from './demo/demo.js';
import { parseDoctor } from './commands/doctor.js';
import { parseFind } from './commands/find.js';
import { parseHistory } from './commands/history.js';
import { parseCheckpoint, parseHere, parseSend } from './commands/send.js';
import { parseHook, parseAsk, parseHooks, parseNotify, parseOpen, parseStatus } from './commands/hooks.js';
import { parseMcp } from './commands/mcp.js';
import { parseProjects } from './commands/projects.js';
import { parseRules } from './commands/rules.js';
import { parseSetup } from './commands/setup.js';
import { parseUpdate } from './commands/update.js';
import { UsageError, parseArgs } from './dev/args.js';

// Commands with a parser of their own.
const COMMANDS = { ask: parseAsk, autostart: parseAutostart, backup: parseBackup, branch: parseBranch, checkup: parseCheckup, log: parseLog, sentences: parseSentences, completion: parseCompletion, config: parseConfig, demo: parseDemo, doctor: parseDoctor, mcp: parseMcp, export: parseExport, report: parseReport, standup: parseStandup, open: parseOpen, run: parseRun, checkpoint: parseCheckpoint, send: parseSend, here: parseHere, status: parseStatus, find: parseFind, history: parseHistory, hook: parseHook, hooks: parseHooks, notify: parseNotify, projects: parseProjects, restore: parseRestore, rules: parseRules, setup: parseSetup, update: parseUpdate };

export function parseWalkieCommand(argv) {
  if (Object.hasOwn(COMMANDS, argv[0])) return { opts: {}, ...COMMANDS[argv[0]](argv.slice(1)) };
  if (argv[0] === 'relay' && argv.includes('--room')) {
    if (argv.length > 2) throw new UsageError('walkie relay --room takes nothing else');
    return { command: 'relay-room', opts: {} };
  }
  const { name, args, opts } = parseArgs(argv);
  if (name === 'pair') {
    const extra = args.find((word) => word !== '--forget');
    if (extra !== undefined) throw new UsageError(`${extra} is not something walkie pair takes`);
    for (const option of Object.keys(opts)) if (option !== 'port') throw new UsageError(`--${option} is not something walkie pair takes`);
    return { command: 'pair', forget: args.includes('--forget'), opts };
  }
  if (name === 'relay') {
    const stray = args.find((word) => word.startsWith('--') && word !== '--forget' && word !== '--pc-only');
    if (stray !== undefined) throw new UsageError(`${stray} is not something walkie relay takes`);
    for (const option of Object.keys(opts)) if (option !== 'port') throw new UsageError(`--${option} is not something walkie relay takes`);
    const forget = args.includes('--forget');
    const pcOnly = args.includes('--pc-only');
    const hosts = args.filter((word) => word !== '--forget' && word !== '--pc-only');
    if (hosts.length > 1) throw new UsageError(`${hosts[1]} is not something walkie relay takes`);
    if (forget && hosts.length > 0) throw new UsageError('walkie relay --forget takes no host');
    if (pcOnly && !forget && hosts.length === 0) throw new UsageError('walkie relay --pc-only goes with a host or --forget');
    return { command: 'relay', host: hosts[0] ?? null, forget, pcOnly, opts };
  }
  if (name === 'lost' || name === 'unlock') {
    if (args.length) throw new UsageError(`${args[0]} is not something walkie ${name} takes`);
    for (const option of Object.keys(opts)) if (option !== 'port') throw new UsageError(`--${option} is not something walkie ${name} takes`);
    return { command: name, opts };
  }
  if (name === 'wifi') {
    for (const option of Object.keys(opts)) if (option !== 'port') throw new UsageError(`--${option} is not something walkie wifi takes`);
    const [action, ...rest] = args;
    if (action !== 'add' && action !== 'list' && action !== 'remove') throw new UsageError('walkie wifi is add <ssid>, list or remove <ssid>');
    const wants = action === 'list' ? 0 : 1;
    if (rest.length < wants) throw new UsageError(`walkie wifi ${action} needs the network's name`);
    if (rest.length > wants) throw new UsageError(`${rest[wants]} is not something walkie wifi ${action} takes`);
    return { command: 'wifi', action, ssid: rest[0] ?? null, opts };
  }
  const words = [name, ...args].filter((word) => word !== undefined);
  const stray = words.find((word) => word !== '--clean-env');
  if (stray !== undefined) throw new UsageError(`${stray} is not something walkie takes`);
  return { command: 'run', cleanEnv: words.includes('--clean-env'), opts };
}
