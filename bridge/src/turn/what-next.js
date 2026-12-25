// "接下来做什么", "what next": what this project is waiting for, the step that comes first on top. All of it is read here, from Git, the last test run and
// their memos, so it costs nothing and is there at once. A row either asks walkie something or gives Claude a sentence, which needs its yes as ever.
import { pick, plural, strings } from '../i18n.js';

const MEMOS = 3;
const T = strings({
  title: ['接下来', 'What next'],
  busy: ['Claude 还在做，等它做完再看。', 'Claude is still at work. Ask again when it is done.'],
  clean: ['这个项目收拾好了，可以从 TODO 或者 issue 里挑一件。', 'Nothing is left open here. You could pick a TODO or an issue.'],
  noGit: ['这个项目不在 Git 里，看不出有什么没收尾。', 'This project is not in Git, so what is left open cannot be seen.'],
  clash: ['解决冲突', 'Solve the conflicts'],
  fix: ['修好没过的测试', 'Fix the failing tests'],
  test: ['跑一遍测试', 'Run the tests'],
  look: ['看看能不能提交', 'See whether it can be committed'],
  commit: ['提交改动', 'Commit the changes'],
  see: ['看改了哪些文件', 'See which files changed'],
  push: ['推送提交', 'Push the commits'],
  pull: ['拿远端的新提交', 'Take in what is new'],
  mine: ['看看这个分支的 PR', "Look at this branch's pull request"],
  plan: ['做完计划里剩下的', 'Finish the plan'],
  memo: ['记的事', 'note'],
  todos: ['看看代码里的 TODO', 'Look at the TODOs in the code'],
  issues: ['看看有哪些 issue', 'Look at the open issues'],
});

// changes: readChanges. tests: what the last run printed, or null. todo: Claude's list, or null. memos: [{text}] of this project. canTest, canPush: as in
// next-steps.js. busy: Claude is at work. Gives [{label, detail, first, ask | say}]: `ask` is for Claude, `say` for walkie, `first` how to say it aloud, `same` that it is about the row before it.
export function whatNext({ changes = { ok: false, files: [] }, tests = null, todo = null, memos = [], canTest = false, canPush = false }) {
  const rows = [];
  const add = (label, detail, first, how) => rows.push({ label, detail: String(detail ?? ''), first, ...how });
  const files = changes.ok ? changes.files.length + (changes.more ?? 0) : 0;
  const clash = changes.ok ? changes.files.filter((f) => f.kind === 'conflict').length : 0;
  if (clash) add(T.clash, clash, pick(`先解决 ${clash} 个文件里的冲突。`, `First, solve the conflicts in ${plural(clash, 'file')}.`), { say: pick('哪些文件冲突了', 'which files are in conflict') });
  if (tests?.failed) add(T.fix, tests.failed, pick(`先修好 ${tests.failed} 个没过的测试。`, `First, fix the ${plural(tests.failed, 'failing test')}.`), { ask: pick('把没过的测试修好', 'Fix the failing tests') });
  if (files && !clash) {
    const tested = tests && !tests.stale && !tests.failed;
    if (canTest && !tested && !tests?.failed) add(T.test, '', pick('先跑一遍测试，改动之后还没见到结果。', 'First, run the tests: no result was seen since the changes.'), { ask: pick('跑一遍测试', 'Run the tests') });
    add(T.look, files, pick(`有 ${files} 个文件没提交，先看看能不能提交。`, `${plural(files, 'file')} not committed. First, see whether that is ready.`), { say: pick('可以提交吗', 'can I commit') });
    if (!tests?.failed) add(T.commit, files, pick(`把 ${files} 个没提交的文件提交掉。`, `Commit ${files === 1 ? 'the file that is' : `the ${files} files that are`} not committed.`), { ask: pick('提交这次改动', 'Commit this change'), same: true });
    add(T.see, '', '', { say: pick('改了什么', 'what changed'), same: true });
  }
  if (todo && todo.done < todo.total) add(T.plan, `${todo.done}/${todo.total}`, pick(`Claude 的计划还剩 ${todo.total - todo.done} 步，先让它做完。`, `Claude's plan has ${plural(todo.total - todo.done, 'step')} left. First, have it finish.`), { ask: pick('把计划里剩下的做完', 'Finish what is left of your plan') });
  if (changes.ok && changes.behind) add(T.pull, changes.behind, pick(`远端有 ${changes.behind} 个新提交，先拿下来。`, `The remote has ${plural(changes.behind, 'new commit')}. Take those in first.`), { ask: pick('把远端的新提交拉下来。有没提交的改动就先告诉我，不要丢掉。', 'Pull what is new on the remote. If there is work that is not committed, tell me first and do not drop it.') });
  if (changes.ok && changes.ahead && canPush) add(T.push, changes.ahead, pick(`有 ${changes.ahead} 个提交还没推送。`, `${plural(changes.ahead, 'commit')} not pushed yet.`), { ask: pick('把还没推送的提交推送上去。', 'Push the commits that are not pushed yet.') });
  if (changes.ok && !files && !changes.ahead && canPush && changes.branch && !/^(?:main|master|trunk|develop|\(.*)$/.test(changes.branch)) add(T.mine, '', pick('改动都提交了，看看这个分支的 PR。', 'Everything is committed. Look at the pull request of this branch.'), { say: pick('PR 怎么样了', 'how is my PR') });
  for (const m of memos.slice(0, MEMOS)) add(m.text, T.memo, pick(`你记过一件事：${m.text}`, `You noted this: ${m.text}`), { ask: m.text });
  const open = rows.length;
  add(T.todos, '', '', { say: pick('代码里有哪些 TODO', 'any TODOs') });
  if (canPush) add(T.issues, '', '', { say: pick('有哪些 issue', 'open issues') });
  return { rows, open };
}

// The same for the terminal, right after a check-up ({id, label, state} each): what is bad comes first, and commits it has looked at can go ahead. Whether
// the tests passed is not known there, so nothing is said about them. Null when nothing is open.
export function nextLine(checked, facts) {
  const bad = checked.find((r) => r.state === 'bad');
  if (bad) return pick(`先处理「${bad.label}」。`, `First, put right "${bad.label}".`);
  const { rows, open } = whatNext(facts);
  const looked = checked.some((r) => r.id === 'ready' && r.state === 'good');
  return rows.slice(0, open).find((r) => !(looked && r.label === T.look))?.first ?? null;
}

// {voice, page} for `offer` in turn/turn.js. ask(text): to Claude. say(sentence): as if they had said it.
export function nextText(facts, { ask, say }) {
  if (facts.busy) return { voice: T.busy };
  const { rows, open } = whatNext(facts);
  const more = rows.slice(0, open).filter((r) => !r.same).length - 1;
  const voice = open ? `${rows[0].first}${more > 0 ? pick(`后面还有 ${more} 件。`, ` ${plural(more, 'thing')} after that.`) : ''}` : facts.changes?.ok ? T.clean : T.noGit;
  return { voice, page: () => ({ title: T.title, items: rows.map((r) => ({ label: r.label, detail: r.detail, run: () => (r.ask ? ask(r.ask) : say(r.say)) })) }) };
}
