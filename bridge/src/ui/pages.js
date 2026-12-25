// What is on the lists of the S3 (menu.js): the projects, the phrases they use often, the last answers, this conversation and the
// S3's own settings and status.
import { LISTS } from './names.js';
import { folderGone } from '../config/projects.js';
import { effortName, EFFORTS, modelName, talkName, TALKS, tongueName, TONGUES } from '../config/choices.js';
import { lasted } from '../claude/spent.js';
import { examples, findExamples } from '../intent/examples.js';
import { runScript } from '../config/scripts.js';
import { countText } from '../git/changes.js';
import { NEARLY_FULL } from '../claude/status.js';
import { commitText } from '../git/log.js';
import { everyText } from '../turn/every.js';
import { pick, plural, strings } from '../i18n.js';
import { MENU_ITEM } from '../link/messages.js';

const T = strings({
  stop: ['停下来', 'Stop'],
  stopAll: ['都停下', 'Stop them all'],
  endFailed: ['出错停下', 'Error'],
  endStopped: ['被停下', 'Stopped'],
  voice: ['读出回答', 'Read answers out'],
  progress: ['问一下进度', 'How is it going?'],
  today: ['回答和用时', 'Answers and time'],
  settings: ['手表设置', 'Walkie settings'],
  status: ['设备状态', 'Walkie status'],
  on: ['开', 'On'],
  off: ['关', 'Off'],
  answered: ['有新回答', 'New answer'],
  busy: ['在忙', 'Busy'],
  idle: ['空闲', 'Idle'],
  asleep: ['没运行', 'Not running'],
  fresh: ['还没聊过', 'Nothing yet'],
  repeat: ['再说一遍', 'Say it again'],
  readAll: ['全部读出来', 'Read it all'],
  goOn: ['继续', 'Continue'],
  branch: ['从这里分一段对话', 'Branch off here'],
  compact: ['压缩上下文', 'Compact the context'],
  pickUp: ['接上电脑的对话', 'Pick up from the PC'],
  changed: ['改动', 'Changes'],
  noChanges: ['没有改动', 'Nothing changed'],
  commits: ['提交记录', 'Commits'],
  noGit: ['没有用 Git', 'No Git here'],
  sayOne: ['说“十分钟后提醒我…”', 'Say: remind me in…'],
  waiting: ['等你处理', 'Waiting for you'],
  newAnswer: [(name) => `${name} 有新回答`, (name) => `${name}: new answer`],
  dropIt: ['取消这个提醒？', 'Drop this one?'],
  dropYes: ['取消提醒', 'Drop it'],
  points: ['挑一条做', 'Pick a point'],
  hourLater: ['晚一小时', 'An hour later'],
  dayLater: ['晚一天', 'A day later'],
  changeIt: ['改这个提醒', 'This reminder'],
  timeUp: ['时间到', 'Time is up'],
  answer: ['回一句', 'Reply'],
  keep: ['收藏这个回答', 'Keep this answer'],
  next: ['接下来做什么', 'What next'],
  checkup: ['项目体检', 'Check-up'],
  ready: ['可以提交吗', 'Ready to commit?'],
  tested: ['上次测试', 'Last tests'],
  which: ['在哪个分支', 'Which branch'],
  against: ['和主分支比', 'Against main'],
  midway: ['有没有冲突', 'Files in conflict'],
  remote: ['远程的新提交', 'New on the remote'],
  stashes: ['收起来的改动', 'Stashed changes'],
  oldBranches: ['可以删的分支', 'Old branches'],
  release: ['上次发布以后', 'Since the release'],
  mine: ['这个分支的 PR', 'My pull request'],
  onPc: ['在电脑上打开 GitHub', 'Open GitHub on the PC'],
  todos: ['代码里的 TODO', 'TODOs'],
  size: ['项目有多大', 'How big it is'],
  env: ['环境变量齐不齐', 'Variables missing'],
  versions: ['需要的版本', 'Versions needed'],
  deps: ['依赖的更新', 'Package updates'],
  licences: ['依赖的许可证', 'Package licences'],
  servers: ['开着的服务', 'Servers running'],
  openFiles: ['打开改过的文件', 'Open changed files'],
  openPage: ['打开对话页面', 'Open the page'],
  pcBattery: ['电脑的电量', "The PC's battery"],
  lock: ['锁电脑', 'Lock the PC'],
  help: ['能说什么', 'What to say'],
  keys: ['两个键怎么用', 'The two keys'],
  gotIt: ['知道了', 'OK'],
  tryIt: ['现在就做', 'Do it now'],
  failed: [(n) => `测试 ${n} 没过`, (n) => `${n} failed`],
  toPc: ['在电脑上接着聊', 'Go on at the PC'],
  tongue: ['用什么语言说', 'Spoken in'],
  ci: ['GitHub 的 CI', 'Checks on GitHub'],
  brief: ['今天有什么', 'What is on today'],
  standup: ['站会说什么', 'For the stand-up'],
  written: ['今天写了多少', 'Lines written today'],
  loose: ['各项目没提交的', 'Not committed'],
  usage: ['用了多少额度', 'How much is used'],
  howLong: ['还要多久', 'How much longer'],
  spent: ['时间花在哪了', 'Where the time went'],
  openNow: ['现在开着什么', 'What is open'],
  allowedToday: ['今天允许了什么', 'What I allowed today'],
  week: ['这周做了什么', 'What was done this week'],
  digest: ['今天做了什么', 'What was done today'],
  push: [(n) => `推送 ${n} 个提交`, (n) => `Push ${n === 1 ? 'the commit' : `the ${n} commits`}`],
  pushThem: ['把还没推送的提交推送上去。', 'Push the commits that are not pushed yet.'],
  todo: ['Claude 的计划', "Claude's list"],
  takeBack: ['撤掉这些改动', 'Take these back'],
  putBack: ['再改回去', 'Put them in again'],
  sureUndo: ['确定撤掉？', 'Take them back?'],
  sureRedo: ['把改动放回去？', 'Put them in again?'],
  markNow: ['存个档', 'Make a checkpoint'],
  sureBack: ['回到这个存档？', 'Go back to this one?'],
  goBack: ['回去', 'Go back'],
  sameAsMark: ['文件和存档时一样，没有要变的。', 'The files are as they were then. Nothing would change.'],
  noMarks: ['还没有存档。改大东西之前说“存个档”。', 'There are no checkpoints yet. Say “make a checkpoint” before a big change.'],
  undone: ['撤掉了，文件回到了之前的样子。', 'Taken back. The files are as they were before.'],
  redone: ['又改回去了。', 'The changes are in again.'],
  steps: ['这一轮做了什么', 'What it did'],
  quiet: ['安静时段', 'Quiet hours'],
  talk2: ['读多少', 'Say'],
  okGo: ['可以，就这么做', 'Yes, go ahead'],
  notThat: ['先别做', 'Not now'],
  why: ['为什么这样做？', 'Why this way?'],
  shorter: ['用一句话说', 'In one sentence, please'],
  fromPc: ['电脑', 'PC'],
  nowOn: ['正在聊', 'This one'],
  how: ['Claude 怎么做', 'How Claude works'],
  model: ['模型', 'Model'],
  effort: ['思考', 'Thinking'],
  more: [(n, of) => `接着看 ${n}/${of}`, (n, of) => `Read on ${n}/${of}`],
  confirm: ['发送前等', 'Wait to send'],
  secs: [(n) => `${n} 秒`, (n) => `${n} s`],
  plan: ['先出计划', 'Plan first'],
  check: ['改完自动测试', 'Test after a change'],
  calm: ['在后台不出声', 'Silent in background'],
  fresher: ['开新对话', 'New conversation'],
  sure: ['确定开新对话？', 'Start over?'],
  go: ['开始', 'Start'],
  no: ['不，返回', 'No, go back'],
  yes: ['确定', 'Yes'],
  none: ['还没有', 'Nothing yet'],
  total: ['合计', 'Total'],
  outside: ['电脑上的消息', 'From the PC'],
  phone: ['手机看对话', 'Open on my phone'],
  phoneOff: ['在电脑的页面上先打开', 'Switch it on at the PC first'],
  ruled: ['自动允许', 'Allow rules'],
  pcAwake: ['不让电脑睡', 'Keep it awake'],
});

const pad = (n) => String(n).padStart(2, '0');

export function shortTime(at, now = new Date()) {
  const d = new Date(at);
  const time = `${d.getHours()}:${pad(d.getMinutes())}`;
  return d.toDateString() === now.toDateString() ? time : `${d.getMonth() + 1}-${d.getDate()} ${time}`;
}

const minutes = (ms) => {
  const m = Math.floor(ms / 60_000);
  if (m < 1) return pick('不到1分', '<1m');
  return m < 60 ? pick(`${m}分`, `${m}m`) : pick(`${Math.floor(m / 60)}时${m % 60}分`, `${Math.floor(m / 60)}h${m % 60}m`);
};

// `extra`: more rows for the first page, each a function that gives an item or null.
export function createPages({ goneFolder = () => null, comeBack = () => {}, manager, turn, history, phrases, voicePref, rules, phone = null, ui = null, choices = null, changes = null, turnChanges = null, commands = null, reminders = null, scripts = null, docs = null, openPage = () => {}, quiet = null, confirm = null, now = () => Date.now(), extra = [], notes = () => [] }) {
  const doing = (p) => {
    if (p.busy) return `${T.busy} ${minutes(now() - p.startedAt)}`;
    if (turn.inbox.has(p.name)) return T.answered;
    return p.running ? T.idle : p.resumable ? T.asleep : T.fresh;
  };

  // What waits in the inbox and is not one of the projects came from a session at the PC.
  const news = () => turn.inbox.projects().filter((name) => !manager.overview().some((p) => p.name === name));

  const projects = () => ({
    title: LISTS.projects,
    items: manager.overview().map((p) => ({
      label: `${p.active ? '• ' : ''}${p.name}`,
      detail: !p.busy && turn.ended?.(p.name) ? (turn.ended?.(p.name) === 'failed' ? T.endFailed : T.endStopped) : !p.busy && p.tests?.failed ? T.failed(p.tests.failed) : doing(p),
      mark: turn.inbox.has(p.name),
      run: () => turn.run(p.active ? { intent: 'status' } : { intent: 'switch_project', project: p.name }),
    })).concat(manager.overview().some((p) => p.busy && !p.active) ? { label: T.stopAll, run: () => turn.run({ intent: 'stop_there', project: null }) } : []), // the first row of the menu stops the one they are in
  });

  const phraseList = () => ({
    title: LISTS.phrases,
    items: myPhrases().map((text) => ({ label: text, run: () => turn.phrase(text) })),
  });

  const myPhrases = () => phrases.of(manager.project(), manager.overview().map((p) => p.name));

  // What to say to an answer without talking: a few words that always fit, then their own phrases.
  function replies() {
    const words = [T.okGo, T.goOn, T.notThat, T.why, T.shorter];
    const own = myPhrases().filter((p) => !words.includes(p));
    const send = (text) => ({ label: text, run: () => turn.phrase(text) });
    const more = turn.more();
    const points = turn.points?.() ?? null;
    const context = manager.overview().find((p) => p.active)?.context;
    return { title: T.answer, items: [...(more ? [{ label: T.more(more.next, more.total), run: () => turn.showMore() }] : []), ...turn.offers().map((o) => ({ label: o.label, mark: true, run: () => turn.phrase(o.text) })), ...(points ? [{ label: T.points, detail: String(points.count), open: points.page }] : []), { label: T.repeat, run: () => turn.run({ intent: 'repeat' }) }, ...(context?.percent >= NEARLY_FULL ? [{ label: T.compact, detail: `${context.percent}%`, mark: true, run: () => turn.run({ intent: 'compact' }) }] : []), ...[...words, ...own].map(send), { label: T.next, run: () => turn.run({ intent: 'what_next' }) }, { label: T.keep, run: keepIt }] };
  }

  function keepIt() {
    const e = history.find({ project: manager.project(), kind: 'reply', limit: 1 })[0];
    if (e) history.star(e.id);
  }

  function kept() {
    const items = history.find({ starred: true, limit: 20 }).map((e) => ({ label: e.voice || e.text, detail: shortTime(e.at), run: () => showIt(e.text, e.voice) }));
    return { title: LISTS.kept, items: items.length ? items : [{ label: T.none }] };
  }

  function steps() {
    const items = manager.steps().reverse().map((s) => ({ label: s.summary || s.tool, detail: s.ms >= 1000 ? lasted(s.ms) : s.tool.slice(0, 12), run: () => showIt(`${s.tool}\n${s.summary}`) }));
    return { title: T.steps, items: items.length ? items : [{ label: T.none }] };
  }

  const MARK = { completed: '✓', in_progress: '›', pending: '·' };
  function todo() {
    const list = manager.overview().find((p) => p.active)?.todo;
    return { title: list ? `${T.todo} ${list.done}/${list.total}` : T.todo, items: list ? list.items.map((t) => ({ label: `${MARK[t.status]} ${t.text}`, run: () => showIt(t.text) })) : [{ label: T.none }] };
  }

  const commandList = () => ({
    title: LISTS.commands,
    items: commands.of(manager.project()).map((c) => ({ label: `/${c.name}`, detail: c.args ? '…' : '', open: () => ({ title: `/${c.name}`, text: [c.about, c.args].filter(Boolean).join('\n'), items: [{ label: T.go, run: () => turn.run({ intent: 'to_claude', project: null, text: `/${c.name}` }) }, { label: T.no, run: () => {} }] }) })),
  });

  // What the last answer changed, and taking it back: two presses, the first on a line that does nothing.
  function lastTurn() {
    const project = manager.project();
    const t = turnChanges.list(project)[0];
    if (!t) return { title: LISTS.lastTurn, items: [{ label: T.none }] };
    const files = t.files.map((f) => ({ label: f.path.split('/').at(-1), detail: countText(f) }));
    return { title: LISTS.lastTurn, items: [...(t.canUndo ? [{ label: t.undone ? T.putBack : T.takeBack, open: () => sureUndo(project, t) }] : []), ...files.slice(0, 20)] };
  }
  // Checkpoints: one is made on the first line, and picking another asks before the files go back to it.
  const markText = () => turnChanges.mark(manager.project()).then(() => pick('存好了。想回来的时候说“回到存档”。', 'Kept. Say “go back to the checkpoint” to return to it.'), (err) => err.message);
  const markName = (m) => `${shortTime(m.at)}${m.name ? ` ${m.name}` : ''}`;
  async function openMark(project, m) {
    const files = await turnChanges.since(project, m.id);
    if (!files.length) return () => ({ title: markName(m), text: T.sameAsMark, items: [{ label: T.no, run: () => {} }] });
    return () => ({
      title: T.sureBack,
      text: `${markName(m)}\n${pick(`${files.length} 个文件会变`, `${plural(files.length, 'file')} would change`)}\n${files.map((f) => f.path).slice(0, 5).join('\n')}`,
      items: [
        { label: T.no, run: () => {} },
        {
          label: T.goBack,
          run: async () => turn.announce(await turnChanges.backTo(project, m.id).then(({ files: n }) => pick(`回去了，${n} 个文件变回了那时的样子。`, `Back. ${n === 1 ? '1 file is' : `${n} files are`} as it was then.`), (err) => err.message)),
        },
      ],
    });
  }
  function marks() {
    const project = manager.project();
    return { title: LISTS.marks, items: [...turnChanges.marks(project).map((m) => ({ label: markName(m), load: () => openMark(project, m) })), { label: T.markNow, run: async () => turn.announce(await markText()) }] };
  }

  const sureUndo = (project, t) => ({
    title: t.undone ? T.sureRedo : T.sureUndo,
    text: t.files.map((f) => f.path).slice(0, 6).join('\n'),
    items: [
      { label: T.no, run: () => {} },
      {
        label: t.undone ? T.putBack : T.takeBack,
        run: async () => {
          const text = await turnChanges.undo(project, t.id).then((now) => (now.undone ? T.undone : T.redone), (err) => err.message);
          turn.announce(text);
        },
      },
    ],
  });
  // For "undo that": the question about the newest changes, or null when there are none.
  function undo() {
    const project = manager.project();
    const t = turnChanges?.list(project).find((x) => !x.undone);
    return t?.canUndo ? sureUndo(project, t) : null;
  }
  // The other way: only when the newest of them is one that was taken back.
  function redo() {
    const project = manager.project();
    const [t] = turnChanges?.list(project) ?? [];
    return t?.undone && t.canUndo ? sureUndo(project, t) : null;
  }

  function outside() {
    const items = history.find({ kind: 'outside', limit: 12 }).map((e) => ({ label: e.voice || e.text, detail: shortTime(e.at), run: () => showIt(e.text, e.voice) }));
    return { title: T.outside, items: items.length ? items : [{ label: T.none }] };
  }

  function recent() {
    const items = history.find({ kind: 'reply', limit: 12 }).map((e) => ({
      label: e.voice || e.text,
      detail: shortTime(e.at),
      run: () => showIt(e.text, e.voice),
    }));
    if (history.find({ starred: true, limit: 1 }).length) items.unshift({ label: LISTS.kept, open: kept });
    return { title: LISTS.recent, items: items.length ? items : [{ label: T.none }] };
  }

  const sure = () => ({ title: T.sure, items: [{ label: T.no, run: () => turn.run({ intent: 'status' }) }, { label: T.yes, run: () => turn.run({ intent: 'new_session' }) }] });

  // Files that changed since the last commit; picking one shows how it changed. Git is asked before the list opens.
  // From a list, which is there again afterwards.
  const showIt = (screen, voice) => (comeBack(), turn.reread(voice === undefined ? { screen } : { screen, voice }));
  const here = (project) => {
    const lost = goneFolder(project);
    if (lost) throw new Error(folderGone(project, lost)); // the menu shows it (menu.js)
  };
  async function openChanges() {
    const project = manager.project();
    here(project);
    const c = await changes.read(project);
    const all = c.files ?? [];
    const items = all.map((f) => ({ label: f.path.split('/').at(-1), detail: countText(f), run: async () => showIt(`${f.path}\n${(await changes.diff(project, f.path)).text}`) }));
    if (items.length) items[items.length > 20 ? 'unshift' : 'push'](say(T.ready, 'ready')); // the end of a long list is not on its first page
    return () => ({ title: c.branch ? `${T.changed} · ${c.branch}` : T.changed, items: items.length ? items : [{ label: c.ok ? T.noChanges : T.noGit }] });
  }

  // The last commits; one opens to its message and its files. "↑" is one that is not pushed.
  async function openLog() {
    const project = manager.project();
    here(project);
    const { ok, commits } = await changes.log(project);
    const items = commits.map((c) => ({ label: `${c.pushed === false ? '↑ ' : ''}${c.subject}`, detail: shortTime(c.at), run: async () => showIt(commitText(await changes.commit(project, c.hash))) }));
    const waiting = commits.filter((c) => c.pushed === false).length;
    if (waiting) items.unshift({ label: T.push(waiting), run: () => turn.run({ intent: 'to_claude', project: null, text: T.pushThem }) });
    return () => ({ title: T.commits, items: items.length ? items : [{ label: ok ? T.none : T.noGit }] });
  }

  // One that comes back keeps its days: it can only go. Another day is said: "把交周报的提醒改到周二".
  const later = (r, label, ms) => ({ label, detail: shortTime(new Date(Date.parse(r.at) + ms).toISOString()), run: () => void reminders.move(r.id, new Date(Date.parse(r.at) + ms)) });
  const drop = (r) => ({ title: r.every === undefined ? T.changeIt : T.dropIt, text: [r.about || T.timeUp, r.every === undefined ? '' : everyText(r.every)].filter(Boolean).join('\n'), items: [{ label: T.no, run: () => {} }, ...(r.every === undefined ? [later(r, T.hourLater, 3_600_000), later(r, T.dayLater, 86_400_000)] : []), { label: T.dropYes, run: () => void reminders.remove(r.id) }] });
  const timedRow = (r) => ({ label: r.about || T.timeUp, detail: `${r.project ? `${r.project} · ` : ''}${r.every === undefined ? shortTime(r.at) : `${everyText(r.every)} ${shortTime(r.at, new Date(r.at))}`}`, open: () => drop(r) });
  const mine = () => reminders?.list().filter((r) => !r.project) ?? [];
  // What Claude is to do at a set time: rows of the list "For Claude" (turn/queue.js).
  const timed = () => (reminders?.list() ?? []).filter((r) => r.project).map(timedRow);
  // The list "For me": their reminders, then what they noted without a time. on: only what is set for that day, whoever does it; ids: only these.
  function reminderList(on = null, ids = null) {
    const items = on || ids ? reminders.list().filter((r) => (!ids || ids.includes(r.id)) && (!on || new Date(r.at).toDateString() === on.toDateString())).map(timedRow) : [...mine().map(timedRow), ...notes()];
    return { title: LISTS.reminders, items: items.length ? items : [{ label: T.sayOne }] };
  }

  function talks() {
    const items = manager.talks().slice(0, 40).map((t) => ({ label: t.title, detail: t.current ? T.nowOn : `${t.own ? '' : `${T.fromPc} `}${shortTime(t.at)}`, run: () => turn.run({ intent: 'pick_up', session: t.id }) }));
    return { title: LISTS.talks, items: items.length ? items : [{ label: T.none }] };
  }

  // The model, the thinking and the plan of the active project. A choice restarts its process between two turns.
  function how() {
    const project = manager.project();
    const now = choices.get(project);
    const next = (list, value) => list[(list.indexOf(value) + 1) % list.length];
    return {
      title: T.how,
      items: [
        { label: T.model, detail: modelName(now.model), stay: () => void choices.set(project, { model: next(choices.models(), now.model) }) },
        { label: T.effort, detail: effortName(now.effort), stay: () => void choices.set(project, { effort: next([null, ...EFFORTS], now.effort) }) },
        { label: T.talk2, detail: talkName(now.talk), stay: () => void choices.set(project, { talk: next(TALKS, now.talk) }) },
        { label: T.tongue, detail: tongueName(now.tongue), stay: () => void choices.set(project, { tongue: next(TONGUES, now.tongue) }) },
        ...(confirm ? [{ label: T.confirm, detail: T.secs(confirm.get()), stay: () => confirm.set(next(confirm.choices, confirm.get())) }] : []),
        { label: T.calm, detail: now.calm ? T.on : T.off, stay: () => void choices.set(project, { calm: !now.calm }) },
        { label: T.check, detail: now.check ? T.on : T.off, stay: () => void choices.set(project, { check: !now.check }) },
        { label: T.plan, detail: now.plan ? T.on : T.off, stay: () => void choices.set(project, { plan: !now.plan }) },
      ],
    };
  }

  const talk = () => ({
    title: LISTS.talk,
    items: [
      { label: T.repeat, run: () => turn.run({ intent: 'repeat' }) },
      { label: T.readAll, run: () => turn.run({ intent: 'read_full' }) },
      { label: T.steps, detail: String(manager.steps().length), open: steps },
      ...(manager.overview().find((p) => p.active)?.todo ? [{ label: T.todo, open: todo }] : []),
      { label: T.progress, run: () => turn.run({ intent: 'status' }) },
      manager.overview().find((p) => p.active)?.busy ? say(T.howLong, 'how_long') : say(T.spent, 'spent'),
      { label: T.goOn, run: () => turn.run({ intent: 'continue' }) },
      { label: T.compact, run: () => turn.run({ intent: 'compact' }) },
      { label: T.branch, run: () => turn.run({ intent: 'branch_talk' }) },
      { label: T.pickUp, run: () => turn.run({ intent: 'pick_up' }) },
      { label: T.toPc, run: () => turn.run({ intent: 'to_pc' }) },
      { label: LISTS.talks, open: talks },
      ...(choices ? [{ label: T.how, detail: modelName(choices.get(manager.project()).model), open: how }] : []),
      { label: T.fresher, open: sure },
    ],
  });

  function today() {
    const sums = history.today();
    const line = (s) => ({ label: s.project, detail: `${pick(`${s.replies} 个`, String(s.replies))} · ${minutes(s.ms)}` });
    const limits = manager.limits().map((w) => ({ label: `${w.name} ${w.percent}%`, detail: w.resets }));
    if (!sums.length) return { title: T.today, items: [{ label: T.none }, ...limits] };
    const all = sums.reduce((a, s) => ({ project: T.total, replies: a.replies + s.replies, ms: a.ms + s.ms }), { replies: 0, ms: 0 });
    return { title: T.today, items: [...sums.map(line), ...(sums.length > 1 ? [line(all)] : []), ...limits] };
  }

  function showPhone() {
    const link = phone.link();
    if (link) ui.code(T.phone, link);
    else turn.reread({ screen: T.phoneOff, voice: T.phoneOff });
  }


  const scriptList = () => {
    const list = scripts?.(manager.project()) ?? [];
    return { title: LISTS.scripts, items: list.map((s) => ({ label: s.name, detail: s.command.split(' ')[0], run: () => turn.run({ intent: 'to_claude', project: null, text: runScript(s) }) })) };
  };

  // What can be said, by subject; an example says what it does, and one that needs nothing else can be tried.
  const exampleRow = (i) => ({ label: i.say, open: () => ({ title: T.help, text: `${i.say}\n${i.about}`, items: [{ label: T.gotIt, run: () => {} }, ...(i.go ? [{ label: T.tryIt, run: () => (comeBack(), turn.example(i.say)) }] : [])] }) });
  const help = () => ({
    title: T.help,
    items: [say(T.keys, 'keys'), ...examples().map((g) => ({
      label: g.title,
      open: () => ({ title: g.title, items: g.items.map(exampleRow) }),
    }))],
  });
  // Only the lines about something: null when there are none.
  const helpAbout = (words) => {
    const found = findExamples(words);
    return found.length ? () => ({ title: T.help, all: true, items: found.map(exampleRow) }) : null;
  };;

  // A row that does what a sentence does (turn/turn.js).
  const say = (label, intent, more = {}) => ({ label, run: () => (comeBack(), turn.run({ intent, ...more })) });
  const page = (label, items) => ({ label, open: () => ({ title: label, items: items() }) });
  const branchRows = () => [say(T.which, 'branches'), say(T.against, 'against'), ...(changes?.log ? [{ label: T.commits, load: openLog }] : []), say(T.remote, 'remote_news'), say(T.midway, 'midway'), say(T.stashes, 'stashes'), say(T.oldBranches, 'old_branches'), say(T.release, 'release')];
  const githubRows = () => [say(T.mine, 'my_pull'), say(T.ci, 'ci'), say('Issues', 'issues'), say('Pull requests', 'pulls'), say(T.onPc, 'open_web', { text: pick('打开 GitHub', 'open GitHub') })];
  const lookRows = () => [
    ...(docs?.some(manager.project()) ? [{ label: docs.title, open: () => docs.page(manager.project(), { menu: () => ({ open: openPage }), show: (text) => showIt(text), aloud: (text) => turn.readAloud(text), announce: (text) => turn.announce(text) }) }] : []),
    say(T.todos, 'todos'),
    say(T.size, 'overview'),
  ];
  const packageRows = () => [say(T.env, 'env'), say(T.versions, 'versions'), say(T.deps, 'deps'), say(T.licences, 'licences')];
  const pcRows = () => [say(T.servers, 'servers'), say(T.openFiles, 'open_files'), say(T.openPage, 'open_web', { text: pick('打开对话页面', 'open the page') }), say(T.toPc, 'to_pc'), say(T.pcBattery, 'pc_battery'), say(T.pcAwake, 'pc_awake'), say(T.lock, 'lock_pc')];

  const safetyRows = () => [say(T.openNow, 'what_open'), say(T.allowedToday, 'allowed'), { ...say(T.ruled, 'my_rules'), detail: rules?.active() ? T.on : '' }];

  // What they changed and whether it passes first; then what can be asked about the project, by subject, as in intent/examples.js.
  const code = () => ({
    title: LISTS.code,
    items: [
      say(T.next, 'what_next'),
      ...(changes ? [{ label: T.changed, load: openChanges }] : []),
      ...(turnChanges ? [{ label: LISTS.marks, detail: String(turnChanges.marks(manager.project()).length || ''), open: marks }] : []),
      ...(turnChanges?.list(manager.project()).length ? [{ label: LISTS.lastTurn, detail: String(turnChanges.list(manager.project())[0].files.length), open: lastTurn }] : []),
      say(T.checkup, 'checkup'),
      say(T.ready, 'ready'),
      say(T.tested, 'tests'),
      page(LISTS.branches, branchRows),
      page(LISTS.github, githubRows),
      page(LISTS.look, lookRows),
      page(LISTS.packages, packageRows),
      ...(scripts?.(manager.project()).length ? [{ label: LISTS.scripts, open: scriptList }] : []),
      ...(commands?.of(manager.project()).length ? [{ label: LISTS.commands, open: commandList }] : []),
    ],
  });

  const outsideRow = () => (history.find({ kind: 'outside', limit: 1 }).length ? { label: T.outside, mark: news().length > 0, open: () => (news().forEach((name) => turn.inbox.take(name)), outside()) } : null);

  // All that waits for them, over every project. The same rows are on top of the front list while there are any.
  function waiting() {
    const items = [
      ...extra.filter((row) => row.first).map((row) => row()),
      ...manager.overview().filter((p) => turn.inbox.has(p.name)).map((p) => ({ label: T.newAnswer(p.name), mark: true, run: () => turn.run(p.name === manager.project() ? { intent: 'repeat' } : { intent: 'switch_project', project: p.name }) })),
      news().length ? outsideRow() : null,
    ];
    return { title: T.waiting, all: true, items: items.filter(Boolean) };
  }

  function day() {
    const answers = history.today().reduce((n, s) => n + s.replies, 0);
    const items = [
      say(T.brief, 'brief'),
      reminders ? { label: LISTS.reminders, detail: mine().length ? shortTime(mine()[0].at) : '', open: () => reminderList() } : null,
      say(T.digest, 'digest'),
      say(T.week, 'week'),
      say(T.written, 'written'),
      say(T.loose, 'loose_ends'),
      say(T.standup, 'standup'),
      say(T.usage, 'usage'),
      { label: T.today, detail: pick(`${answers} 个回答`, plural(answers, 'answer')), open: today },
      outsideRow(),
    ];
    return { title: LISTS.day, items: items.filter(Boolean) };
  }

  function device() {
    const items = [
      { label: T.voice, detail: voicePref.get() ? T.on : T.off, stay: () => voicePref.set(!voicePref.get()) },
      quiet ? { label: T.quiet, detail: quiet.ends() ? shortTime(quiet.ends()) : quiet.get().on ? `${quiet.get().from}-${quiet.get().to}` : T.off, stay: () => (quiet.ends() ? quiet.until(null) : quiet.set({ on: !quiet.get().on })) } : null,
      page(LISTS.pc, pcRows),
      // The watch opens these two by itself on a press; `run` is for the row named aloud.
      { label: T.settings, flags: MENU_ITEM.SETTINGS, run: () => turn.run({ intent: 'watch_setting', project: null, text: 'watch settings' }) },
      { label: T.status, flags: MENU_ITEM.INFO, run: () => turn.run({ intent: 'watch_setting', project: null, text: 'watch status' }) },
      phone ? { label: T.phone, detail: phone.link() ? '' : T.off, run: () => showPhone() } : null,
      page(LISTS.safety, safetyRows),
    ];
    return { title: LISTS.device, items: items.filter(Boolean) };
  }

  // One key goes down this list, so it is kept short: what waits for them first, then the things done often, and the rest a step further in.
  function home() {
    const list = manager.overview();
    const items = [
      list.some((p) => p.active && p.busy) ? { label: T.stop, run: () => turn.run({ intent: 'stop' }) } : null,
      ...extra.filter((row) => row.first).map((row) => row()),
      news().length ? outsideRow() : null,
      { label: LISTS.projects, detail: manager.project(), mark: turn.inbox.projects().length > news().length, open: projects },
      { label: LISTS.phrases, open: phraseList },
      { label: LISTS.recent, open: recent },
      { label: LISTS.talk, open: talk },
      { label: LISTS.code, open: code },
      ...extra.filter((row) => !row.first).map((row) => row()),
      { label: LISTS.day, detail: mine().length ? shortTime(mine()[0].at) : '', open: day },
      { label: LISTS.device, open: device },
      { label: T.help, open: help },
    ];
    return { title: 'walkie', items: items.filter(Boolean) };
  }

  // A list by its key in names.js, or null when there is nothing on it now.
  function listOf(key) {
    if (key === 'queue') return extra.find((row) => row.key === key)?.()?.open ?? null;
    const rows = { branches: branchRows, github: githubRows, look: lookRows, packages: packageRows, pc: pcRows, safety: safetyRows }[key];
    if (rows) return () => ({ title: LISTS[key], items: rows() });
    const list = { home, projects, phrases: phraseList, recent, kept, talk, talks, code, marks: turnChanges ? marks : null, lastTurn, scripts: scriptList, commands: commandList, day, reminders: reminders ? () => reminderList() : null, device }[key];
    const has = {
      kept: () => history.find({ starred: true, limit: 1 }).length,
      marks: () => turnChanges?.marks(manager.project()).length,
      lastTurn: () => turnChanges?.list(manager.project()).length,
      scripts: () => scripts?.(manager.project()).length,
      commands: () => commands?.of(manager.project()).length,
    }[key];
    return list && (!has || has()) ? list : null;
  }

  return { waiting, listOf, todo, showPhone, openChanges, openLog, home, projects, recent, replies, undo, redo, help, helpAbout, reminderList, timed, marks: turnChanges ? marks : null, makeMark: markText, noMarks: () => T.noMarks };
}
