// The bridge, wired (spec 4 and 6): the S3 over USB serial on one side, Claude Code on the other, and the speech providers
// between them. This file only joins the parts; what each does is in its own module.
//
//   Link ── ui ──┐
//    │           ├── turn ── speech (OpenAI, Gemini)
//    │           ├── manager ── claude -p ──(MCP)── permission server ── approvals
//    │           │                web ── the live page and the handoff transcript (127.0.0.1)
//    └ console   └──────────────────────────────────────────────────────────┘
import { execFile } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createManager } from './claude/manager.js';
import { hooksInstalled } from './commands/hooks.js';
import { COLOURS, createChoices } from './config/choices.js';
import { damagedFiles, damagedText, onUnsaved } from './config/damaged.js';
import { createFirstSteps } from './config/first-steps.js';
import { saveList } from './config/list-file.js';
import { renameProject } from './commands/projects.js';
import { createLiveProjects } from './config/live-projects.js';
import { createPhrases } from './config/phrases.js';
import { createStateStore } from './config/state.js';
import { createConsole } from './console.js';
import { latestDesktopSession, projectDir } from './handoff/find.js';
import { listTalks } from './handoff/list.js';
import { OWN_SESSION } from './commands/hooks.js';
import { createDesktop } from './desktop/desktop.js';
import { writeRunFile } from './desktop/runfile.js';
import { createDevice } from './device/device.js';
import { changesText, readChanges, readDiff } from './git/changes.js';
import { commitText, commitsOf, logText, looseEnds, readCommit, readLog } from './git/log.js';
import { createCommands } from './claude/commands.js';
import { createTurnChanges } from './git/turns.js';
import { createQuiet } from './device/quiet.js';
import { aboutProject } from './turn/about-project.js';
import { readManifest, usesText, versionText } from './git/uses.js';
import { goodNight } from './turn/good-night.js';
import { backAgain, leaving } from './turn/leaving.js';
import { isWake } from './turn/wake.js';
import { createNet } from './device/net.js';
import { createHistory } from './history/history.js';
import { recordHistory } from './history/record.js';
import { digest } from './history/digest.js';
import { readTalk } from './handoff/read.js';
import { searchTalks } from './handoff/search.js';
import { offerContinue } from './turn/carry-on.js';
import { namesInText, pick, setLanguage } from './i18n.js';
import { readTranscript } from './handoff/transcript.js';
import { Link } from './link/link.js';
import { takeSnap } from './link/snap.js';
import { watchRelayMatch } from './link/relay-match.js';
import { createApprovals } from './perm/approvals.js';
import { createDecide } from './perm/decide.js';
import { createQuestions } from './perm/questions.js';
import { claudeHome } from './claude/their-settings.js';
import { createGate } from './perm/gate.js';
import { riskOf } from './perm/risk.js';
import { createRules } from './perm/rules.js';
import { createPermServer } from './perm/server.js';
import { createSpeech } from './speech/speech.js';
import { createVoices } from './speech/voices.js';
import { approvalCounts } from './history/approvals.js';
import { exportTalk } from './handoff/export.js';
import { exportHtml } from './handoff/export-html.js';
import { createPc } from './desktop/pc.js';
import { createToPc } from './desktop/terminal.js';
import { attachments } from './web/attach.js';
import { collect } from './commands/backup.js';
import { createAutoBackup } from './config/auto-backup.js';
import { createDiary } from './history/diary.js';
import { makeReport } from './history/report.js';
import { createEditor } from './desktop/editor.js';
import { createAwake } from './desktop/awake.js';
import { createTray } from './desktop/tray.js';
import { openUrl } from './desktop/open-url.js';
import { createPcBattery } from './desktop/pc-battery.js';
import { createOpenWeb } from './desktop/open-web.js';
import { answers } from './turn/port-watch.js';
import { createRunner } from './desktop/run.js';
import { createLogbook, health } from './commands/health.js';
import { createCutOff, defaultAtWorkFile } from './turn/cut-off.js';
import { createMissed, defaultMissedFile } from './turn/missed.js';
import { projectScripts } from './config/scripts.js';
import { createTalkNames } from './handoff/names.js';
import { createCopies } from './git/copies.js';
import { createDocs } from './turn/docs.js';
import { createSend } from './desktop/send.js';
import { createSayings } from './intent/sayings.js';
import { createShortcut } from './turn/shortcut.js';
import { gh, createCi } from './git/ci.js';
import { createFiles } from './git/files.js';
import { createBranches, createOldBranches } from './git/branches.js';
import { overviewPage, overviewText, readOverview } from './git/overview.js';
import { commitAbout, commitRisk, preflight, preflightText, secretsText } from './git/preflight.js';
import { createSpent } from './claude/spent.js';
import { createPorts } from './desktop/ports.js';
import { licencesText, readLicences } from './git/licences.js';
import { midwayText, readMidway } from './git/midway.js';
import { releaseText, sinceTag } from './git/release.js';
import { checkEnv, envText } from './git/env.js';
import { checkup, checkupText } from './git/checkup.js';
import { createLogFile } from './commands/log.js';
import { againstText, readAgainst } from './git/against.js';
import { depsText, readDeps } from './git/deps.js';
import { readStashes, stashText } from './git/stash.js';
import { readRemote, remoteText } from './git/remote.js';
import { readVersions, versionsText } from './git/versions.js';
import { createTodos } from './git/todos.js';
import { writtenText, writtenToday } from './git/written.js';
import { createAllowed } from './history/allowed.js';
import { readStandup, standupText } from './history/standup.js';
import { createFileLog } from './turn/file-log.js';
import { createFindCode } from './turn/find-code.js';
import { createGithub } from './git/github.js';
import { createOpenings } from './perm/openings.js';
import { createBrief } from './turn/brief.js';
import { createBudget } from './history/budget.js';
import { createClaudeReminds } from './turn/claude-reminds.js';
import { createProgress } from './turn/progress.js';
import { createRetry } from './turn/retry.js';
import { createAutoTest } from './turn/auto-test.js';
import { hasGit, hasRemote, hasTests } from './turn/next-steps.js';
import { nextText } from './turn/what-next.js';
import { createQueue, defaultQueueFile } from './turn/queue.js';
import { createMemos } from './turn/memos.js';
import { createNudge } from './turn/nudge.js';
import { createWrongKey } from './turn/wrong-key.js';
import { createPush } from './turn/push.js';
import { createKept } from './speech/kept.js';
import { createVocabulary } from './speech/vocabulary.js';
import { suggestRules } from './perm/suggest.js';
import { shortTime } from './ui/pages.js';
import { createNotes, defaultNotesFile } from './turn/notes.js';
import { createReminders } from './turn/reminders.js';
import { createTurn } from './turn/turn.js';
import { createInbox, defaultInboxFile } from './turn/inbox.js';
import { createMenu } from './ui/menu.js';
import { createPages } from './ui/pages.js';
import { createUi } from './ui/ui.js';
import { createApi } from './web/api.js';
import { createPhone } from './web/phone.js';
import { createWebServer } from './web/server.js';

const HOUR_MS = 3_600_000;

// config: the settings (loadConfig). projects: bridge/projects.json, validated. adapters: the speech providers that have a key
// (createAdapters). openPort: opens the S3's serial port, or throws while there is none; the link tries again every second.
// The rest are for tests and the dev commands: `start` is the program that stands in for claude, `turn` overrides the turn's
// timings, `makeNonce` the link's HELLO nonce. `master` is the pairing key, `adpcm` asks for ADPCM audio (see Link).
// `home` is where `~/.claude` is looked for.
// `relayHost()` is this PC's relay host; with a key, each link that comes up compares it with walkie's (relay-match.js).
export async function startBridge({ config, projects, adapters, openPort, store, console: con = createConsole(), start, env, makeNonce, master, adpcm, retry = {}, turn: turnOptions = {}, home, quit = null, relayHost = null, history = null, phrases = null, rules = null, github: standIn = {} }) { // standIn: {run, ci}, for the demo, which has nothing on GitHub
  const link = new Link({ openPort, makeNonce, master, adpcm, ...retry });
  if (master && relayHost) watchRelayMatch({ link, relayHost, log: con.log });
  const logbook = createLogbook();
  con.tap?.(logbook.add);
  namesInText(projects.map((p) => p.name));
  const folderOf = (name) => projects.find((p) => p.name === name)?.path ?? null;
  const goneFolder = (name) => (folderOf(name) && !existsSync(folderOf(name)) ? folderOf(name) : null); // where it should be
  const risk = ({ tool, input, project, found = null }) => found ?? riskOf({ tool, input, folder: projects.find((p) => p.name === (project ?? manager?.project()))?.path ?? null });
  const approvals = createApprovals({ timeoutMs: config.claude.approvalTimeoutSec * 1000, riskOf: risk, folderOf: (project) => folderOf(project ?? manager?.project()) });
  let decide = (request) => approvals.request(request);
  const server = createPermServer({ decide: (request) => decide(request), gate: createGate({ riskOf: risk, plans: path.join(claudeHome({ home, env: env ?? process.env }), 'plans') }), progress: (text, project) => progress?.say(text, project) ?? 'Not said.', remind: (minutes, about, project, when) => claudeReminds?.(minutes, about, project, when) ?? 'Not set.', log: con.log });
  let claudeReminds = null;
  let progress = null;
  let manager = null;
  let speech = null;
  let ui = null;
  let turn = null;
  let web = null;
  let page = null;
  let device = null;
  let menu = null;
  let questions = null;
  let closing = null;
  let dropRunFile = () => {};
  let live = null;
  let reminders = null;
  let notes = null;
  let quiet = null;
  let turnChanges = null;
  let nudge = null;
  let pcPower = null;
  let push = null;
  let diary = null;
  let autoBackup = null;
  let autoTest = null;
  let awake = null;
  let openings = null;
  let queue = null;
  let again = null;
  let ci = null;
  let brief = null;
  let tray = null;
  let missed = null;
  let cutOff = null;
  let copies = null;

  // Deny what waits first, so that Claude is not left holding a request while it is ended; the link goes last, so that the
  // last frames still reach the device.
  async function close() {
    closing ??= (async () => {
      dropRunFile();
      cutOff?.close(); // before the turns are ended: those are what it is about
      live?.close();
      reminders?.close();
      notes?.close();
      nudge?.close();
      pcPower?.close();
      autoTest?.close();
      awake?.close();
      push?.close();
      diary?.close();
      autoBackup?.close();
      queue?.close();
      again?.close();
      ci?.close();
      brief?.close();
      tray?.close();
      quiet?.close();
      device?.close();
      await turn?.close();
      questions?.abortAll();
      approvals.denyAll();
      await manager?.close();
      await turnChanges?.close();
      await web?.close();
      await server.close();
      link.close();
    })();
    return closing;
  }

  try {
    const mcp = await server.start();
    const state = store ?? createStateStore({ report: con.log });
    const own = !store; // a test that brings its own store keeps the rest in memory too
    if (own && !start) {
      const file = createLogFile();
      con.tap?.(file.add);
      process.once?.('uncaughtExceptionMonitor', file.crash); // it only looks: the bridge ends as it would
    }
    setLanguage(state.pref?.('language') ?? config.language ?? 'zh');
    history ??= createHistory({ keepDays: config.history?.keepDays ?? 30, report: con.log, ...(own ? {} : { file: null }) });
    // Where what still waits for them is kept over a restart. With no days of history nothing of it goes to disk, and what an earlier setting left there goes.
    const waits = (file) => {
      if (!own) return null;
      if ((config.history?.keepDays ?? 30) > 0) return file;
      if (existsSync(file)) saveList(file, []);
      return null;
    };
    phrases ??= createPhrases({ report: con.log, ...(own ? {} : { file: null }) });
    rules ??= createRules({ broken: (why) => turn?.outside({ name: 'walkie', voice: pick('规则文件写错了，所有规则都先不用，每个请求都会问你。', 'There is a mistake in the rules file. No rule is used now, and everything is asked.'), screen: `rules.json\n${why}` }), projects, report: con.log, ...(own ? {} : { file: null }) });
    const choices = createChoices({ store: state, model: config.claude.model, models: config.claude.models });
    questions = createQuestions({ list: () => menu, turn: () => turn, hasList: () => ui.hasMenus(), history, timeoutMs: config.claude.approvalTimeoutSec * 1000, log: con.log });
    decide = createDecide({ folderOf, rules, approvals, questions, history, riskOf: risk, commitRisk: ({ tool, input, project }) => commitRisk(folderOf(project ?? manager.project()), tool, input), commitAbout: ({ tool, input, project }) => commitAbout(folderOf(project ?? manager.project()), tool, input), project: () => manager.project(), onPlan: (project) => manager.planApproved(project), log: con.log });
    const voiceTold = new Set();
    const voicePref = { get: () => state.pref?.('voice') !== false, set: (on) => (state.setPref?.('voice', on), voiceTold.forEach((fn) => fn())), onChange: (fn) => voiceTold.add(fn) };
    const talkNames = createTalkNames({ report: con.log, ...(own ? {} : { file: null }) });
    manager = createManager({ config: config.claude, projects, store: state, mcp, start, env: own ? { ...(env ?? process.env), [OWN_SESSION]: '1' } : env, log: con.log, choices, talks: (folder, options) => listTalks(projectDir(folder, home), options).map((t) => ({ ...t, title: talkNames.get(t.id) ?? t.title, named: talkNames.get(t.id) !== null })), findDesktop: (folder, exclude) => latestDesktopSession(projectDir(folder, home), { exclude }) });
    const vocabulary = createVocabulary({ report: con.log, ...(own ? {} : { file: null }) });
    const memos = createMemos({ report: con.log, ...(own ? {} : { file: null }) });
    // How long the words stay on the CONFIRM screen, where the side key still takes them back.
    const confirm = { choices: [1, 2, 4], get: () => (confirm.choices.includes(state.pref?.('confirmSec')) ? state.pref('confirmSec') : 1), set: (n) => confirm.choices.includes(n) && state.setPref?.('confirmSec', n) };
    const voices = createVoices({ config, store: state });
    speech = createSpeech({ adapters, config, projects, vocabulary, kept: createKept(), log: con.log });
    ui = createUi({ link, log: con.log, colourOf: (name) => (name ? Math.max(0, COLOURS.indexOf(choices.get(name).colour)) : 0) });
    choices.onChange((project, what) => what.includes('colour') && project === manager.project() && ui.redraw());
    quiet = createQuiet({ store: state });
    device = createDevice({ link, ui, store: state, quiet, log: con.log });
    const changes = {
      read: (project) => readChanges(folderOf(project)),
      diff: (project, file) => readDiff(folderOf(project), file),
      say: async (project) => changesText(await readChanges(folderOf(project))),
      log: (project) => readLog(folderOf(project)),
      commit: (project, hash) => readCommit(folderOf(project), hash),
      page: () => pages.openChanges(),
      logPage: () => pages.openLog(),
      sayLog: async (project) => logText(await readLog(folderOf(project)), { when: true }),
      sayCommits: (project, span) => commitsOf(folderOf(project), span),
      loose: () => looseEnds(projects.map(({ name }) => ({ name, path: folderOf(name) }))),
    };
    const editor = own && !start ? createEditor({ folderOf, changes: changes.read, editor: config.editor }) : null;
    turnChanges = own ? createTurnChanges({ manager, folderOf, log: con.log }) : null;
    const commands = createCommands({ folderOf, home });
    let pages = null;
    const undo = {
      ask(again = false) {
        const page = again ? pages?.redo() : pages?.undo();
        if (page) menu.open(() => page, { alone: true });
        return Boolean(page) && ui.hasMenus();
      },
    };
    const recall = (project) => {
      const e = history.find({ project, kind: 'reply', limit: 1 })[0];
      return e ? { voice: e.voice, screen: e.text, text: e.text } : null;
    };
    // A reminder that has just been told can come again a little later.
    const snooze = ({ about, late, project }) => {
      if (project || late || questions.current()) return;
      const again = (min) => ({ label: pick(`${min} 分钟后再提醒`, `Again in ${min} minutes`), run: () => void reminders.add(new Date(Date.now() + min * 60_000), about) });
      menu.open(() => ({ title: pick('提醒', 'Reminder'), text: about || pick('时间到了', 'Time is up'), items: [{ label: pick('知道了', 'OK'), run: () => {} }, again(10), ...(isWake(about) ? [{ label: pick('今天有什么', "What's on today"), run: () => turn.run({ intent: 'brief' }) }] : [again(60)])] }), { alone: true });
    };
    reminders = createReminders({ onDue: (r) => { turn.reminded(r); snooze(r); }, report: con.log, ...(own ? {} : { file: null }) });
    const sayings = createSayings({ report: con.log, ...(own ? {} : { file: null }) });
    queue = createQueue({ manager, file: own ? defaultQueueFile() : null, phrases: () => [...phrases.of(manager.project(), projects.map((p) => p.name)), ...sayings.list().map((s) => s.does)], send: (project, text) => turn.task(project, text, 'queue'), list: () => menu, timed: () => pages?.timed() ?? [], log: con.log });
    awake = own && !start ? createAwake({ manager, store: state, log: con.log }) : null;
    autoTest = createAutoTest({ manager, choices, scripts: (project) => projectScripts(folderOf(project)), send: (project, text) => turn.task(project, text, 'auto') });
    again = createRetry({ manager, send: (project, text) => turn.task(project, text, 'timer'), log: con.log });
    // The last things said and answered in a project, the oldest first.
    const recent = (project) => [...history.find({ project, kind: 'said', limit: 3 }), ...history.find({ project, kind: 'reply', limit: 3 })].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    // Checks that failed: Claude can be asked to look, in the project they are of.
    const ciPage = ({ project, screen }) => {
      const fix = pick('CI 没过，用 gh 看一下失败的日志，找出原因再修。', 'CI has failed. Read the failed log with gh, find the cause and fix it.');
      return () => ({ title: 'CI', text: screen, items: [{ label: pick('知道了', 'OK'), run: () => {} }, { label: pick('让 Claude 修', 'Have Claude fix it'), run: () => void queue.add(project, [fix]) }] });
    };
    const offerFix = (told) => {
      if (!questions.current()) menu.open(ciPage(told), { alone: true });
    };
    const toPc = createToPc({ manager, folderOf, log: con.log });
    const pc = createPc({
      open: (page) => (menu.open(page, { alone: true }), ui.hasMenus()),
      send: (text, files) => turn.run({ intent: 'to_claude', project: null, text, blocks: attachments(files) }),
      announce: (text) => turn.announce(text),
      log: con.log,
    });
    ci = createCi({ ...standIn.ci, folderOf, tell: (told) => { turn.outside({ name: 'CI', ...told }); if (told.state === 'failed') offerFix(told); } });
    brief = createBrief({ projects: () => projects.map((p) => p.name), active: () => manager.project(), reminders, history, changes: (name) => changes.read(name), unread: (name) => turn.inbox.has(name), ready: () => Boolean(device.state().connected) && !quiet.active(), tell: ({ voice, screen }) => turn.outside({ name: pick('早报', 'Brief'), voice, screen }), store: state });
    const docs = createDocs({ folderOf });
    const github = createGithub({ run: standIn.run, folderOf, when: shortTime, show: (text) => tellRow(text), ask: (text) => turn.run({ intent: 'to_claude', project: null, text }) });
    const files = createFiles({ folderOf });
    // What a row of a list shows: the list is there again afterwards.
    const tellRow = (text) => {
      menu.comeBack();
      turn.reread({ screen: text });
    };
    const spent = createSpent({ manager, approvals });
    const ports = createPorts({ say: (sentence) => (menu.comeBack(), turn.example(sentence)) });
    pcPower = createPcBattery({ manager, tell: (text) => turn?.outside({ name: 'walkie', voice: text, screen: text }), ...(own && !start ? {} : { read: async () => null }) });
    const lookOver = (project) => checkup(folderOf(project), { tests: manager.tests(project), scripts: projectScripts(folderOf(project)) });
    turn = createTurn({ store: state, inbox: createInbox({ file: waits(defaultInboxFile()), report: con.log }), marks: turnChanges && { make: () => pages.makeMark(), page: () => (turnChanges.marks(manager.project()).length ? pages.marks : null), none: () => pages.noMarks() }, openChanged: editor?.openChanged, allowed: createAllowed({ history, when: shortTime, tell: tellRow }), written: async () => writtenText(await writtenToday(projects)), findCode: createFindCode({ folderOf, files, tell: tellRow }), fileLog: createFileLog({ changes, files, ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), openHere: editor ? (project, file, line) => editor.openOne(project, file, line) : null, tell: tellRow, when: (at) => shortTime(at) }), overview: async (project) => {
        const o = await readOverview(folderOf(project));
        const made = await readManifest(folderOf(project));
        const tag = await sinceTag(folderOf(project)).catch(() => null);
        const uses = usesText(made, { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }) }).page;
        return { ...overviewText(project, o), page: overviewPage(project, o, { uses, version: made.version || made.parts.length || tag?.tag ? versionText(made, tag).voice : '', read: (file) => files.read(project, file), tell: tellRow }) };
      }, spent, pcPower, goingOut: ({ tell, lock }) => leaving({ watch: device.state(), paired: Boolean(master), relay: Boolean(master && relayHost?.()), busy: manager.overview().filter((p) => p.busy).map((p) => p.name), awake, store: state, tell, lock }), anyKeys: (project) => secretsText(folderOf(project), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow }), cameBack: () => backAgain({ awake, store: state }), rules, awake: () => awake, claudeList: () => pages.todo(), ownVersion: async (project) => versionText(await readManifest(folderOf(project)), await sinceTag(folderOf(project)).catch(() => null)), uses: async (project) => usesText(await readManifest(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }) }), wrongKey: () => wrongKey(), ports, release: async (project) => releaseText(await sinceTag(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow }), oldBranches: createOldBranches({ folderOf, ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow }), env: async (project) => envText(await checkEnv(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow }), checkup: async (project) => checkupText(await lookOver(project), { open: (say) => (menu.comeBack(), turn.example(say)), tell: tellRow }), openWeb: createOpenWeb({ folderOf, openUrl: own && !start ? openUrl : null, page: () => page?.url ?? null, gh: (folder, args) => gh(folder, args, execFile), answers }), versions: async (project) => versionsText(await readVersions(folderOf(project)), { tell: tellRow }), midway: async (project) => midwayText(await readMidway(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow }), licences: async (project) => licencesText(await readLicences(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow }), remoteNews: async (project) => remoteText(await readRemote(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow, commit: async (hash) => commitText(await readCommit(folderOf(project), hash)) }), stashes: async (project) => stashText(await readStashes(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }) }), checks: () => health({ device }), voices, aboutIt: (project) => aboutProject(folderOf(project), { name: project, readme: () => docs.byName(project, 'README'), aloud: (text) => turn.readAloud(text), ask: (text) => turn.run({ intent: 'to_claude', project: null, text }) }), night: async () => {
        const names = projects.map((p) => p.name);
        const files = await Promise.all(names.map(async (name) => (await changes.read(name).catch(() => null))?.files?.length ?? 0));
        const hours = quiet.get();
        return goodNight({ wake: brief.get() || (hours.on ? hours.to : '8:00'), reminders: reminders.list(), busy: manager.overview().filter((p) => p.busy).map((p) => p.name), dirty: names.filter((_, i) => files[i]), waiting: queue.list().length });
      }, against: async (project) => againstText(await readAgainst(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow }), deps: async (project) => depsText(await readDeps(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow }), standup: async () => standupText(await readStandup({ projects, reminders: reminders.list() })), ready: async (project) => preflightText(await preflight(folderOf(project)), { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), tell: tellRow, say: (sentence) => (menu.comeBack(), turn.example(sentence)) }), todos: createTodos({ folderOf, ask: (text) => turn.run({ intent: 'to_claude', project: null, text }) }), branches: createBranches({ folderOf, when: shortTime, say: (sentence) => (menu.comeBack(), turn.example(sentence)), ask: (text) => turn.run({ intent: 'to_claude', project: null, text }) }), pushable: (project) => hasRemote(folderOf(project)), inGit: (project) => hasGit(folderOf(project)), goneFolder, holdTake: (pcm) => Boolean(notes?.hold(pcm)), toPc: own && !start ? toPc : null, words: { list: vocabulary.list, set: vocabulary.set }, learn: ({ heard, meant }) => vocabulary.set([...vocabulary.list().filter((l) => l !== `${heard} => ${meant}`), `${heard} => ${meant}`]), scripts: (project) => projectScripts(folderOf(project)), openings: () => openings, github, help: () => pages.help(), helpAbout: (words) => pages.helpAbout(words), named: (key) => pages.listOf(key), comeBack: () => menu.comeBack(), waiting: () => pages.waiting(), whatNext: async (project) => nextText({
      busy: manager.overview().some((p) => p.name === project && p.busy),
      changes: await readChanges(folderOf(project)),
      tests: manager.tests(project),
      todo: manager.overview().find((p) => p.name === project)?.todo ?? null,
      memos: memos.list().filter((m) => m.project === project),
      canTest: hasTests(projectScripts(folderOf(project))),
      canPush: hasRemote(folderOf(project)),
    }, { ask: (text) => turn.run({ intent: 'to_claude', project: null, text }), say: (sentence) => (menu.comeBack(), turn.example(sentence)) }), canList: () => ui.hasMenus() || !device.state().connected, ciPage, reminderList: (on, ids) => pages.reminderList(on, ids), showPhone: own ? () => pages.showPhone() : null, toPhone: (project, text) => push.answer(project, text), toFile: (answer) => diary.keep(answer), rowNamed: (said, how) => menu?.named(said, how) ?? null, sayings, docs, choices, copies: () => copies, alsoCalled: own ? (name, also) => { renameProject({ name, aliases: [...new Set([...(projects.find((p) => p.name === name)?.aliases ?? []), also])].slice(-12), file: live.file }); live.look(); } : null, nameTalk: (name) => { const id = state.sessionId(manager.project()); if (id) talkNames.set(id, name); return Boolean(id); }, missed: () => missed, projects: () => projects, pace: (step) => voices.pace(step), history, keepPhrase: (text) => phrases.add(text), openList: (page) => menu.open(page, { answer: true }), closeList: () => menu.close(), clock: shortTime, voiceOf: () => choices.get(manager.project()).voice, ci, pc, brief, queue, retry: again, recent, link, speech, manager, approvals, ui, device, voicePref, quiet, recall, changes, undo, reminders, today: () => history.today(), digest: (days) => digest(history, days), memos, confirmMs: () => confirm.get() * 1000, questions, log: con.log, ...turnOptions });
    createRunner({ run: config.run, manager, approvals, questions, log: con.log });
    nudge = createNudge({ manager, approvals, list: () => menu, turn: () => turn, store: state, waiting: () => Boolean(approvals.current() || questions.current()) });
    claudeReminds = createClaudeReminds({ manager, reminders, tell: (text) => turn.nudge(text) });
    progress = createProgress({ manager, turn: () => turn, store: state, history });
    recordHistory({ history, manager, approvals, turn });
    const budget = createBudget({ history, store: state, tell: (text) => turn.outside({ name: 'Claude', voice: text, screen: text }) });
    manager.on('reply', () => budget.look()); // the history has it by now
    const phone = createPhone({ port: config.web.phonePort, on: config.web.phone, canType: config.web.phoneCanType, store: state, log: con.log });
    notes = createNotes({ file: waits(defaultNotesFile()), link, device, speech, turn: () => turn, list: () => menu, project: () => manager.project(), memos, free: () => turn.free() && !questions.current() && !approvals.current(), log: con.log });
    cutOff = createCutOff({
      file: own ? defaultAtWorkFile() : null,
      manager,
      device,
      list: () => menu,
      said: (project) => (history.find({ project, kind: 'said', limit: 1 })[0]?.text ?? '').replace(/\s+/g, ' ').slice(0, 120),
      send: (project, text) => turn.task(project, text, 'list'),
      announce: (text) => turn.announce(text),
      clock: shortTime,
      free: () => turn.free() && !questions.current() && !approvals.current(),
      log: con.log,
    });
    missed = createMissed({ file: waits(defaultMissedFile()), log: con.log, approvals, manager, send: (project, text) => turn.task(project, text, 'key'), announce: (text) => turn.announce(text), clock: shortTime, onChange: () => turn.refreshNote() });
    const wrongKey = createWrongKey({ approvals, manager, send: (project, text) => turn.task(project, text, 'key'), stop: (project) => manager.stop(project) });
    const shortcut = createShortcut({ store: state, manager, phrases: () => phrases.of(manager.project(), projects.map((p) => p.name)), turn: () => turn });
    ui.on('shortcut', () => void Promise.resolve().then(() => shortcut.press()).catch((err) => con.log(`[shortcut] ${err.message}`)));
    copies = own ? createCopies({ projects, manager, leave: (name) => manager.leave(name), onChange: () => live?.changed(), report: con.log }) : null;
    pages = createPages({ goneFolder, manager, turn, history, phrases, voicePref, rules, phone: own ? phone : null, ui, choices, changes, turnChanges, commands, reminders, docs, openPage: (page, options) => menu.open(page, options), comeBack: () => menu.comeBack(), scripts: (project) => projectScripts(folderOf(project)), quiet, confirm, extra: [questions.row, missed.row, ...(copies ? [copies.row({ menu: () => menu, announce: (text) => turn.announce(text), go: (project) => turn.run({ intent: 'switch_project', project, text: null }) })] : []), cutOff.row, notes.row, notes.heldRow, queue.row], notes: () => memos.rows({ send: (text) => turn.run({ intent: 'to_claude', project: null, text }), project: () => manager.project(), clock: shortTime }) });
    menu = createMenu({ ui, home: pages.home, replies: pages.replies, log: con.log, fail: (why) => turn.failed(why) });
    const sessionFile = (name, id) => path.join(projectDir(folderOf(name), home), `${id}.jsonl`);
    const desktop = config.desktop ? createDesktop({ config: config.desktop, turn, approvals, questions, history, log: con.log }) : null;
    live = own ? createLiveProjects({ broken: (why) => turn.outside({ name: 'walkie', voice: pick('项目列表 projects.json 写错了，先按原来的用。', 'There is a mistake in projects.json. The projects stay as they were.'), screen: `projects.json\n${why}` }), projects, active: () => manager.project(), extra: () => copies.projects(), log: con.log }) : null;
    const net = createNet({ link, sealed: Boolean(master) });
    // Reminders or settings that could not be read are told on the watch, once: with autostart nobody sees the console.
    onUnsaved((text) => turn.outside({ name: 'walkie', voice: text, screen: text }));
    const toldDamaged = new Set();
    link.on('hello', () => {
      const names = damagedFiles().filter((n) => !toldDamaged.has(n));
      if (!names.length) return;
      for (const n of names) toldDamaged.add(n);
      turn.outside({ name: 'walkie', voice: damagedText(names), screen: damagedText(names) });
    });
    push = createPush({ manager, approvals, questions, store: state, connected: () => device.state().connected, quiet: () => quiet.active(), log: con.log });
    const steps = own
      ? createFirstSteps({
          store: state,
          happened: {
            watch: () => Boolean(device.state().connected),
            say: () => history.find({ kind: 'said', limit: 1 }).length > 0,
            approve: () => history.find({ kind: 'approval', limit: 1 }).length > 0,
            hooks: () => hooksInstalled(),
            anywhere: () => Boolean(master && relayHost?.()),
          },
        })
      : null;
    autoBackup = own ? createAutoBackup({ collect, log: con.log }) : null;
    autoBackup?.look();
    openings = createOpenings({ rules, phone: own ? phone : null, push, sealed: Boolean(master), relay: () => (master ? relayHost?.() : null) ?? null, hooks: () => own && hooksInstalled(), log: con.log });
    diary = createDiary({ history, store: state, log: con.log });
    diary.look();
    const api = createApi({ cutOff, awake, editor, toPc: own && !start ? toPc : null, openings, snap: () => takeSnap(link), github, files, overview: async (project) => {
      const o = await readOverview(folderOf(project));
      const made = await readManifest(folderOf(project));
      const tag = await sinceTag(folderOf(project)).catch(() => null);
      return o && { ...o, version: made.version || made.parts.length || tag?.tag ? versionText(made, tag).voice : '', uses: made.uses.slice(0, 200) };
    }, against: (project) => readAgainst(folderOf(project)), remote: (project) => readRemote(folderOf(project)), midway: (project) => readMidway(folderOf(project)), ports, spent, checkup: lookOver, preflight: (project) => preflight(folderOf(project)), readTalk: (project, id) => readTalk(projectDir(folderOf(project), home), id ?? state.sessionId(project)), diary, steps, push, docs, manager, turn, approvals, questions, history, phrases, rules, device, phone, voicePref, desktop, choices, changes, voices, live, net, reminders, notes, quiet, turnChanges, commands, vocabulary, memos, nudge, confirm, progress, budget, speech, ci, brief, shortcut, projectList: () => projects, sayings, sends: createSend({ manager, projects: () => projects, task: (project, text, blocks) => turn.task(project, text, 'terminal', blocks) }), missed, copies, talkNames, tray: { able: () => Boolean(tray?.able), get: () => Boolean(tray?.get()), set: (on) => tray?.set(on) }, logbook, health: () => health({ device }), reportNow: (days) => makeReport({ history, projects, days }), exportNow: (_, html = false) => { const id = state.sessionId(manager.project()); if (!id) throw new Error(pick('这个项目还没有对话', 'this project has no conversation yet')); return (html ? exportHtml : exportTalk)(readFileSync(sessionFile(manager.project(), id), 'utf8'), manager.project()); }, queue, counts: () => approvalCounts(history), suggest: () => suggestRules({ entries: history.find({ kind: 'approval', limit: 2000 }), projects, ...rules.all() }), searchTalks: (project, query) => searchTalks(projectDir(folderOf(project), home), query) });
    web = createWebServer({
      port: config.web.port,
      api,
      phone: own ? phone : null,
      log: con.log,
      // The page follows the active project's current session, whichever it is now.
      current: () => {
        const project = manager.project();
        const session = state.sessionId(project);
        return { project, session, file: session ? sessionFile(project, session) : null };
      },
      transcript: () => {
        const project = manager.project();
        const handoff = state.handoff(project);
        if (!handoff) return { ok: false, reason: pick('这个项目还没有从电脑接过对话', 'Nothing has been picked up from the PC in this project') };
        return readTranscript(sessionFile(project, handoff.session), handoff.since);
      },
    });
    // The page only reads: a bridge without it still serves the watch, so its failure is printed and nothing more.
    try {
      page = await web.start();
      con.log(`[web] the conversation page is at ${page.url}`);
      if (own) dropRunFile = writeRunFile({ port: page.port, token: page.hookToken });
    } catch (err) {
      con.log(`[web] no conversation page: ${err.message}`);
    }
    // What the watch rings for by itself when the PC is not there. What Claude is to do cannot be done without the PC.
    const giveAlarms = () => device.alarms(reminders.list().filter((r) => !r.project && Date.parse(r.at) > Date.now()).slice(0, 8).map((r) => ({ at: Date.parse(r.at), text: r.about || pick('提醒', 'Reminder') })));
    reminders.onChange(giveAlarms);
    giveAlarms();
    approvals.on('show', () => device.askLeft(approvals.leftMs()));
    let drawn = ''; // the list as the S3 was last told
    const drawList = (todo) => {
      const key = `${todo?.done}/${todo?.total}`;
      if (key !== drawn) device.progress(todo);
      drawn = key;
    };
    manager.on('working', (p) => p.project === manager.project() && drawList(p.todo));
    manager.on('idle', (p) => p.project === manager.project() && (drawn = ''));
    manager.on('project', () => drawList(manager.overview().find((p) => p.active)?.todo ?? null));
    const waitsFor = (a, q) => (a ? { id: `a${a.id}`, title: pick('手表上有一个请求等你回答', 'A request waits on the walkie'), text: `${a.tool}: ${a.preview}` } : q ? { id: `q${q.id}`, title: pick('Claude 有问题问你', 'Claude has a question'), text: q.questions?.[0]?.question ?? q.project ?? '?' } : null);
    if (own) {
      tray = createTray({
        store: state,
        log: con.log,
        look: () => {
          const here = manager.overview().find((p) => p.active);
          return { connected: device.state().connected, project: manager.project(), busy: Boolean(here?.busy), waits: waitsFor(approvals.current(), questions.current()), aloud: voicePref.get(), projects: manager.overview().map((p) => ({ name: p.name, busy: p.busy, unread: turn.inbox.has(p.name) })), quietUntil: quiet.ends() ? shortTime(quiet.ends()) : null, pending: pages?.waiting().items.length ?? 0 };
        },
        watch: (fn) => {
          for (const name of ['working', 'idle', 'project', 'reply']) manager.on(name, () => setImmediate(fn));
          for (const x of [approvals, questions]) for (const name of ['show', 'clear']) x.on(name, () => setImmediate(fn));
          for (const name of ['hello', 'down']) link.on(name, () => setImmediate(fn));
          voicePref.onChange?.(fn);
          quiet.onChange(fn);
        },
        act: { open: () => page && openUrl(page.url), voice: () => voicePref.set(!voicePref.get()), quit: () => quit?.(), go: (name) => name !== manager.project() && turn.run({ intent: 'switch_project', project: name }, 'terminal'), quiet: () => quiet.until(quiet.ends() ? null : new Date(Date.now() + HOUR_MS)) },
      });
    }
    con.attach({ manager, approvals, link });
    turn.on('heard', con.heard);
    await link.start();
    manager.start();
    reminders.start();
    offerContinue({ manager, reminders, list: () => menu });
  } catch (err) {
    await close();
    throw err;
  }
  return { link, manager, approvals, questions, speech, ui, turn, device, menu, history, phrases, rules, web: page, console: con, close };
}
