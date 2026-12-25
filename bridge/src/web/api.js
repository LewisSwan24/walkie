// What the page can see and do. `door` is 'pc' or 'phone': a phone sees the conversation, the history and the projects, and may type and
// switch only when that is switched on; settings, rules and the phone's own link are for this PC.
import { attachments } from './attach.js';
import { againstAsks, againstLine } from '../git/against.js';
import { remoteLine } from '../git/remote.js';
import { midwayAsks, midwayLine } from '../git/midway.js';
import { cleanUp, GRAVE, placeOf, saysOf } from '../git/preflight.js';
import path from 'node:path';
import { askFor } from '../git/github.js';
import { examples } from '../intent/examples.js';
import { projectOf } from '../config/projects.js';
import { addProject, newProject, raiseProject, removeProject, renameProject, suggestFolders } from '../commands/projects.js';
import { normalizeRelayHost, clearRelayHost, saveRelayHost } from '../config/relay.js';
import { MAX_PHRASES } from '../config/phrases.js';
import { settingsList } from '../device/watch-settings.js';
import { CHIME } from '../link/messages.js';
import { encodePng } from '../dev/png.js';
import { colourName, COLOURS, effortName, EFFORTS, modelName, talkName, TALKS, tongueName, TONGUES } from '../config/choices.js';
import { language, LANGUAGES, pick } from '../i18n.js';
import { forClaude, parseReminder } from '../turn/when.js';
import { movedTo, readMove } from '../turn/move-reminder.js';
import { meant } from '../turn/unremind.js';
import { everyText, minutesOf } from '../turn/every.js';
import { ruleText } from '../perm/rules.js';

const MOST_STEPS = 80;
const TYPING = new Set(['file', 'files', 'grep', 'file-history', 'file-blame', 'picture', 'glance', 'timeline', 'worked', 'symbols', 'checkup', 'against', 'remote', 'ready', 'own', 'sentence', 'pick', 'github-mine', 'mark', 'mark-look', 'mark-back', 'github', 'github-one', 'github-ask', 'read-talk', 'say', 'docs', 'doc', 'do', 'answer', 'skip', 'talks', 'resume', 'changes', 'diff', 'commits', 'commit', 'remind', 'unremind', 'find', 'note-send', 'note-drop', 'call', 'star', 'turn-diff', 'undo', 'search-talks', 'memo-send', 'memo-drop', 'ci', 'report', 'name-talk', 'missed-again', 'missed-drop', 'cut-go', 'cut-drop', 'queue-add', 'queue-drop', 'queue-first', 'queue-edit', 'queue-go', 'export']);
const HOOKS = new Set(['notify', 'ask', 'question', 'overview', 'send', 'sent', 'here', 'checkpoint']); // for programs on this PC (desktop/desktop.js), with their own token
const PC_ONLY = new Set(['servers', 'snap', 'tighten', 'to-pc', 'awake', 'language', 'voice', 'phrases', 'phone', 'rules-pause', 'history-clear', 'volume', 'choose', 'voices', 'try-voice', 'project-add', 'project-remove', 'project-up', 'steps-close', 'project-aliases', 'folders', 'net', 'wifi-add', 'wifi-remove', 'relay', 'quiet', 'words', 'sayings', 'dictate', 'setting', 'health', 'tray', 'copy-new', 'copy-sum', 'copy-merge', 'copy-drop', 'brief-at', 'shortcut', 'nudge', 'push', 'push-test', 'diary', 'progress', 'budget', 'confirm-wait', 'suggest']);
const DOES = new Set(['stop', 'stop_there', 'continue', 'compact', 'talk_back', 'branch_talk', 'new_session', 'switch_project', 'pick_up', 'repeat', 'read_full', 'plan_first', 'no_plan']); // intents a button has
const MAX_TEXT = 8000;
const MAX_CLIP = 120 * 32_000; // bytes: two minutes

export function createApi({ cutOff = null, awake = null, editor = null, toPc = null, openings = null, snap = null, github, files = null, overview = null, spent = null, ports = null, against = null, remote = null, midway = null, checkup = null, preflight = null, readTalk, diary, push, docs, steps = null, manager, turn, approvals, questions, history, phrases, rules, device, phone, voicePref, desktop = null, choices, changes, voices, live = null, net, reminders, notes, quiet, turnChanges = null, commands, searchTalks, vocabulary, memos, nudge, confirm, suggest, counts, queue, reportNow, exportNow, progress, budget, speech, ci, brief, shortcut, projectList = () => [], sayings, sends, missed, copies, talkNames, tray, logbook, health, extra = {} }) {
  // What can be said, with `go` only where the page may say it. The same in every state, so it is made once for each language.
  const said = new Map();
  const forPage = (door) => {
    const far = door !== 'pc';
    const key = `${pick('zh', 'en')}${far}`;
    if (!said.has(key)) said.set(key, examples().map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, go: i.go && turn.canAsk(i.say, far) })) })));
    return said.get(key);
  };
  const listeners = new Set();
  let shooting = null; // the picture of the watch's screen that is on its way
  // The last answer here, as it is said aloud: for a page that reads answers out itself.
  const newest = () => {
    const e = history.find({ project: manager.project(), kind: 'reply', limit: 1 })[0];
    return e ? { id: e.id, voice: e.voice || e.text.slice(0, 300) } : null;
  };
  let soon = null;
  // Many things change together (a tool call is a 'working' and maybe an approval): one state goes out for all of them.
  const changed = () => {
    if (soon) return;
    soon = setTimeout(() => {
      soon = null;
      for (const fn of listeners) fn();
    }, 80);
    soon.unref?.();
  };
  for (const name of ['limits', 'working', 'idle', 'reply', 'project', 'notice', 'failure']) manager.on(name, changed);
  approvals.on('show', changed);
  approvals.on('clear', changed);
  questions.on('show', changed);
  questions.on('clear', changed);
  device.on('state', changed);
  device.on('language', changed);
  phone?.onChange(changed);
  choices.onChange(changed);
  live?.onChange(changed);
  reminders.onChange(changed);
  notes.on('change', changed);
  quiet.onChange(changed);
  turnChanges?.onChange(changed);
  memos.onChange(changed);
  queue.onChange(changed);
  cutOff?.onChange(changed);
  history.onAdd(changed);

  const canType = (door) => door === 'pc' || Boolean(phone?.canType());

  function state(door) {
    const waiting = approvals.current();
    const all = rules.all();
    const shared = {
      door,
      language: language(),
      project: manager.project(),
      projects: manager.overview().map((p) => ({ ...p, unread: turn.inbox.has(p.name), ended: turn.ended?.(p.name), aliases: projectList().find((x) => x.name === p.name)?.aliases ?? [] })),
      approval: waiting ? { id: waiting.id, tool: waiting.tool, preview: waiting.risk ? `${waiting.risk}\n${waiting.preview}` : waiting.preview, risky: Boolean(waiting.risk), project: waiting.project ?? manager.project(), leftMs: approvals.leftMs() } : null,
      question: questions.current(),
      device: device.state(),
      watchSettings: settingsList(),
      canType: canType(door),
      phrases: phrases.list(),
      chips: phrases.of(manager.project(), manager.overview().map((p) => p.name)),
      commands: commands.of(manager.project()),
      turnChanges: turnChanges?.list(manager.project()) ?? [],
      marks: turnChanges?.marks(manager.project()) ?? null,
      today: history.today(),
      days: history.days(14),
      limits: manager.limits(),
      reminders: reminders.list().map((r) => ({ ...r, often: r.every === undefined ? '' : everyText(r.every) })),
      notes: notes.list(),
      held: notes.held(),
      memos: memos.list().reverse(),
      queue: { items: queue.list(), held: queue.held(manager.project()) },
      voice: voicePref.get(),
    };
    if (door !== 'pc') return shared;
    return {
      ...shared,
      phone: phone?.info() ?? null,
      rules: { autoAllow: all.autoAllow, paused: all.paused, allow: all.allow.map(ruleText), deny: all.deny.map(ruleText) },
      maxPhrases: MAX_PHRASES,
      words: vocabulary.list(),
      sayings: sayings.list().map((s) => `${s.say} = ${s.does}`),
      nudge: nudge.get(),
      push: push.get(),
      openings: door === 'pc' ? (openings?.list() ?? []) : [],
      diary: door === 'pc' ? diary.get() : '',
      newest: newest(),
      canToPc: door === 'pc' && Boolean(toPc),
      tests: manager.tests?.(manager.project()) ?? null,
      steps: door === 'pc' ? (steps?.list() ?? null) : null,
      worked: manager.steps().length, // what Claude did in its last turn, counted; `worked` below has the list
      offers: turn.offers(),
      examples: forPage(door),
      progress: progress.get(),
      budget: budget.get(),
      briefAt: brief.get(),
      shortcut: { now: shortcut.get(), choices: shortcut.choices() },
      confirmWait: { now: confirm.get(), choices: confirm.choices },
      voices: { ...voices.choices(), now: voices.get() },
      canEditProjects: live !== null,
      models: choices.models().map((id) => ({ id, name: modelName(id) })),
      talks: TALKS.map((id) => ({ id, name: talkName(id) })),
      colours: COLOURS.map((id) => ({ id, name: colourName(id) })),
      tongues: TONGUES.map((id) => ({ id, name: tongueName(id) })),
      missed: missed.list(),
      cut: cutOff?.list() ?? [],
      copies: copies?.list() ?? [],
      canCopy: Boolean(copies),
      awake: awake?.get() ?? null,
      tray: { able: tray.able(), on: tray.get() },
      quiet: { ...quiet.get(), active: quiet.active(), ends: quiet.ends()?.toISOString() ?? null },
      efforts: [null, ...EFFORTS].map((id) => ({ id: id ?? '', name: effortName(id) })),
      ...Object.fromEntries(Object.entries(extra).map(([key, fn]) => [key, fn()])),
    };
  }

  const ACTS = {
    say({ text, files }) {
      const blocks = attachments(files);
      if (blocks.length && !String(text ?? '').trim()) text = pick('看看这个。', 'Have a look at this.');
      if (typeof text !== 'string' || !text.trim()) throw new Error(pick('没有内容可以发', 'there is nothing to send'));
      if (text.length > MAX_TEXT) throw new Error(pick(`太长了，最多 ${MAX_TEXT} 个字`, `at most ${MAX_TEXT} characters`));
      return turn.run({ intent: 'to_claude', project: null, text: text.trim(), blocks }, 'page');
    },
    // Whether walkie answers a sentence itself, and having it do so. Both know which of them a phone may say (turn/turn.js).
    own: ({ text }, door) => ({ ok: true, own: typeof text === 'string' && text.length <= 200 && turn.canAsk(text, door !== 'pc') }),
    async sentence({ text }, door) {
      const told = typeof text === 'string' && text.length <= 200 ? await turn.ask(text, door !== 'pc') : null;
      if (!told) throw new Error(pick('这句要对着手表说。', 'Say that one to the watch.'));
      return { ok: true, ...told };
    },
    async pick({ id, at }, door) {
      const told = await turn.pick(Number(id), Number(at), door !== 'pc');
      if (!told) throw new Error(pick('这个列表已经换了，再问一次。', 'That list is an old one. Ask again.'));
      return { ok: true, ...told };
    },
    do({ intent, project }) {
      if (!DOES.has(intent)) throw new Error('that cannot be done from here');
      return turn.run({ intent, project: typeof project === 'string' ? project : null }, 'page');
    },
    // The documents of the project they are in, and the text of one of them.
    docs: async () => ({ ok: true, list: await docs.list(manager.project()) }),
    doc: async ({ file }) => ({ ok: true, text: await docs.open(manager.project(), String(file ?? '')) }),
    answer: ({ id, answers }) => void questions.answer(id, answers),
    skip: ({ id }) => void questions.skip(id),
    async changes() {
      const c = await changes.read(manager.project());
      if (!c.ok) return { ok: true, git: false };
      const half = await midway?.(manager.project());
      const asks = half ? midwayAsks(half) : [];
      return { ...c, half: asks.length ? { line: midwayLine(half), asks } : null };
    },
    remote: async () => ({ ok: true, ...remoteLine(await remote?.(manager.project())) }),
    commits: async () => ({ ok: true, list: (await changes.log(manager.project())).commits }),
    commit: async ({ hash }) => ({ ok: true, ...(await changes.commit(manager.project(), String(hash))) }),
    diff: async ({ path }) => ({ ok: true, ...(await changes.diff(manager.project(), String(path))) }),
    'turn-diff'({ id }) {
      const text = turnChanges?.text(manager.project(), id) ?? null;
      if (text === null) throw new Error(pick('这些改动太大，没有留下来', 'those changes were too large to keep'));
      return { ok: true, text: text.length > 200_000 ? `${text.slice(0, 200_000)}\n…` : text };
    },
    mark: async ({ name }) => ({ ok: true, ...(await turnChanges.mark(manager.project(), String(name ?? '').trim())) }),
    'mark-look': async ({ id }) => ({ ok: true, files: (await turnChanges.since(manager.project(), id)).map((f) => f.path) }),
    'mark-back': async ({ id }) => ({ ok: true, ...(await turnChanges.backTo(manager.project(), id)) }),
    undo: async ({ id }) => ({ ok: true, undone: (await turnChanges.undo(manager.project(), id)).undone }),
    'name-talk': ({ id, name }) => void talkNames.set(String(id), String(name ?? '')),
    talks: () => ({ ok: true, list: manager.talks() }),
    // One of the project they are in, or the current one of any other project of theirs.
    'read-talk'({ id, project }) {
      try {
        const other = manager.overview().find((p) => p.name === project)?.name;
        return { ok: true, ...readTalk(other ?? manager.project(), other ? null : id) };
      } catch {
        throw new Error(pick('这段对话打不开了', 'that conversation cannot be opened any more'));
      }
    },
    async 'search-talks'({ query }) {
      const q = String(query ?? '').trim().slice(0, 200);
      return { ok: true, ...(await searchTalks(manager.project(), q)) };
    },
    resume: ({ id }) => turn.run({ intent: 'pick_up', session: String(id) }, 'page'),
    // What Claude did on one day, for the line of time.
    timeline({ day }) {
      const [, y, m, d] = (/^(\d{4})-(\d\d)-(\d\d)$/.exec(day) ?? []).map(Number);
      const work = y ? history.find({ kind: 'reply', since: new Date(y, m - 1, d), until: new Date(y, m - 1, d + 1), limit: 500 }) : [];
      return { ok: true, work: work.filter((e) => e.ms > 0).map((e) => ({ project: e.project, at: e.at, ms: e.ms, voice: (e.voice ?? '').slice(0, 200) })) };
    },
    call({ id }) {
      const text = approvals.full(id);
      if (text === null) throw new Error(pick('这个请求已经过去了', 'that request is over'));
      return { ok: true, text };
    },
    star: ({ id, on }) => void history.star(id, on !== false),
    // {on, from, to} for the hours, or {minutes} for a while from now, 0 to end it.
    quiet({ on, from, to, minutes }) {
      if (minutes === undefined) return void quiet.set({ on, from, to });
      if (!(Number(minutes) >= 0 && Number(minutes) <= 1440)) throw new Error(pick('时间要在 0 到 1440 分钟之间', 'minutes must be 0 to 1440'));
      quiet.until(Number(minutes) ? new Date(Date.now() + Number(minutes) * 60_000) : null);
    },
    choose({ project, model, effort, plan, check, calm, talk, voice, tongue, colour }) {
      if (!manager.overview().some((p) => p.name === project)) throw new Error(pick('没有这个项目', 'there is no such project'));
      choices.set(project, { ...(model === undefined ? {} : { model }), ...(effort === undefined ? {} : { effort: effort || null }), ...(plan === undefined ? {} : { plan }), ...(check === undefined ? {} : { check }), ...(calm === undefined ? {} : { calm }), ...(talk === undefined ? {} : { talk }), ...(tongue === undefined ? {} : { tongue }), ...(colour === undefined ? {} : { colour }), ...(voice === undefined ? {} : { voice: voice || null }) });
    },
    voices: ({ openai, gemini, style, speakWith, speed }) => voices.set({ openai, gemini, style, speakWith, speed }),
    'try-voice': () => void turn.say(voices.sample()),
    folders: () => ({ ok: true, list: live ? suggestFolders({ known: live.list() }).map((f) => f.folder) : [] }),
    async 'project-add'({ folder, name, aliases, fresh = false }) {
      if (!live) throw new Error('projects cannot be changed here');
      if (typeof folder !== 'string' || !folder.trim()) throw new Error(pick('写一个文件夹的路径', 'a folder is needed'));
      const at = folder.trim().replace(/^"|"$/g, '');
      if (fresh === true && !path.isAbsolute(at)) throw new Error(pick('写完整的路径，比如 C:\\code\\shop', 'write the whole path, such as C:\\code\\shop'));
      const p = await (fresh === true ? newProject : addProject)({ folder: at, name: String(name ?? '').trim() || null, aliases: String(aliases ?? '').split(/[,，、]/).map((a) => a.trim()).filter(Boolean), file: live.file });
      live.look();
      return { ok: true, name: p.name, also: p.aliases };
    },
    'steps-close': () => void steps?.close(),
    'project-up'({ name }) {
      if (!live) throw new Error('projects cannot be changed here');
      raiseProject({ name: String(name), file: live.file });
      live.look();
    },
    'project-aliases'({ name, aliases }) {
      if (!live) throw new Error('projects cannot be changed here');
      renameProject({ name: String(name), aliases: String(aliases ?? '').split(/[,，、]/).map((a) => a.trim()).filter(Boolean).slice(0, 12), file: live.file });
      live.look();
    },
    async 'copy-new'({ text }) {
      if (!copies) throw new Error('there are no copies here');
      if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) throw new Error(pick('先写要做什么', 'there is nothing to do'));
      return { ok: true, said: await copies.start(manager.project(), text.trim(), (name, words) => turn.task(name, words, 'page')) };
    },
    'copy-sum': async ({ name }) => ({ ok: true, ...(await copies.sum(String(name))) }),
    'copy-merge': async ({ name }) => ({ ok: true, said: await copies.merge(String(name)) }),
    'copy-drop': async ({ name }) => ({ ok: true, said: await copies.drop(String(name)) }),
    'project-remove'({ name }) {
      if (copies?.list().some((c) => c.name === name)) throw new Error(pick('这是副本，在“副本”里丢掉它', 'that is a copy: throw it away under Copies'));
      if (!live) throw new Error('projects cannot be changed here');
      const p = manager.overview().find((o) => o.name === name);
      if (p?.active || p?.busy) throw new Error(pick('正在用的项目不能去掉，先切到别的', 'that project is in use: switch to another first'));
      removeProject({ name, file: live.file });
      live.look();
    },
    net: async () => ({ ok: true, ...(await net.read()) }),
    'wifi-add': async ({ ssid, pass }) => void (await net.add(String(ssid ?? '').trim(), String(pass ?? ''))),
    'wifi-remove': async ({ ssid }) => void (await net.remove(String(ssid ?? ''))),
    // Both sides or neither: the S3 first, since this PC's own file cannot fail for want of a connection.
    async relay({ host }) {
      const h = String(host ?? '').trim() ? normalizeRelayHost(host) : null;
      await net.relay(h);
      if (h) saveRelayHost(h);
      else clearRelayHost();
    },
    remind({ text }) {
      const move = readMove(text); // "把交周报的提醒改到周二", as it can be said to the watch
      if (move) {
        const found = meant(reminders.list(), move.words);
        const at = found.length === 1 ? movedTo(found[0], move, new Date()) : null;
        if (!at) throw new Error(found.length === 1 ? pick('改不到那个时间：可能已经过了。重复的提醒只能改几点', 'it cannot move there: that may be past, and of one that comes back only the hour can change') : pick('没看出是哪个提醒', 'it is not clear which reminder is meant'));
        reminders.move(found[0].id, at);
        return;
      }
      const r = parseReminder(text) ?? parseReminder(/[一-鿿]/.test(text) ? `提醒我${text}` : `remind me ${text}`); // all that is written there is a reminder: "明天交周报"
      if (!r) {
        memos.add(text, manager.project()); // no time to come in it: kept without one
        return { ok: true, noted: true };
      }
      const task = forClaude(r.about);
      if (task && minutesOf(r.every) && minutesOf(r.every) < 60) throw new Error(pick('让 Claude 做的事，最少隔一小时', 'work for Claude can come back every hour at most'));
      reminders.add(r.at, task ?? r.about, { every: r.every, ...(task ? { project: manager.project() } : {}) });
    },
    'note-send': ({ id }) => notes.send(id, 'page'),
    'note-drop': ({ id }) => void notes.drop(id),
    // A file that an answer names. On this PC the page can hand it to the editor as well.
    async file({ place }, door) {
      if (!files) throw new Error(pick('这里看不了文件', 'files cannot be read here'));
      const { at, ...f } = await files.read(manager.project(), place);
      return { ok: true, ...f, editor: door === 'pc' ? (editor?.url(at, f.line) ?? null) : null };
    },
    symbols: async ({ q }) => ({ ok: true, found: files ? await files.symbols(manager.project(), q) : [] }),
    grep: async ({ q }) => ({ ok: true, ...(files ? await files.grep(manager.project(), q) : { hits: [], more: false }) }),
    // What Claude did in its last turn, the newest first, and where the time went.
    worked() {
      const time = spent?.(manager.project()) ?? null;
      const list = manager.steps().reverse().slice(0, MOST_STEPS);
      return { ok: true, time: time && { ms: time.ms, waited: time.waited, tools: time.tools, rest: time.rest, running: time.running }, steps: list.map((s, i) => ({ tool: s.tool, summary: s.summary, ms: s.ms ?? null, failed: Boolean(s.failed), now: Boolean(time?.running) && i === 0 && s.ms === undefined, file: s.file })) };
    },
    async against() {
      const r = await against(manager.project());
      return { ...r, ok: true, found: r.ok, line: againstLine(r), asks: againstAsks(r) };
    },
    checkup: async () => (checkup ? { ...(await checkup(manager.project())), git: true } : { ok: true, rows: [] }),
    servers: async () => ({ ok: true, list: (await ports?.rows()) ?? null }),
    glance: async () => ({ ok: true, about: overview ? await overview(manager.project()) : null }),
    async ready() {
      const { found } = preflight ? await preflight(manager.project()) : { found: [] };
      return { ok: true, found: found.map((f) => ({ ...f, place: placeOf(f), says: saysOf(f), grave: GRAVE.has(f.kind) })), clean: found.length ? cleanUp(found) : '' };
    },
    picture: async ({ file, before }) => ({ ok: true, image: await files.picture(manager.project(), String(file), before === true) }),
    'file-blame': async ({ file, from, to }) => ({ ok: true, ...(await files.blame(manager.project(), String(file), Math.trunc(Number(from)) || 0, Math.trunc(Number(to)) || 0)) }),
    'file-history': async ({ file, hash }) => ({ ok: true, ...(await files.history(manager.project(), String(file), hash ? String(hash) : null)) }),
    files: async ({ q }) => ({ ok: true, files: (await files?.find(manager.project(), q)) ?? [] }),
    github: async ({ kind, mine = false }) => {
      const what = kind === 'pr' ? 'pr' : 'issue';
      const { ok, list, why } = await github.read(manager.project(), what, { forMe: mine === true });
      if (!ok) return { ok: false, reason: github.why(why) };
      return { ok: true, list: list.map((i) => ({ ...i, about: github.words(i) })) };
    },
    'github-one': async ({ kind, number }) => {
      const { ok, text, why } = await github.one(manager.project(), kind === 'pr' ? 'pr' : 'issue', Number(number));
      return ok ? { ok, text } : { ok, reason: github.why(why) };
    },
    'github-mine': async () => {
      const { ok, pr, why } = await github.readMine(manager.project());
      if (!ok) return { ok: false, reason: github.why(why) };
      return { ok: true, pr: pr && { ...pr, about: github.words({ ...pr, who: '', at: Date.now() }).split(' · ').slice(0, pr.marks.length) } };
    },
    'github-ask': ({ what, number }) => {
      const n = Number(number);
      if (!['think', 'fix', 'review', 'address', 'checks', 'merge'].includes(what) || !Number.isInteger(n) || n < 1) return { ok: false, reason: 'which?' };
      void turn.run({ intent: 'to_claude', project: null, text: askFor(what, n) });
    },
    ci: async () => {
      const { ok, voice, state: how, runs } = await ci.look(manager.project());
      return { ok: true, read: ok, voice, how, runs };
    },
    shortcut: ({ id }) => void shortcut.set(String(id ?? '')),
    'brief-at': ({ at }) => void brief.set(String(at ?? '')),
    awake: ({ value }) => void awake?.set(String(value)),
    tray: ({ on }) => void tray.set(on === true),
    health: async () => ({ ok: true, checks: await health(), lines: logbook.list().slice(-120), share: logbook.toShare().slice(-120) }),
    'missed-again': ({ id }) => void missed.againById(Number(id)),
    'missed-drop': ({ id }) => void missed.drop(Number(id)),
    'cut-go': ({ project }) => void cutOff?.go(String(project)),
    'cut-drop': ({ project }) => void cutOff?.drop(String(project)),
    async report({ days }) {
      const made = await reportNow([1, 7, 30].includes(days) ? days : 7);
      if (!made) throw new Error(pick('这几天没有什么可写的', 'there is nothing to report for these days'));
      return { ok: true, ...made };
    },
    export: ({ html = false } = {}) => ({ ok: true, ...exportNow(undefined, html === true) }),
    // What was said into this PC's microphone, as 16 kHz PCM16 in base64: comes back as words for them to look at, and goes nowhere by itself.
    async dictate({ pcm }) {
      const clip = Buffer.from(String(pcm ?? ''), 'base64');
      if (clip.length > MAX_CLIP) throw new Error(pick('最多说两分钟', 'at most two minutes'));
      const lead = Buffer.alloc(8000); // hear() cuts off the start of a take, where the S3 has the click of its microphone
      const heard = await speech.hear(Buffer.concat([lead, clip]), { currentProject: manager.project(), classify: false });
      if (heard.status !== 'ok') throw new Error(heard.reason === 'unavailable' ? pick('语音识别现在用不了', 'speech recognition is not available') : pick('没听清', 'nothing could be made out'));
      return { ok: true, text: heard.transcript };
    },
    'queue-add': ({ text }) => void queue.add(manager.project(), [String(text ?? '').slice(0, MAX_TEXT)]),
    'queue-first': ({ id }) => void queue.first(id),
    'queue-edit': ({ id, text }) => void queue.edit(id, text),
    'queue-drop': ({ id }) => void queue.remove(id),
    'queue-go': () => void queue.goOn(manager.project()),
    'memo-drop': ({ id }) => void memos.remove(id),
    async 'memo-send'({ id }) {
      const m = memos.list().find((x) => x.id === id);
      if (!m) return;
      memos.remove(id);
      await turn.run({ intent: 'to_claude', project: null, text: m.text }, 'page');
    },
    sayings: ({ list }) => void sayings.set(list),
    words: ({ list }) => void vocabulary.set(list),
    nudge: ({ on }) => void nudge.set(on),
    push({ url, details }) {
      if (details !== undefined) push.setDetails(details);
      if (url !== undefined && !push.set(url)) throw new Error(pick('地址要以 https: 开头', 'the address must begin with https:'));
    },
    diary: ({ folder }) => void diary.set(folder),
    async 'push-test'() {
      if (!push.get().host) throw new Error(pick('还没有填地址', 'there is no address yet'));
      try {
        await push.test();
      } catch (err) {
        throw new Error(pick(`没有发出去：${err.cause?.code ?? err.message}`, `not sent: ${err.cause?.code ?? err.message}`));
      }
    },
    progress: ({ on }) => void progress.set(on),
    budget: ({ usd }) => void budget.set(usd),
    'confirm-wait': ({ seconds }) => void confirm.set(Number(seconds)),
    suggest: () => ({ ok: true, list: suggest(), counts: counts() }),
    unremind: ({ id }) => void reminders.remove(id),
    // Its sound, once a second for a while, for a walkie under a cushion.
    find() {
      if (!device.state().connected) throw new Error(pick('手表没连上', 'the walkie is not connected'));
      for (let i = 0; i < 8; i++) setTimeout(() => device.ring(CHIME.OTHER), i * 1000).unref?.();
    },
    async 'to-pc'({ id }) {
      return { ok: true, said: await toPc(String(id)) };
    },
    tighten: () => ({ ok: true, said: openings.tighten() }),
    // The watch's screen as it is now, for a look or to show somebody.
    snap: async () => {
      if (!device.state().connected) throw new Error(pick('手表没连上', 'the walkie is not connected'));
      let shot;
      try {
        shot = await (shooting ??= snap().finally(() => (shooting = null))); // two at once would get each other's rows
      } catch {
        throw new Error(pick('手表没有把画面发过来，再试一次。', 'The watch did not send its screen. Try once more.'));
      }
      return { ok: true, png: encodePng(shot.width, shot.height, shot.rgb).toString('base64') };
    },
    language({ language: lang }) {
      if (!LANGUAGES.includes(lang)) throw new Error('zh or en');
      device.setLanguage(lang);
    },
    voice: ({ on }) => voicePref.set(on === true),
    setting: ({ name, value }) => void device.setting(String(name), Number(value)),
    volume: ({ up }) => void (up ? device.louder() : device.quieter()),
    phrases: ({ list }) => phrases.set(list),
    phone: ({ on, canType: type, renew }) => phone?.set({ on, canType: type, renew: renew === true }),
    notify: (body) => desktop.notify(body),
    ask: (body, door, signal) => desktop.ask(body, signal),
    // For `walkie status`: what is going on, and nothing that was said.
    overview: () => ({ ok: true, projects: manager.overview().map((p) => ({ name: p.name, active: p.active, busy: p.busy, startedAt: p.startedAt ?? null, tool: p.tool ?? null, steps: p.todo ? `${p.todo.done}/${p.todo.total}` : '', failed: p.tests?.failed ?? 0, unread: turn.inbox.has(p.name) })), waiting: Boolean(approvals.current() || questions.current()), queued: queue.list().length, missed: missed.list().length, notes: notes.list().length, cut: (cutOff?.list() ?? []).map((c) => c.project), device: device.state(), limits: manager.limits(), next: reminders.list()[0]?.at ?? null }),
    // `walkie here`: turns to the project a terminal stands in.
    async checkpoint({ folder, name }) {
      const p = projectOf(projectList(), folder);
      if (!p || !turnChanges) throw new Error(pick('这个文件夹不在项目里。先运行 walkie projects add .', 'that folder is in no project. Run walkie projects add . first'));
      await turnChanges.mark(p.name, String(name ?? '').trim());
      changed();
      return { ok: true, project: p.name };
    },
    here({ folder }) {
      const p = projectOf(projectList(), folder);
      if (!p) throw new Error(pick('这个文件夹不在项目里。先运行 walkie projects add .', 'that folder is in no project. Run walkie projects add . first'));
      if (p.name !== manager.project()) turn.run({ intent: 'switch_project', project: p.name }, 'terminal');
      return { ok: true, project: p.name };
    },
    send: (body) => sends.send(body),
    sent: (body, door, signal) => sends.sent(body, signal),
    question: (body, door, signal) => desktop.question(body, signal),
    'rules-pause': () => void rules.pause(),
    'history-clear': ({ project }) => {
      const of = typeof project === 'string' ? project : null;
      turn.inbox.clear(of);
      turn.refreshNote();
      return { ok: true, gone: history.clear(of) };
    },
  };

  return {
    state,
    isHook: (name) => HOOKS.has(name),
    can: (name, door) => Object.hasOwn(ACTS, name) && (!HOOKS.has(name) || desktop !== null) && (door === 'pc' || (TYPING.has(name) && !PC_ONLY.has(name) && canType(door))),
    async act(name, body, door, signal) {
      const done = await ACTS[name](body, door, signal);
      changed();
      return done !== null && typeof done === 'object' ? done : { ok: true };
    },
    history({ q = '', project = '', kind = '', before = '', starred = '', day = '' }) {
      const [, y, m, d] = (/^(\d{4})-(\d\d)-(\d\d)$/.exec(day) ?? []).map(Number);
      const span = y ? { since: new Date(y, m - 1, d), until: new Date(y, m - 1, d + 1) } : {};
      const entries = history.find({ ...span, query: q.slice(0, 200), project: project || null, kind: kind || null, before: /^\d+$/.test(before) ? Number(before) : Infinity, starred: starred === '1', limit: 40 });
      return { entries, total: history.size() };
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
