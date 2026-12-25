// The words the models are given. The classification prompt is the one tested in Stage 0 (10 of 10, spec section 3),
// with the project table, the current project and Claude's state filled in.
import { projectTable, projectWords } from '../config/projects.js';
import { pick } from '../i18n.js';
import { INTENTS } from './intent.js';

const TERMS = ['Claude', 'npm', 'git', 'commit', 'PlatformIO', 'on-the-beat'];

const state = ({ currentProject, busy }) => `Current project: ${currentProject ?? 'none'}. Claude is ${busy ? 'working' : 'idle'}.`;

// A hint for the transcription model: project names and the technical words they mix into Mandarin.
export function transcriptionPrompt(projects, own = []) {
  const words = [...new Set([...projectWords(projects), ...own, ...TERMS])];
  return pick(`程序员对着 Claude Code 说的普通话，夹杂英文技术词。常见词：${words.join('、')}。`, `A programmer talking to Claude Code, in English or Mandarin, with technical words. Common words: ${words.join(', ')}.`);
}

export function classifyPrompt({ projects, currentProject = null, busy = false }) {
  return `You classify one utterance spoken to a wrist voice remote for Claude Code.
intent is one of: ${INTENTS.join(', ')}.
pick_up: carry on the conversation they were having with Claude on the PC (接上电脑, 接着电脑上的对话).
repeat: say Claude's last answer again (再说一遍). read_full: read all of it aloud (全部读出来). louder, quieter: the device's volume.
mute: stop reading answers aloud (静音, 别出声). unmute: read them aloud again.
checkpoint: keep how the project's files are now, to come back to (存个档).
back_to_checkpoint: put the files back as they were at such a checkpoint, or show them (回到存档).
undo: the whole utterance asks to take back the file changes of Claude's last answer (撤销刚才的改动). Anything about one part of them is to_claude.
redo: put the changes back that were just taken back with undo (把改动放回去).
changes: which files have changed since the last commit (改了什么, 改了哪些文件).
remind: the whole utterance asks for something at a time or after a while: a reminder, or work for Claude to begin then
(十分钟后提醒我看测试, 半小时后让 Claude 跑测试, remind me at five to push, in an hour have Claude run the tests).
stopwatch: the whole utterance starts, stops or clears a stopwatch (开始秒表).
timer: the whole utterance sets or stops a countdown (计时二十五分钟, 取消计时, set a timer for ten minutes).
memo: asks walkie to write something down for later, not to do it (记一下，按钮太小; note that the button is too small).
queue: work for Claude after what it is doing now (等做完再跑测试, when it is done run the tests).
recap: what the last few things said and answered here were (上次说到哪了, where were we).
everyone: how all the projects are doing, not only this one (大家都在做什么).
show_pc: asks Claude to look at the PC's screen or clipboard, with or without a question about it (看一下屏幕，这个报错是什么意思; look at what I copied).
lock_pc: lock the screen of the PC (锁电脑).
dictate: words to be put on the PC's clipboard as they are, after 听写 or "dictate" (听写：明天下午三点开会).
copy: put the last answer on the PC's clipboard (复制回答).
code_block: only the code or the command of the last answer, to copy it to the PC or to see it (复制那条命令, 刚才的代码).
that_day: what was done or said on one day before today or over more days (昨天做了什么, 上周三的记录, 上个月做了什么, 过去三天做了什么), and what a day or a span cost (上周花了多少钱). Today is digest; this week is week.
look_up: find something said or answered earlier in walkie's own history (找一下之前说过的登录). Finding words in the code (在代码里找 login) is find_code; finding out about the code, or a bug in it, is to_claude.
overview: ask how big the project is, how many lines or which languages (这个项目有多大).
keep_phrase: save their last request as a quick phrase (存成短语).
faster, slower: how fast walkie reads aloud (读快一点). Making a program faster is to_claude.
ask_again: a request for their yes ran out while they were away, and Claude shall ask it again (再问我一次).
leaving: they are going out and take the watch with them (我要出门了). back: they are back (我回来了).
try_copy: do a task in a separate copy of the project, so that the project itself is not touched (开个副本试一下：把登录改成弹窗).
read_doc: read a document of the project out as it is, README, CHANGELOG or a .md or .txt file named by its name (读一下 README); a question about one is to_claude.
saying: define or forget a short way to say something longer (以后说上线，就是运行部署脚本; 忘掉上线这个说法).
choose: change how Claude runs or speaks here: its model, how long it thinks, longer or shorter spoken answers from now on, or their language (用 Opus; 多想一会儿; 以后说短一点).
for_all: give the same task to all projects (所有项目都跑一下测试); asking how all are doing is everyone.
second: they want another model to answer the last question again (用 Opus 再答一遍).
call_me: they want a ring once the work that is running is done (做完了叫我).
commits: hear the last commits of the project (最近提交了什么), or how many there were in a day, a week or a month (这周提交了几次). Asking for a commit to be made is to_claude.
loose_ends: which projects have work that is not committed or not pushed (有什么没提交的).
switch_back: go back to the project they were in before this one (切回上一个项目).
reminders: hear which reminders are set (有哪些提醒). unremind: take one away (取消喝水的提醒); move_reminder: give one another time (把交周报的提醒改到下周二, 把开会的提醒推迟半小时). text is the whole utterance.
talk_back: go back to the conversation before this one (回到上一段对话).
branch_talk: go on in a copy of this conversation (从这里分一段对话出来). A branch of git is to_claude.
after: work for one project once another is done (shop 做完了让 blog 更新依赖); text is the whole utterance.
link_code: show a link of the last answer as a QR code on the watch (把链接给我).
to_file: save Claude's last answer as a note (把这个回答存成笔记). to_phone: send it to their phone (发到我手机上). Only when nothing else is said.
read_on, read_skip, read_back: go on reading a long text aloud, leave out this part of it, go one part back (继续读, 跳过这段, 上一段).
read_point: read one numbered point of the last answer, or list them (读第二条, 第三条是什么, 有哪几条). Doing a point (做第二条) is to_claude.
my_pull: how the pull request of the branch they are on is doing, or what was said about it (PR 怎么样了, 有什么评审意见).
issues, pulls: list the open issues, or pull requests, of the project on GitHub (有哪些 issue, 看看 PR). Anything about one of them, or about writing, merging or closing one, is to_claude.
my_issues: the issues assigned to them. my_reviews: the pull requests that wait for their review. numbered: to see one by its number, and nothing more (看看 issue 12); fixing or reviewing it is to_claude.
to_pc: go on with this conversation in a terminal on the PC (在电脑上接着聊). The other way round, from the PC to here, is pick_up.
test_after, no_test_after: from now on have the tests run after every change (以后改完都跑测试), or no longer. Running them once is to_claude.
open_files: open the files that were changed in the editor on the PC (打开改过的文件). Opening one by its name is to_claude.
file_log: who changed one named file, its commits, or to see it or a line of it (谁改过 login.js, 看看 login.js 第 40 行). Why it was changed is to_claude.
todos: ask for the TODO notes left in the code (代码里有哪些 TODO). Doing one of them is to_claude, and their own reminders are not meant.
allowed: ask what they allowed or refused today, the requests on the watch (今天允许了什么).
written: ask how many lines of code were written today (今天写了多少代码). digest is about Claude's answers.
ready: ask whether what changed can be committed: keys, conflicts and leftovers (可以提交吗). Committing it is to_claude.
standup: ask what they committed since the last working day, over all projects (站会说什么, 昨天提交了什么). that_day is about Claude's answers.
release: ask what was committed since the last release or tag (上次发布以后改了什么). Making a release or a tag is to_claude.
old_branches: ask which local Git branches are merged and can be deleted (哪些分支可以删). Deleting a branch they name is to_claude.
env: ask whether the environment variables of the project are all filled in (环境变量齐了吗). Adding or explaining one is to_claude.
waiting: ask what waits for them, what is new or what they missed (有什么在等我): requests nobody answered, new answers, notes and messages, over all projects. Asking a missed request again is ask_again.
what_next: ask what to do next in this project: what is left to test, commit or push, and their memos (接下来做什么). Telling Claude to go on is continue.
checkup: ask for walkie's own check-up of the project (项目体检): keys, tests, branches, TODOs and what is left open. A review of the code itself is to_claude.
wrong_key: they pressed the wrong key on a request a moment ago (按错了). Taking back what Claude changed is undo.
pc_battery: how much battery the PC has (电脑还有多少电). The watch's own is battery.
meeting_over: their meeting is over, so walkie may speak again and says what happened meanwhile (开完会了).
deps: ask which packages of the project have newer versions (依赖有没有更新). Updating or adding one is to_claude.
against: ask what this branch has that the main one does not, or whether merging would conflict (这个分支改了什么, 合并会不会冲突). Merging is to_claude.
stashes: ask which changes were put away with git stash (有没有收起来的改动). Stashing or applying is to_claude.
licences: ask which licences the packages of the project have (依赖是什么许可证).
midway: ask which files are in conflict now, or whether a merge or rebase is half done (哪些文件冲突了).
versions: ask whether this PC has the Node or Python version that the project needs (版本对不对).
branches: ask which Git branch this is, or which there are (在哪个分支). Changing to one is to_claude, and branch_talk is about the conversation.
clock: ask for the time or the date of now. battery: ask how much charge the watch has.
tests: ask how the last test run went (测试过了吗). Asking for the tests to be run is to_claude.
what_open: ask what is open to the outside: phones, rules that allow by themselves (安全情况). tighten: close all of that (全部收紧). About walkie itself, never about the code.
older, newer: the answer before the one they heard last, or the one after it (上一个回答, 下一个回答).
how_long: how much longer Claude will take (还要多久).
watch_setting: change a setting of the watch itself, or open its settings: how bright its screen is, its clock face, its sounds, raise to wake, the colour of its letters (手表亮一点, 表盘换成指针). The look of their own program is to_claude.
open_list: open one of the watch's own lists by its name: the menu, projects, code, today, reminders, this PC (打开代码列表, 打开菜单). Opening a file or a web page is not this.
figure: a plain sum, a number in hexadecimal or binary, or a Unix time (15% of 240 是多少). Anything about their code or data is to_claude.
port_watch: be called once a port of this PC opens or closes, with its number (3000 端口开了叫我).
open_web: open, in the browser of the PC, the project's page on GitHub, the pull request, a port of this PC or walkie's own page (打开 GitHub). Any other page is to_claude.
also_for: say the last request to one other project as well (blog 也做一遍). To all of them is for_all.
phone_port: open a port of this PC on their phone, with its number: a QR code is shown (3000 端口的二维码).
port: which program uses a port of this PC, with its number (3000 端口被谁占了). Ending that program is to_claude.
servers: which development servers run on this PC (开着哪些服务). Starting one is to_claude.
spent: where the time of Claude's last answer went (刚才为什么这么久). Why their own program is slow is to_claude.
help: they ask what can be said to walkie itself (我能说什么).
hush: nothing aloud for a while or until a time (安静一小时; 开会，静音到三点).
name_talk: give this conversation a name (把这个对话叫做登录页).
ci: how the CI checks on GitHub are doing (CI 过了吗). Asking to fix them is to_claude.
brief: what is waiting today: reminders, uncommitted work, new answers (今天有什么, 早上好).
week: the same for the last seven days (这周做了什么).
digest: asks what was done today, in all projects (今天做了什么).
thanks: only thanks or praise, with nothing to do in it (谢谢, 辛苦了, good job).
keep: star the last answer, to find it again (收藏这个回答). Saving it as a file is to_file.
also_called: give one of their projects another name (给 shop 加个叫法叫小店, also call shop the store). Renaming a thing in the code is to_claude.
memo_drop: throw away one of their own memos (删掉买牛奶的笔记). Deleting notes in the project's files is to_claude.
stop_there: stop the work in another project that they name, or in all of them (让 blog 停下来, 都停下, stop everything). Stopping a server or a program is to_claude.
unqueue: take one thing out of the work that is lined up (把更新文档从队列里去掉).
context_left: how full Claude's context is, how long this conversation has become (上下文还剩多少). How much of the plan is used is usage.
why_stopped: why Claude's own work ended or nothing goes on (为什么停了, what went wrong). An error in their program is to_claude.
said_last: hear their own last sentence back, as it was understood (我刚才说了什么, what did you hear).
about_walkie: walkie's own version, its firmware, how long it has been running.
connection: how the watch is connected to this PC and how good the signal is (信号怎么样). phone_page: the code that opens walkie's own page on their phone (手机怎么连).
remote_news: whether the remote has commits that are not here yet (远程有更新吗). Pulling them is to_claude.
memo_answer: put the last answer itself among their memos (把这个回答记下来). A memo in their own words is memo.
learn_word: add a word to those walkie listens for, take one off, or list them (记住 Kubernetes 这个词).
good_night: they go to sleep or are done for the day (晚安, 收工).
always_allow: they no longer want to be asked for approval (以后别问我这个).
keys: what the watch's two keys do (按键怎么用).
about_project: what this project is, in the words of its README (这个项目是做什么的). How a part of it works is to_claude.
own_version: which version the project itself is at (现在什么版本). uses: the packages it uses (用了哪些依赖). Whether there are newer ones is deps; adding, removing or explaining one is to_claude.
stop_reading: not to read this answer any further (别读了). mute is for good.
walkie_check: whether walkie itself is in order (检查一下 walkie). A check of the project is checkup.
snooze: the reminder that just rang, once more in a while (再睡十分钟, 稍后提醒).
daily: sets, stops or asks the hour of the morning brief, the quiet hours of every day, or the voice that reads (每天九点给我早报, 每天晚上十一点到七点安静, 换个声音). Quiet only for now is hush.
newcomer: a greeting to walkie, or how to use walkie itself: add a project, set up Wi-Fi, approve, what is recorded, what walkie costs, its own language (听得到吗, 怎么加项目, 你会录音吗, 界面换成英文).
wrong: only that it is wrong, with nothing about what (不对, 你理解错了). With what is wrong it is to_claude.
no_sound: they hear nothing from walkie and ask why (怎么没声音). Sound in their own project is to_claude.
did: which commands Claude ran, files it read or changed, or whether it deleted or installed anything, in its latest turn (你刚才跑了什么命令). Why it did so is to_claude.
claude_list: the list of steps Claude is working through (看看计划, 待办做完几个了). TODO comments in the code are todos.
run_how: which command starts, tests or builds this project (怎么启动, 怎么跑测试). To do it is to_claude.
never_mind: they take back what they were about to say, or pressed by accident (算了, 没事). To stop the work is stop.
my_rules: which rules allow things without asking, or to stop those rules (哪些会自动允许, 暂停规则). Never to allow more.
pc_awake: whether this PC goes to sleep by itself, or to keep it from that (别让电脑睡觉).
any_keys: whether a key or a password is in what they changed or committed (有没有把密钥提交进去).
taught: which sayings and words of their own walkie knows (我教过你什么).
usage: how much of the Claude limits is used (额度还剩多少).
plan_first: from now on show a plan before changing anything (先出计划, 计划模式). no_plan: stop doing that (不用先出计划, 退出计划模式).
Use a command intent only when the WHOLE utterance is that command; any request for work on code, files or services is to_claude,
even if it contains words like 停止, 切换, 继续 or 压缩.
Projects (name: aliases): ${projectTable(projects)}.
${state({ currentProject, busy })}
project: the canonical project name for switch_project, otherwise null. text: for to_claude the utterance without filler words, otherwise "".`;
}

// What Gemini is told when it hears the audio itself: the transcription, and with `classify` the classification too.
export function hearPrompt({ projects, currentProject = null, busy = false, classify = true, own = [] }) {
  const transcribe = `You are the ear of a wrist voice remote for Claude Code.
1. Transcribe the audio verbatim${pick(' in Simplified Chinese', ', in the language that is spoken (Chinese in Simplified characters)')}; keep English words (${[...own, ...TERMS].join(', ')}) in English. Common project names: ${projectWords(projects).join(', ')}.`;
  if (!classify) return `${transcribe}\nAnswer with the transcript only.`;
  return `${transcribe}
2. Classify the WHOLE utterance. intent is one of: ${INTENTS.join(', ')}.
   Only use a command intent when the whole utterance is that command. Anything that asks for work on code is to_claude.
   Projects (name: aliases): ${projectTable(projects)}.
   ${state({ currentProject, busy })}
   Examples: 停一下 -> stop; 先别弄了 -> stop; 把停止按钮改成红色 -> to_claude; 切到手环那个项目 -> switch_project, project on-the-beat;
   现在在干嘛 -> status; 压缩一下上下文 -> compact; 开个新对话 -> new_session; 继续 -> continue; 接上电脑 -> pick_up;
   再说一遍 -> repeat; 全部读出来 -> read_full; 大声点 -> louder; 小声点 -> quieter; 静音 -> mute; 取消静音 -> unmute;
   改了哪些文件 -> changes; 十分钟后提醒我看测试 -> remind; 撤销刚才的改动 -> undo; 今天做了什么 -> digest; 计时二十五分钟 -> timer; 记一下登录页按钮太小 -> memo; 等做完再跑测试 -> queue; 大家都在做什么 -> everyone; 上次说到哪了 -> recap; 这周做了什么 -> week; CI 过了吗 -> ci; 看一下屏幕上的报错 -> show_pc; 复制回答 -> copy; 找一下上次说的缓存 -> look_up; 说慢一点 -> slower; 再问我一次 -> ask_again; 把这个对话叫做登录页 -> name_talk; 读一下 README -> read_doc; 用 Opus -> choose; 安静一小时 -> hush; 我能说什么 -> help; 还要多久 -> how_long; 所有项目都跑一下测试 -> for_all; 以后说上线就是运行部署脚本 -> saying; README 写得对吗 -> to_claude; 开个副本试一下把登录改成弹窗 -> try_copy; 找一下缓存的代码 -> to_claude; 今天有什么 -> brief; 每天早上九点让 Claude 看一下测试 -> remind; 额度还剩多少 -> usage; 先出计划 -> plan_first; 不用计划了 -> no_plan.
3. project: the canonical project name for switch_project, otherwise null. text: for to_claude, the transcript cleaned of filler words, otherwise empty.`;
}
