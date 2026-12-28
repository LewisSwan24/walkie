// The session manager (spec 6.4): the claude processes, one to a project, kept alive between messages and started again with
// --resume when they have to be. What they say goes to the active project; the others work on in the background, up to
// config.maxSessions processes together (1, or no such setting: a switch ends the one that was running). It turns what the process prints into what the rest of walkie says or
// shows, and does nothing else: the approvals sit between the permission server and the device, not here.
//
// Events (`on(name, fn)`; every payload names its project, or is about the active one):
//   working {project, tool, summary, startedAt}      a turn began (tool null) or Claude began using a tool
//   command {project, summary}, command-end {project}  a command in a terminal has been called, and has answered (or the next tool was called)
//   reply   {project, kind, voice, screen, text, tagged, turns, ms, costUsd}   what Claude answered; kind 'reply' or 'compact'; costUsd is what that turn cost
//   idle    {project}                                the turn is over however it ended: every run of `working` ends in one
//   notice  {kind, text}                             news that is not a failure
//   limits  [{id, name, percent, resets}]           how much of the subscription is used; warning {text} when a mark was passed
//   failure {kind, message}                          something they have to do at the PC, or try again later
//   project {name}                                   the active project changed
// An event about a project that is not the active one also has {background: true} and its project.
// The failure event is not called "error": an EventEmitter throws when it emits 'error' and nobody listens.
import { EventEmitter } from 'node:events';
import { statSync } from 'node:fs';
import path from 'node:path';
import { findProject } from '../config/projects.js';
import { amid, pick, spaced, strings } from '../i18n.js';
import { latestDesktopSession, projectDir } from '../handoff/find.js';
import { listTalks } from '../handoff/list.js';
import { classifyFailure, MESSAGES } from './errors.js';
import { createLimits } from './limits.js';
import { ASKING_MODES, claudeArgs, spawnClaude } from './process.js';
import { theirSettings } from './their-settings.js';
import { statusText, toolSummary } from './status.js';
import { interpret } from './stream.js';
import { createTestWatch } from './tests.js';
import { createTodo } from './todo.js';
import { extractVoice, maxVoice } from './voice.js';

export const SAY = strings({
  stopped: ['已停止。', 'Stopped.'],
  nothingToStop: ['现在没有在做事。', 'Nothing is running right now.'],
  newSession: ['好的，开了新的对话。', 'OK, a new conversation.'],
  noProject: ['没有这个项目。', 'There is no such project.'],
  sameProject: [(name) => `已经在${amid(name)}了。`, (name) => `Already in ${name}.`],
  switched: [(name) => `切到${amid(name)}了。`, (name) => `Switched to ${name}.`],
  pickedUp: ['接上了电脑上的对话。', 'Picked up the conversation from the PC.'],
  carriedOn: ['接着这段对话聊。', 'Carrying on with this conversation.'],
  noOther: ['这个项目没有别的对话可以回去。', 'There is no earlier conversation in this project.'],
  nothingToBranch: ['这个项目还没有对话，直接说就好。', 'There is no conversation here yet. Just talk.'],
  branchBusy: ['等 Claude 做完这件，再分一段出来。', 'Wait until Claude has finished, then branch off.'],
  branched: ['好，从这里分出一段新的对话，原来那段不会变。说“回到上一段对话”就能回去。', 'OK, a copy goes on from here and the first one stays as it is. Say “previous conversation” to go back.'],
  noTalk: ['找不到那段对话了。', 'That conversation is gone.'],
  planOn: ['好，先出计划，你同意了再动手。', 'OK, a plan first. Nothing changes until you agree to it.'],
  planOff: ['好，不用先出计划了。', 'OK, no plan first.'],
  noDesktop: ['电脑上没有这个项目的对话。', 'The PC has no conversation in this project.'],
  desktopBusy: ['电脑那边还在忙，等它说完再接。', 'The PC is still busy with it. Try again when it has finished.'],
  compacted: ['压缩完了。', 'Compacted.'],
  compactedBy: [(percent) => `压缩完了，上下文少了 ${percent}%。`, (percent) => `Compacted. The context is ${percent}% smaller.`],
  allBusy: [(names) => `${spaced(names)}都在忙，先停一个，或者等一个做完。`, (names) => `${names} are all busy. Stop one, or wait for one to finish.`],
  othersBusy: [(names) => `后台的${amid(names)}在忙。`, (names) => `In the background, ${names} ${names.includes(',') ? 'are' : 'is'} busy.`],
  noFolder: [(name) => `找不到项目的文件夹：${name}`, (name) => `The folder of ${name} is missing.`],
});

export const NOTICE = strings({
  exitedBusy: ['Claude 意外退出了，刚才的事没做完，再说一句就会接着做。', 'Claude quit before it was done. Say something and it will carry on.'],
  exitedIdle: ['Claude 退出了，再说话会自动接上。', 'Claude quit. It will start again when you speak.'],
  mcp: ['审批通道没连上，Claude 要做的事都会被拒绝。', 'The approval channel is not connected, so everything Claude asks for will be denied.'],
  untrusted: ['这个项目自带的 Claude 设置还没有人信任过，设置和 CLAUDE.md 都先不用。要用的话，在电脑上进这个文件夹运行一次 claude。', 'Nobody has trusted the Claude settings this project brings, so they and its CLAUDE.md are left out. To use them, run claude once in that folder at the PC.'],
  notReceived: ['Claude 没有收到这句话，再说一遍。', 'Claude did not get that. Say it again.'],
  branchFailed: ['没能分出新的对话，还在原来那段里。', 'The conversation could not be branched. This is still the first one.'],
  forkFailed: ['没接上电脑上的对话，还在手表原来的对话里。', 'The PC conversation could not be picked up. This is still the one from the walkie.'],
});

export const CONTINUE_TEXT = '继续';
export const continueText = () => pick(CONTINUE_TEXT, 'Continue');
export const COMPACT_TEXT = '/compact';
const MISSING_SESSION = /no conversation found/i;
const MAX_JUNK_LOG = 200;

function folderExists(folder) {
  try {
    return statSync(folder).isDirectory();
  } catch {
    return false;
  }
}

// config: the `claude` section of config.json. projects: bridge/projects.json, validated. store: the state store.
// mcp: {url, token} of the permission server. `start` is spawnClaude, or a stand-in for tests. `findDesktop(folder, exclude)`
// is how a pickup finds the PC's conversation (handoff/find.js).
export function createManager({ config, projects, store, mcp, start = spawnClaude, env = process.env, log = () => {}, now = () => Date.now(), isDir = folderExists, choices = null, limits = createLimits(), talks = (folder, options) => listTalks(projectDir(folder), options), findDesktop = (folder, exclude) => latestDesktopSession(projectDir(folder), { exclude }) }) {
  const events = new EventEmitter();
  events.setMaxListeners(40); // each part of walkie listens for itself
  const live = new Set(); // every process started and not yet seen to exit, so that close() can end them all
  const toldUntrusted = new Set(); // the projects whose own settings are left out, told once
  const turns = new Map(); // project -> turns answered since this bridge started
  const steps = new Map(); // project -> what Claude did in its latest turn: [{id, tool, summary, at, ms?, failed?}], ms once it has answered
  const turnTimes = new Map(); // project -> its latest turn: {from, to}, to null while it runs
  const lastMs = new Map(); // project -> how long its last turn took
  const pending = new Map(); // project -> {from, since}: a pickup whose fork claude has not started yet
  let active = projects.find((p) => p.name === store.project())?.name ?? projects[0].name;
  const most = Math.max(1, config.maxSessions ?? 1); // processes at once
  const running = new Map(); // project -> the session whose events count
  const current = () => running.get(active) ?? null; // null when no process is running for the active project
  let clock = 0; // counts uses, to tell which session has waited longest
  let closed = false;

  const emit = (name, payload) => {
    if (closed) return;
    try {
      events.emit(name, payload);
    } catch (err) {
      log(`claude: a listener of ${name} threw: ${err.message}`); // a broken screen must not break the session
    }
  };

  // An event about `project`: one in the background says which project it is.
  const about = (project, payload) => (project === active ? payload : { ...payload, project, background: true });

  // Makes room for one more process: the background one that has been idle longest is closed. False when they are all busy.
  function makeRoom() {
    if (running.size < most) return true;
    const idle = [...running.values()].filter((s) => !s.busy && s.project !== active).sort((a, b) => a.used - b.used)[0];
    if (!idle) return false;
    log(`claude: closing ${idle.project} to make room`);
    release(idle);
    idle.proc.closeInput();
    return true;
  }

  // ---- one process

  // Starts a process for `project`, resuming the session the store knows. Null when that cannot be done.
  function spawn(project, { resume = store.sessionId(project) } = {}) {
    const folder = projects.find((p) => p.name === project)?.path;
    if (!folder || !isDir(folder)) {
      emit('failure', about(project, { kind: 'cwd', message: SAY.noFolder(project) }));
      return null;
    }
    if (!running.has(project) && !makeRoom()) {
      emit('failure', about(project, { kind: 'all-busy', message: SAY.allBusy([...running.keys()].join(pick('、', ', '))) }));
      return null;
    }
    const fork = pending.get(project) ?? null;
    if (fork) resume = fork.from; // the PC's conversation, copied into a session of the watch's own
    const session = { project, proc: null, resumed: Boolean(resume), fork, gone: false, busy: false, tool: null, startedAt: 0, sent: [], idle: null, apiError: null, compacted: null, warnedMcp: false, totalUsd: 0, used: ++clock, todo: createTodo() };
    const { untrusted, hooksOff } = theirSettings(folder, env ?? process.env);
    if (untrusted && !toldUntrusted.has(project)) {
      toldUntrusted.add(project);
      emit('warning', { text: `${project}: ${NOTICE.untrusted}` });
    }
    log(`claude: starting ${project}${fork ? ` and forking ${resume.slice(0, 8)}${fork.own ? '' : ' from the PC'}` : resume ? ` and resuming ${resume.slice(0, 8)}` : ''}`);
    try {
      session.proc = start(
        { command: config.command, args: claudeArgs({ model: config.model, ...choices?.get(project), mcpUrl: most > 1 ? `${mcp.url}/${encodeURIComponent(project)}` : mcp.url, mcpToken: mcp.token, resume, fork: Boolean(fork), untrusted, hooksOff }), cwd: folder, env },
        { onEvent: (raw) => onEvent(session, raw), onJunk: (line) => log(`claude: ${line.slice(0, MAX_JUNK_LOG)}`), onExit: (info) => onExit(session, info) },
      );
    } catch (err) {
      emit('failure', about(project, classifyFailure({ code: err.code, text: String(err.message) })));
      return null;
    }
    live.add(session);
    running.set(project, session);
    armIdle(session);
    return session;
  }

  // The session no longer counts: nothing it prints is acted on, and it is not the current one.
  function release(session) {
    session.gone = true;
    clearTimeout(session.idle);
    if (running.get(session.project) === session) running.delete(session.project);
  }

  // Ends a process for good (its session id stays in the store, so that the next message resumes it).
  function end(session) {
    release(session);
    if (session.busy) emit('idle', about(session.project, { project: session.project }));
    return session.proc.kill();
  }

  function armIdle(session) {
    clearTimeout(session.idle);
    const minutes = session.project === active ? config.idleMinutes : Math.min(config.idleMinutes, config.backgroundIdleMinutes ?? config.idleMinutes);
    session.idle = setTimeout(() => {
      log(`claude: ${session.project} idle for ${minutes} minutes, closing its input`);
      release(session);
      session.proc.closeInput(); // it finishes and exits with 0; the next message starts it again
    }, minutes * 60_000);
    session.idle.unref?.(); // an idle timer is no reason for the bridge to stay alive
  }

  const tests = new Map(); // project -> what its last test run printed (tests.js)
  function testsOf(project) {
    if (!tests.has(project)) tests.set(project, createTestWatch({ now }));
    return tests.get(project);
  }

  function beginTurn(session) {
    if (session.busy) return;
    session.busy = true;
    session.startedAt = now();
    session.said = '';
    steps.set(session.project, []);
    turnTimes.set(session.project, { from: session.startedAt, to: null });
    session.todo.turn();
    testsOf(session.project).turn();
    clearTimeout(session.idle);
    emit('working', about(session.project, { project: session.project, tool: null, summary: '', startedAt: session.startedAt, todo: session.todo.view() }));
  }

  function endTurn(session) {
    const time = turnTimes.get(session.project);
    if (time && time.to === null) time.to = now();
    session.busy = false;
    session.tool = null;
    session.sent = [];
    session.compacted = null;
    session.apiError = null;
    armIdle(session);
  }

  function sendTo(session, text, blocks = []) {
    if (!session.proc.send(text, blocks)) return false;
    session.sent.push({ text, blocks });
    session.used = ++clock;
    return true;
  }

  // The choices of a project have changed: its process is started again with them, when it has nothing to do. The conversation goes on.
  function renew(session) {
    if (session.busy) {
      session.stale = true;
      return;
    }
    log(`claude: starting ${session.project} again for its new settings`);
    release(session);
    session.proc.closeInput();
    if (config.prewarm && session.project === active) spawn(active);
  }
  // The voice, the colour and whether tests follow a change are walkie's own business.
  choices?.onChange((project, what = []) => !what.every((x) => x === 'voice' || x === 'colour' || x === 'check' || x === 'calm') && running.has(project) && renew(running.get(project)));

  // ---- what the process says

  function onEvent(session, raw) {
    if (session.gone) return;
    for (const ev of interpret(raw)) {
      if (ev.kind === 'init') onInit(session, ev);
      else if (ev.kind === 'tool') onTool(session, ev);
      else if (ev.kind === 'text') session.said = ev.text;
      else if (ev.kind === 'output') {
        testsOf(session.project).output(ev);
        const step = steps.get(session.project)?.findLast((s) => s.id === ev.callId);
        if (step) Object.assign(step, { ms: now() - step.at, failed: ev.failed });
        if (session.command === ev.callId) endCommand(session);
      }
      else if (ev.kind === 'numbered') session.todo.numbered(ev.callId, ev.number);
      else if (ev.kind === 'api-error') session.apiError = { code: ev.code, text: ev.text };
      else if (ev.kind === 'limits') {
        const warning = limits.take(ev.info);
        emit('limits', limits.all());
        if (warning) emit('warning', { text: warning });
      } else if (ev.kind === 'compacted') {
        session.compacted = ev;
        if (ev.postTokens) holds(session, { tokens: ev.postTokens });
      } else if (ev.kind === 'context') holds(session, { tokens: ev.tokens });
      else if (ev.kind === 'result') onResult(session, ev);
    }
  }

  // How full the conversation is, and the room there is: {id, tokens, window}, for the conversation with that id.
  const contexts = new Map();
  function holds({ project }, more) {
    const id = store.sessionId(project);
    const was = contexts.get(project);
    contexts.set(project, { window: null, ...(was?.id === id ? was : {}), id, ...more });
  }
  function fullness(project) {
    const c = contexts.get(project);
    if (!c?.tokens || c.id !== store.sessionId(project)) return null;
    return { tokens: c.tokens, percent: c.window ? Math.min(100, Math.round((c.tokens / c.window) * 100)) : null };
  }

  // claude prints `init` at the start of every turn, so it is also how a turn nobody asked for in this process is noticed.
  function onInit(session, ev) {
    // It would do things without asking: ended before it has read a word of the request.
    if (ev.mode && !ASKING_MODES.has(ev.mode)) {
      log(`claude: ${session.project} started in the mode ${ev.mode}, which does not ask; stopped`);
      release(session);
      void session.proc.kill();
      emit('failure', about(session.project, { kind: 'unasked', message: MESSAGES.unasked }));
      emit('idle', about(session.project, { project: session.project }));
      return;
    }
    session.model = ev.model;
    if (session.fork && pending.get(session.project) === session.fork) {
      pending.delete(session.project); // the fork exists now: its id is the session from here on
      if (!session.fork.own) store.setHandoff(session.project, { from: session.fork.from, session: ev.sessionId, since: session.fork.since });
    }
    store.setSession(session.project, ev.sessionId); // the store keeps only what looks like a session id
    if (ev.walkie !== 'connected' && !session.warnedMcp) {
      session.warnedMcp = true;
      emit('notice', about(session.project, { kind: 'mcp', text: NOTICE.mcp }));
    }
    beginTurn(session);
  }

  function endCommand(session) {
    if (!session.command) return;
    session.command = null;
    emit('command-end', about(session.project, { project: session.project }));
  }

  // The file a tool was given, as a path in the project; '' for one outside it, or for none.
  function fileOf(project, input) {
    const file = input?.file_path;
    const folder = projects.find((p) => p.name === project)?.path;
    if (typeof file !== 'string' || !folder) return '';
    const inside = path.relative(folder, path.resolve(folder, file));
    return !inside || inside.startsWith('..') || path.isAbsolute(inside) ? '' : inside.replaceAll('\\', '/');
  }

  function onTool(session, ev) {
    beginTurn(session);
    session.todo.call(ev);
    testsOf(session.project).tool(ev);
    session.tool = { name: ev.name, summary: toolSummary(ev.name, ev.input) };
    endCommand(session);
    if ((ev.name === 'Bash' || ev.name === 'PowerShell') && !ev.input?.run_in_background) {
      session.command = ev.id;
      emit('command', about(session.project, { project: session.project, summary: session.tool.summary }));
    }
    const done = steps.get(session.project);
    done.push({ id: ev.id, tool: ev.name, summary: session.tool.summary, file: fileOf(session.project, ev.input), at: now(), ...(typeof ev.input?.command === 'string' && { command: ev.input.command.slice(0, 2000) }) });
    if (done.length > 200) done.shift();
    emit('working', about(session.project, { project: session.project, tool: session.tool.name, summary: session.tool.summary, startedAt: session.startedAt, todo: session.todo.view() }));
  }

  function compactSpeech(c) {
    if (!(c.preTokens > 0) || c.postTokens > c.preTokens) return SAY.compacted;
    return SAY.compactedBy(Math.round((1 - c.postTokens / c.preTokens) * 100));
  }

  function onResult(session, ev) {
    const { project } = session;
    if (!ev.ok && session.resumed && MISSING_SESSION.test([ev.text, ...ev.errors].join('\n'))) return replay(session);
    const { apiError, compacted } = session;
    if (ev.windows?.[session.model]) holds(session, { window: ev.windows[session.model] });
    const costUsd = Math.max(0, ev.costUsd - session.totalUsd); // claude's total_cost_usd is the process's running total, not the turn's
    session.totalUsd = Math.max(session.totalUsd, ev.costUsd);
    endTurn(session);
    if (!ev.ok) {
      emit('failure', about(project, classifyFailure({ code: apiError?.code, status: ev.apiStatus, text: ev.text || apiError?.text, errors: ev.errors, stderr: session.proc.stderrTail() })));
    } else if (compacted?.trigger === 'manual') {
      const spoken = compactSpeech(compacted);
      emit('reply', about(project, { project, kind: 'compact', voice: spoken, screen: spoken, text: '', tagged: false, turns: turns.get(project) ?? 0, ms: ev.durationMs, costUsd }));
    } else {
      const done = (turns.get(project) ?? 0) + 1;
      turns.set(project, done);
      lastMs.set(project, ev.durationMs);
      log(`claude: ${project} turn ${done} took ${ev.durationMs} ms, ${costUsd.toFixed(3)} USD`);
      emit('reply', about(project, { project, kind: 'reply', ...extractVoice(ev.text, { max: maxVoice(choices?.get(project).talk) }), text: ev.text, turns: done, ms: ev.durationMs, costUsd, tests: testsOf(project).ofTurn() }));
    }
    emit('idle', about(project, { project }));
    if (session.stale && !session.gone) renew(session);
  }

  // The session claude was asked to resume is gone. After a pickup that is the PC's conversation: say so and go on in the
  // watch's own session. Otherwise forget it, say so, and go on in a new one. Either way with what was said and not answered.
  function replay(session) {
    const { project } = session;
    const unanswered = session.sent;
    if (session.fork) pending.delete(project);
    else store.forgetSession(project);
    release(session);
    void session.proc.kill(); // it is ending by itself
    emit('notice', about(project, session.fork ? { kind: 'fork-failed', text: session.fork.own ? NOTICE.branchFailed : NOTICE.forkFailed } : { kind: 'no-session', text: MESSAGES['no-session'] }));
    const fresh = spawn(project); // the watch's own session after a failed fork; after a lost one, nothing
    if (!fresh) {
      if (session.busy) emit('idle', about(project, { project }));
      return;
    }
    if (session.busy) {
      fresh.busy = true; // the run of `working` goes on
      fresh.startedAt = session.startedAt;
      clearTimeout(fresh.idle);
    }
    for (const { text, blocks } of unanswered) sendTo(fresh, text, blocks);
  }

  function onExit(session, info) {
    live.delete(session);
    if (session.gone) return; // ended by us: a stop, a switch, the idle close
    if (session.fork && pending.get(session.project) === session.fork) pending.delete(session.project); // the next message goes to the watch's own session
    release(session);
    const wasBusy = session.busy;
    log(`claude: ${session.project} exited (code ${info.code}, signal ${info.signal})`);
    const failure = classifyFailure({ code: info.error?.code, text: info.error ? String(info.error.message) : '', stderr: info.stderr });
    if (info.error || failure.kind !== 'other') emit('failure', about(session.project, failure));
    else if (wasBusy || session.project === active) emit('notice', about(session.project, { kind: 'exited', text: wasBusy ? NOTICE.exitedBusy : NOTICE.exitedIdle }));
    if (wasBusy) emit('idle', about(session.project, { project: session.project }));
  }

  // ---- what they say

  function say(text, blocks) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const session = current() ?? spawn(active);
      if (!session) return false;
      if (sendTo(session, text, blocks)) {
        beginTurn(session);
        return true;
      }
      release(session); // gone without a word yet: start a new one for the second attempt
      void session.proc.kill();
    }
    emit('failure', { kind: 'other', message: NOTICE.notReceived });
    return false;
  }

  async function stop() {
    const session = current();
    if (!session?.busy) return { speak: SAY.nothingToStop };
    await end(session);
    return { speak: SAY.stopped };
  }

  async function newSession() {
    const ended = current() ? end(current()) : null;
    store.forgetSession(active);
    pending.delete(active);
    store.clearHandoff(active);
    turns.delete(active);
    if (config.prewarm) spawn(active);
    await ended;
    return { speak: SAY.newSession };
  }

  let previous = null; // the project they came from
  async function switchProject(name) {
    const target = findProject(projects, name);
    if (!target) return { speak: SAY.noProject };
    if (target.name === active) return { speak: SAY.sameProject(target.name) };
    const left = current();
    const ended = left && most === 1 ? end(left) : null; // with room for more, it works on in the background
    previous = active;
    active = target.name;
    store.setProject(active);
    if (left && !left.gone && !left.busy) armIdle(left);
    const here = current();
    if (here && !here.busy) armIdle(here);
    if (here) here.used = ++clock;
    emit('project', { name: active });
    if (config.prewarm && !here && (running.size < most || [...running.values()].some((s) => !s.busy))) spawn(active);
    await ended;
    return { speak: SAY.switched(active) };
  }

  // Carries on the PC's newest conversation of this project in a fork (the PC handoff spec, 4.1). Only a settled one: forking a
  // conversation that is still answering would copy half a turn.
  async function pickUp(id = null) {
    if (id) return carryOn(id);
    const project = active;
    const folder = projects.find((p) => p.name === project).path;
    const found = findDesktop(folder, [store.sessionId(project), store.handoff(project)?.session].filter(Boolean));
    if (!found) return { speak: SAY.noDesktop };
    if (!found.settled) return { speak: SAY.desktopBusy };
    const ended = current() ? end(current()) : null;
    pending.set(project, { from: found.id, since: new Date(now()).toISOString() });
    turns.delete(project);
    if (config.prewarm) spawn(project);
    await ended;
    return { speak: SAY.pickedUp, screen: found.lastReply ? `${SAY.pickedUp}\n\n${found.lastReply}` : SAY.pickedUp };
  }

  // Goes on with one of the folder's conversations: walkie's own as it is, any other in a copy.
  async function carryOn(id) {
    const project = active;
    const found = projectTalks(active, { only: id }).find((t) => t.id === id);
    if (!found) return { speak: SAY.noTalk };
    if (found.current) return { speak: SAY.carriedOn, screen: found.lastReply || SAY.carriedOn };
    if (!found.own && !found.settled) return { speak: SAY.desktopBusy };
    const ended = current() ? end(current()) : null;
    pending.delete(project);
    if (found.own) {
      store.clearHandoff(project);
      store.setSession(project, id);
    } else pending.set(project, { from: id, since: new Date(now()).toISOString() });
    turns.delete(project);
    if (config.prewarm) spawn(project);
    await ended;
    return { speak: SAY.carriedOn, screen: found.lastReply ? `${SAY.carriedOn}\n\n${found.lastReply}` : SAY.carriedOn };
  }

  // Back to walkie's own conversation before this one: after a new one begun by mistake, or from a branch.
  function talkBack() {
    const other = projectTalks().find((t) => t.own && !t.current);
    return other ? carryOn(other.id) : { speak: SAY.noOther };
  }

  // A copy that goes on from here, to try something without spoiling the conversation there is.
  async function branch() {
    const project = active;
    const id = store.sessionId(project);
    if (!id || pending.has(project)) return { speak: SAY.nothingToBranch };
    if (current()?.busy) return { speak: SAY.branchBusy };
    const ended = current() ? end(current()) : null;
    pending.set(project, { from: id, since: new Date(now()).toISOString(), own: true });
    if (config.prewarm) spawn(project);
    await ended;
    return { speak: SAY.branched };
  }

  // The conversations of a project, newest first: walkie's own, the PC's, and which one is on now.
  function projectTalks(name = active, options = undefined) {
    const project = projects.find((p) => p.name === name);
    if (!project) return [];
    const own = store.ownSessions?.(name) ?? [];
    const on = store.sessionId(name);
    return talks(project.path, options).map((t) => ({ ...t, own: own.includes(t.id), current: t.id === on && !pending.has(name) }));
  }

  function planFirst(on) {
    choices?.set(active, { plan: on });
    return { speak: on ? SAY.planOn : SAY.planOff };
  }

  // Every project as it is now, for a list to choose from.
  function overview() {
    return projects.map(({ name }) => {
      const s = running.get(name);
      return {
        name,
        active: name === active,
        running: Boolean(s),
        busy: Boolean(s?.busy),
        tool: s?.tool?.name ?? null,
        summary: s?.tool?.summary ?? '',
        startedAt: s?.busy ? s.startedAt : null,
        tests: tests.get(name)?.last() ?? null,
        todo: s?.todo.view() ?? null,
        turns: turns.get(name) ?? 0,
        resumable: Boolean(store.sessionId(name)),
        context: fullness(name),
        ...(choices ? { choices: choices.get(name) } : {}),
      };
    });
  }

  function statusLine() {
    const others = overview().filter((p) => p.busy && !p.active).map((p) => p.name);
    return [activeStatus(), others.length ? SAY.othersBusy(others.join(pick('、', ', '))) : ''].filter(Boolean).join(pick('', ' '));
  }

  function activeStatus() {
    const session = current();
    const done = turns.get(active) ?? 0;
    return statusText({
      project: active,
      running: Boolean(session),
      busy: Boolean(session?.busy),
      tool: session?.tool?.name ?? null,
      summary: session?.tool?.summary ?? '',
      todo: session?.todo.view() ?? null,
      elapsedMs: session?.busy ? now() - session.startedAt : (lastMs.get(active) ?? null),
      turns: session?.busy ? done + 1 : done,
      resumable: Boolean(store.sessionId(active)),
      context: fullness(active),
    });
  }

  return {
    project: () => active,
    previous: () => (projects.some((p) => p.name === previous && previous !== active) ? previous : null),
    overview,
    limits: () => limits.all(),
    // When the window that is used up opens again, or null.
    nextReset: () => limits.nextReset(),
    // The last thing Claude wrote in the turn it is in.
    said: (project = active) => running.get(project)?.said ?? '',
    // Stops what one project is doing, whether or not it is the one on the screen. False when it was doing nothing.
    async stop(project = active) {
      const session = running.get(project);
      if (!session?.busy) return false;
      await end(session);
      return true;
    },
    did: (project = active) => tests.get(project)?.did() ?? {}, // in its last turn: {edited, tests}, for turn/next-steps.js
    tests: (project = active) => tests.get(project)?.last() ?? null, // what its last test run printed
    turnTime: (project = active) => turnTimes.get(project) ?? null,
    steps: (project = active) => [...(steps.get(project) ?? [])],
    // Sends a text to a project without switching to it. False when its process cannot be started.
    ask(project, text, blocks = []) {
      if (closed) return false;
      if (project === active) return say(text, blocks);
      const session = running.get(project) ?? (projects.some((p) => p.name === project) ? spawn(project) : null);
      if (!session || !sendTo(session, text, blocks)) return false;
      beginTurn(session);
      return true;
    },
    talks: projectTalks,
    // Its plan was approved: from here it works, and the next process does not start in plan mode.
    // Whether a project could get to work now, with claude.maxSessions processes at most.
    hasRoom: (project) => running.has(project) || running.size < most || [...running.values()].some((s) => !s.busy && s.project !== active),
    // Ends what runs for a project that is going away, and forgets its conversation.
    async leave(project) {
      const session = running.get(project);
      if (session) await end(session);
      pending.delete(project);
      turns.delete(project);
      store.forgetSession(project);
    },
    planApproved: (project) => choices?.set(project, { plan: false }, { quiet: true }),
    on(name, fn) {
      events.on(name, fn);
      return () => events.off(name, fn);
    },
    // Remembers the active project and, if configured, starts its process now so that the first message does not wait for it.
    start() {
      store.setProject(active);
      if (config.prewarm && !current()) spawn(active);
    },
    // What to do about one thing they said: {intent, project, text}, as validateAnswer gives it (and `session`, from a list, to pick one conversation up; `blocks`, from the page, for pictures and files). Resolves {speak?, screen?}.
    async handle({ intent, project, text, session, blocks }) {
      if (closed) return {};
      switch (intent) {
        case 'to_claude':
          if (typeof text === 'string' && text.trim()) say(text, blocks);
          return {};
        case 'continue':
          say(continueText());
          return {};
        case 'compact':
          say(COMPACT_TEXT);
          return {};
        case 'stop':
          return stop();
        case 'new_session':
          return newSession();
        case 'switch_project':
          return switchProject(project);
        case 'pick_up':
          return pickUp(session);
        case 'talk_back':
          return talkBack();
        case 'branch_talk':
          return branch();
        case 'plan_first':
          return planFirst(true);
        case 'no_plan':
          return planFirst(false);
        case 'status':
          return { speak: statusLine() };
        default:
          return {};
      }
    },
    // Ends every process this manager started, and stops telling anyone anything.
    async close() {
      closed = true;
      const all = [...live];
      for (const session of all) release(session);
      await Promise.all(all.map((session) => session.proc.kill()));
    },
  };
}
