#!/usr/bin/env node
// walkie: the bridge between the S3 and Claude Code. It runs until Ctrl+C.
import '../src/node-version.js';
import { existsSync } from 'node:fs';
import { parseWalkieCommand } from '../src/cli.js';
import { loadConfig } from '../src/config/config.js';
import { describeKeys, loadKeys, whyKeysMissing } from '../src/config/keys.js';
import { forgetPairKey, loadPairKey } from '../src/config/pairkey.js';
import { loadRelayHost } from '../src/config/relay.js';
import { defaultProjectsFile, loadProjects } from '../src/config/projects.js';
import { createConsole } from '../src/console.js';
import { UsageError } from '../src/dev/args.js';
import { cleanEnv, commandFrom } from '../src/dev/claude.js';
import { portOpener } from '../src/dev/connect.js';
import { readRecording, runInjected } from '../src/dev/inject.js';
import { bridgeOpenPort, describeTransport } from '../src/link/open-port.js';
import { needSerial } from '../src/link/serial.js';
import { roomId, roomPrint } from '../src/link/room.js';
import { autostartCommand } from '../src/commands/autostart.js';
import { doctorCommand } from '../src/commands/doctor.js';
import { backupCommand, restoreCommand } from '../src/commands/backup.js';
import { exportCommand } from '../src/commands/export.js';
import { branchCommand } from '../src/commands/branch.js';
import { overview } from '../src/commands/overview.js';
import { nearest, usageOf } from '../src/commands/usage.js';
import { how, usage } from '../src/commands/usage-text.js';
import { checkupCommand } from '../src/commands/checkup.js';
import { logCommand } from '../src/commands/log.js';
import { sentencesCommand } from '../src/commands/sentences.js';
import { reportCommand, standupCommand } from '../src/commands/report.js';
import { demoCommand } from '../src/demo/demo.js';
import { completionScript, WORDS } from '../src/commands/completion.js';
import { updateCommand } from '../src/commands/update.js';
import { findCommand } from '../src/commands/find.js';
import { runCommand } from '../src/commands/run.js';
import { configCommand } from '../src/commands/config.js';
import { historyCommand } from '../src/commands/history.js';
import { checkpointCommand, hereCommand, sendCommand } from '../src/commands/send.js';
import { callBridge } from '../src/desktop/runfile.js';
import { openCommand, askCommand, hookCommand, hooksCommand, notifyCommand, statusCommand } from '../src/commands/hooks.js';
import { mcpCommand } from '../src/commands/mcp.js';
import { projectsCommand } from '../src/commands/projects.js';
import { rulesCommand, rulesUsage } from '../src/commands/rules.js';
import { setupCommand } from '../src/commands/setup.js';
import { createStateStore } from '../src/config/state.js';
import { pick, setLanguage } from '../src/i18n.js';
import { startBridge } from '../src/main.js';
import { pairCommand } from '../src/pair-cli.js';
import { relayChange } from '../src/relay-cli.js';
import { lostCommand, relayPushCommand, unlockCommand, wifiCommand } from '../src/net-cli.js';
import { readLine, readSecret } from '../src/prompt.js';
import { createAdapters } from '../src/speech/speech.js';

// The commands speak the language they chose, as the bridge does.
// The rules have more to them than fits beside the other commands.
const helpOf = (name) => (name === 'rules' ? rulesUsage() : usageOf(usage(), name));
function speakTheirs() {
  try {
    setLanguage(createStateStore().pref('language') ?? loadConfig().language);
  } catch {
    // a config that cannot be read is for the command to say
  }
}

// `walkie --help`, `walkie help`, and `walkie help log` or `walkie log --help` for one command: nothing else is loaded or opened.
const typed = process.argv.slice(2);
const HELP = ['--help', '-h', 'help'];
if (HELP.includes(typed[0]) ? typed.length < 3 : typed.length === 2 && ['--help', '-h'].includes(typed[1]) && Object.hasOwn(WORDS, typed[0])) {
  const about = HELP.includes(typed[0]) ? typed[1] : typed[0];
  speakTheirs();
  const text = !about ? overview() : about === '--all' ? usage() : helpOf(about);
  if (text) console.log(text);
  else console.error(pick(`walkie: 没有 ${about} 这个命令`, `walkie: there is no command ${about}`));
  process.exit(text ? 0 : 2);
}

let parsed;
try {
  parsed = parseWalkieCommand(process.argv.slice(2));
} catch (err) {
  if (!(err instanceof UsageError)) throw err;
  speakTheirs();
  const odd = /^(.+) is not something (walkie.*) takes$/.exec(err.message); // what nearly every mistake is
  console.error(`walkie: ${odd ? pick(`${odd[2]} 没有 ${odd[1]} 这种用法`, err.message) : err.message}`);
  const [word = ''] = typed;
  const near = Object.hasOwn(WORDS, word) || word.startsWith('-') ? null : nearest(word, Object.keys(WORDS));
  if (near) console.error(pick(`walkie: 是不是想写 walkie ${near}？`, `walkie: did you mean walkie ${near}?`));
  console.log(helpOf(near ?? word) || `${word.startsWith('-') || !word ? how().split('\n')[0] : pick('用法：node bridge/bin/walkie.js <命令>', 'usage: node bridge/bin/walkie.js <command>')}\n${pick('walkie help 列出所有命令。', 'walkie help lists every command.')}`);
  process.exit(2); // before any key is loaded or any port opened
}
const { opts } = parsed;

if (parsed.command === 'hook') process.exit(await hookCommand());

if (parsed.command !== 'run') speakTheirs();
if (parsed.command === 'rules') process.exit(rulesCommand(parsed));
if (parsed.command === 'run-command') process.exit(await runCommand(parsed));
if (parsed.command === 'open') {
  const code = openCommand();
  setTimeout(() => process.exit(code), 300); // the browser is started first
  await new Promise(() => {});
}
if (parsed.command === 'config') process.exit(configCommand(parsed));
if (parsed.command === 'autostart') process.exit(autostartCommand(parsed));
if (parsed.command === 'history') process.exit(await historyCommand(parsed));
if (parsed.command === 'demo') {
  const code = await demoCommand(parsed);
  setTimeout(() => process.exit(code), 300);
  await new Promise(() => {}); // until then
}
if (parsed.command === 'backup') process.exit(backupCommand(parsed));
if (parsed.command === 'restore') process.exit(restoreCommand(parsed));
if (parsed.command === 'status') process.exit(await statusCommand(parsed));
if (parsed.command === 'sentences') process.exit(sentencesCommand(parsed));
if (parsed.command === 'log') process.exit(await logCommand(parsed));
if (parsed.command === 'branch') process.exit(await branchCommand(parsed));
if (parsed.command === 'checkup') process.exit(await checkupCommand(parsed));
if (parsed.command === 'standup') process.exit(await standupCommand());
if (parsed.command === 'report') process.exit(await reportCommand(parsed));
if (parsed.command === 'export') process.exit(exportCommand(parsed));
if (parsed.command === 'completion') {
  process.stdout.write(completionScript(parsed.shell));
  process.exit(0);
}
if (parsed.command === 'update') process.exit(await updateCommand({ ask: readLine }));
if (parsed.command === 'find') process.exit(await findCommand(parsed));
if (parsed.command === 'hooks') process.exit(hooksCommand(parsed));
if (parsed.command === 'checkpoint') process.exit(await checkpointCommand(parsed));
if (parsed.command === 'here') process.exit(await hereCommand());
if (parsed.command === 'send') process.exit(await sendCommand(parsed));
if (parsed.command === 'ask') process.exit(await askCommand(parsed));
if (parsed.command === 'mcp') process.exit(await mcpCommand());
if (parsed.command === 'notify') process.exit(await notifyCommand(parsed));
if (parsed.command === 'projects') process.exit(await projectsCommand(parsed));
if (parsed.command === 'doctor') {
  const code = await doctorCommand();
  await new Promise((resolve) => setTimeout(resolve, 300)); // a fetch may still be closing
  process.exit(code);
}
if (parsed.command === 'setup') process.exit(await setupCommand({ pair: () => pairCommand({ forget: false, openPort: portOpener() }) }));

// Whether a walkie runs now: a file of one that crashed does not count, so it is asked.
function runs() {
  return callBridge('overview', {}, { signal: AbortSignal.timeout(3000) }).then(() => true, () => false);
}

function isPaired() {
  try {
    return Boolean(loadPairKey());
  } catch {
    return false; // the command itself says what is wrong with the key
  }
}

// These talk to the S3 themselves, and a walkie that runs holds the cable and the relay. `lost` most of all: that one still has the key.
const needsTheWatch = ['pair', 'wifi', 'lost', 'unlock'].includes(parsed.command) || (parsed.command === 'relay' && (parsed.host || parsed.forget) && !parsed.pcOnly && isPaired());
if (needsTheWatch && (await runs())) {
  console.error(pick(`walkie: 先关掉正在运行的 walkie，再运行 walkie ${parsed.command}。线和中继现在被它占着。`, `walkie: close the walkie that is running first, then run walkie ${parsed.command} again. It holds the cable and the relay.`));
  await new Promise((resolve) => setTimeout(resolve, 500));
  process.exit(1);
}

if (parsed.command === 'pair') {
  const code = await pairCommand({ forget: parsed.forget, openPort: portOpener(opts.port) });
  await new Promise((resolve) => setTimeout(resolve, 300)); // lets the port finish closing
  process.exit(code);
}

// The way to the S3 for the commands that talk to it once: the cable, else the relay, as `walkie` itself goes.
function s3Port(master, relayHost = () => loadRelayHost()) {
  return bridgeOpenPort({ port: opts.port ?? null, master, relayHost, log: (line) => console.log(`[transport] ${line}`) });
}

if (parsed.command === 'relay-room') {
  let code = 1;
  try {
    const master = loadPairKey();
    if (master) {
      console.log(roomPrint(roomId(master)));
      console.error(pick('把上面这一行设成中继的 ROOMS，别人就用不了这个中继。它不是密钥，也换不出房间号。', 'Give the relay this line as ROOMS and it serves nobody else. It is no key, and the room cannot be worked out from it.'));
      code = 0;
    } else console.error(pick('还没有配对，先运行 walkie pair', 'not paired yet: run walkie pair first'));
  } catch (err) {
    console.error(`walkie: ${err.message}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 100));
  process.exit(code);
}

if (parsed.command === 'relay') {
  const code = await relayChange({
    host: parsed.host,
    forget: parsed.forget,
    pcOnly: parsed.pcOnly,
    loadKey: loadPairKey,
    push: ({ host, forget, master, via }) => relayPushCommand({ host, forget, master, openPort: s3Port(master, () => via) }),
  });
  await new Promise((resolve) => setTimeout(resolve, 300)); // lets the output flush, and the port finish closing
  process.exit(code);
}

if (parsed.command === 'lost' || parsed.command === 'unlock') {
  let code;
  try {
    const master = loadPairKey();
    const openPort = master ? s3Port(master) : null;
    code = parsed.command === 'lost' ? await lostCommand({ master, openPort, confirm: readLine, forget: forgetPairKey }) : await unlockCommand({ master, openPort });
  } catch (err) {
    console.error(err.message);
    code = 1;
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  process.exit(code);
}

if (parsed.command === 'wifi') {
  let code;
  try {
    const master = loadPairKey();
    code = await wifiCommand({ action: parsed.action, ssid: parsed.ssid, master, openPort: master ? s3Port(master) : null, readSecret });
  } catch (err) {
    console.error(err.message);
    code = 1;
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  process.exit(code);
}

let injected = null;
if (opts.inject) {
  try {
    injected = readRecording(opts.inject);
  } catch (err) {
    console.error(err.message);
    process.exit(1); // before anything is started
  }
}

// Two at once would write the same reminders, history and settings, and only one can hold the watch. With autostart on a second one is
// opened easily: it shows the page of the first and ends.
if (await runs()) {
  console.log(pick('walkie 已经在运行了，不用再开一个。它的页面：', 'walkie is running already; one is enough. Its page:'));
  openCommand(process.stdin.isTTY ? {} : { show: () => {} });
  await new Promise((resolve) => setTimeout(resolve, 500)); // ending right after a fetch can trip Node on Windows
  process.exit(0);
}

let bridge;
try {
  const con = createConsole();
  const config = loadConfig();
  const keys = loadKeys();
  const master = loadPairKey();
  con.log(master ? '[pair] a pairing key is present: the link to the S3 is sealed' : '[pair] no pairing key: the link to the S3 is plain (node bridge/bin/walkie.js pair)');
  con.log(`[keys] ${describeKeys(keys)}`);
  const why = whyKeysMissing(keys);
  if (why) con.log(`[keys] ${why}`);
  const relayHost = () => loadRelayHost();
  con.log(`[transport] ${describeTransport({ master, host: relayHost(), port: opts.port ?? null })}`);
  await needSerial();
  if (!existsSync(defaultProjectsFile())) throw new Error(pick('还没有项目。先运行 node bridge/bin/walkie.js setup，它会一步一步帮你设好。', 'There is no project yet. Run node bridge/bin/walkie.js setup first: it goes through everything step by step.'));
  const projects = loadProjects();
  // One object for all: the voice in it can be changed while walkie runs (speech/voices.js).
  const settings = { ...config, claude: { ...config.claude, ...(opts.command ? { command: commandFrom(opts.command) } : {}) } };
  bridge = await startBridge({
    config: settings,
    projects,
    adapters: createAdapters({ keys, config: settings }),
    openPort: bridgeOpenPort({ port: opts.port ?? null, master, relayHost, log: (line) => con.log(`[transport] ${line}`) }),
    retry: { retryMs: 1000, retryMaxMs: 30_000 },
    master,
    relayHost: opts.port ? null : relayHost, // --port is the cable alone: no relay to compare
    adpcm: opts.codec === 'adpcm',
    console: con,
    quit: () => stop('tray'),
    env: parsed.cleanEnv ? cleanEnv(process.env) : process.env,
  });
  con.log(`[walkie] ${projects.length} project${projects.length === 1 ? '' : 's'}, active ${bridge.manager.project()}; waiting for the S3. Ctrl+C to stop.`);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

if (injected) {
  bridge.console.log(`[inject] feeding ${opts.inject} to the S3 as its microphone`);
  runInjected(bridge, injected).then(
    (run) => {
      bridge.console.log(`[inject] ${run.outcome}`);
      process.exitCode = run.outcome === 'reply' || run.outcome === 'handled' ? 0 : 1;
      stop('inject finished');
    },
    (err) => {
      console.error(err.message);
      process.exitCode = 1;
      stop('inject failed');
    },
  );
}

let stopping = false;
function stop(signal) {
  if (stopping) process.exit(130); // a second Ctrl+C does not wait
  stopping = true;
  bridge.console.log(`[walkie] ${signal}: closing`);
  bridge
    .close()
    .catch((err) => console.error(err.message))
    .finally(() => setTimeout(() => process.exit(), 1000).unref()); // process.exit() right after a fetch can trip a libuv assertion on Node 24 for Windows; this ends when the loop empties
}
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
