// The voice turn (spec 4): everything between the front key and Claude, and between Claude and the speaker. It listens to the
// device (takes, keys, answers to approvals), to the speech chain, to the session manager and to the approvals queue, and
// decides what the screen shows and what is said. How a provider is asked and how a process is run are not its business.
//
//   a take      TRANSCRIBING, then CONFIRM (the words for confirmMs while the intent is worked out; the side key cancels),
//               then manager.handle
//   the manager WORKING, REPLY (and the voice), ERROR, IDLE
//   approvals   the APPROVAL screen; the keys answer it, and a held front key adds a spoken reason to a denial
//
// It says one thing about itself: 'heard', with the speech chain's result for each take that was heard ({status: 'ok', transcript,
// intent, ...} or {status: 'unclear', reason}); a take that was cancelled is not heard. And 'sent' {project, text, via}, for words that
// went to Claude: by voice, or by run() from the list on the S3 or the page.
//
// Projects in the background: what they answer waits in the inbox, with a sound and a line under the clock, until they turn to it.
//
// Takes are heard one at a time, in the order they were made. A reply that is being spoken ends when they start to talk, and
// one that comes in while they talk waits for them to finish: the mic would hear it.
import { EventEmitter } from 'node:events';
import { folderGone } from '../config/projects.js';
import { spentText } from '../claude/spent.js';
import { readOpenWeb } from '../desktop/open-web.js';
import { readPhonePort, readPort } from '../desktop/ports.js';
import { LISTS, readList } from '../ui/names.js';
import { changeWatch, readWatchSetting } from '../device/watch-settings.js';
import { readAlsoFor } from './also-for.js';
import { readFigure } from './figure.js';
import { createPortWatch, readPortWatch } from './port-watch.js';
import { TakeCollector } from '../audio/takes.js';
import { pick, plural, spaced, strings } from '../i18n.js';
import { FLAG } from '../link/frame.js';
import { CHIME, UI_STATE } from '../link/messages.js';
import { isAbort } from '../speech/errors.js';
import { failureTone } from '../speech/speech.js';
import { createInbox } from './inbox.js';
import { linkCode } from './links.js';
import { createReader } from './reader.js';
import { everyText, minutesOf } from './every.js';
import { readAfter } from './after.js';
import { createWhyStopped } from './why-stopped.js';
import { learnWord, readLearnWord } from './learn-word.js';
import { readHelpAbout } from '../intent/examples.js';
import { readStopThere } from './stop-there.js';
import { readAlsoCalled } from './also-called.js';
import { answerPoints, pointsOf, pointsPage, readPoints } from './points.js';
import { movedTo, onlyDay, readDayOf, readMove, readWhenOf, sameDay } from './move-reminder.js';
import { meant, readUnremind } from './unremind.js';
import { LIMITS } from '../link/messages.js';
import { partsOf } from '../ui/parts.js';
import { asksSafe, asksTime, asksWhat, asksWhy, leftText, whatText, safeText, saysYes, whyText, yesText } from '../perm/why.js';
import { readTryCopy } from '../git/copies.js';
import { readTalkName } from '../handoff/names.js';
import { fixedPhrase, withoutLead } from '../intent/phrases.js';
import { readSaying } from '../intent/sayings.js';
import { applyChoice, readChoice } from '../config/choose.js';
import { createWaiting, forAllPage, readForAll } from './all.js';
import { readDocName } from './docs.js';
import { createCallMe, readCallMe } from './call-me.js';
import { batteryText, timeText } from './glance.js';
import { howLong, sinceSaid } from './how-long.js';
import { testsList, testsSpoken, testsWarning } from '../claude/tests.js';
import { createSecond } from './second.js';
import { hasTests, nextSteps } from './next-steps.js';
import { readOffers } from './offers.js';
import { answerNewcomer, readNewcomer } from './newcomer.js';
import { readNumbered } from '../git/github.js';
import { readCommitSpan } from '../git/log.js';
import { whySilent } from './no-sound.js';
import { awakeSaid, readAwake } from '../desktop/awake.js';
import { readRulesAsked, rulesSaid, stopRules } from '../perm/rules-said.js';
import { taught } from './taught.js';
import { codeBlock, readCodeBlock } from './code-block.js';
import { readRunHow, runHow } from './run-how.js';
import { didText, readDid } from './what-it-did.js';
import { readWish } from './wish.js';
import { readDaily, setDaily } from './daily.js';
import { keysHelp } from './keys.js';
import { createWake, isWake, readSnooze } from './wake.js';
import { walkieCheck } from './walkie-check.js';
import { readTwo } from './two-things.js';
import { namelessWays, readElsewhere, readSwitchThen } from './elsewhere.js';
import { readFileChange, readFileLine, readFileLog, readFileShow } from './file-log.js';
import { readFindCode } from './find-code.js';
import { lookUp, readLookUp } from './look-up.js';
import { readCost, readSpan, readThatDay, thatCost, thatDay, thatSpan } from './that-day.js';
import { readDictation, readShow } from '../desktop/pc.js';
import { CORRECT_MS, meantText, readCorrection, ruleOffer } from './correct.js';
import { readUnqueue, readLater } from './queue.js';
import { ASKS_MEMO, readMemo, readMemoDrop } from './memos.js';
import { addsTime, asksTimer, forClaude, parseReminder, parseStopwatch, parseTimer, readHush } from './when.js';

const INSTEAD = [/^(?:停(?:下来|一下|下|止)?|(?:先)?别(?:做|弄|改|搞|写)了)[\s,，。.、]+(?:而是|换成)?(.{2,})$/s, /^stop(?: that| it)?[\s]*[,.;][\s]*(?:and |instead )?(.{3,})$/is];
// What they want in place of what Claude is doing, out of "停下，先修登录页", or null.
const instead = (text) => {
  const m = INSTEAD.map((p) => p.exec(String(text ?? '').trim())).find(Boolean);
  return m ? m[1].trim() : null;
};

export const SAY_AGAIN = '没听清，再说一次';
const TEXT = strings({ again: [SAY_AGAIN, 'I did not catch that. Say it again.'], thinking: ['思考中', 'Thinking'],
  nextDue: [(at, work) => `${at} ${work ? 'Claude 开工' : '提醒'}`, (at, work) => `${at} ${work ? 'Claude starts' : 'reminder'}`],
  whichTimer: ['计时多久？说“计时二十五分钟”，最短一分钟，最长四个小时。', 'For how long? Say "set a timer for 25 minutes": from one minute up to four hours.'],
  noTimer: ['手表上的固件还没有计时器。', 'The firmware on the walkie has no timer.'],
  timerSet: [(n) => `好，计时 ${n} 分钟。`, (n) => `OK, ${plural(n, 'minute')} from now.`],
  timerLeft: [(ms) => (ms < 60_000 ? `还剩 ${Math.ceil(ms / 1000)} 秒。` : `还剩 ${Math.round(ms / 60_000)} 分钟，${clockText(new Date(Date.now() + ms), new Date()).trim()} 响。`), (ms) => (ms < 60_000 ? `${plural(Math.ceil(ms / 1000), 'second')} left.` : `${plural(Math.round(ms / 60_000), 'minute')} left, it rings at ${clockText(new Date(Date.now() + ms), new Date()).trim()}.`)],
  noTimerHere: ['没有从这里定的计时。在手表上定的，看表盘。', 'No timer was set from here. One that was set on the watch shows on its clock.'],
  timerOff: ['计时停了。', 'The timer is off.'],
  whatDictate: ['说“听写”，再说要放到剪贴板里的话。', 'Say "dictate", then the words for the clipboard.'],
  willCallAll: [(n) => (n === 1 ? '好，在做的只有一个，做完了叫你。' : `好，${n} 个项目都做完了叫你。`), (n) => (n === 1 ? 'OK, only one is at work. I will call you when it is done.' : `OK, I will call you when all ${n} projects are done.`)],
  starred: ['收藏好了。说“看看收藏”能找到。', 'Kept. Say "my starred answers" to find it.'],
  dropped: ['提醒取消了', 'Reminder gone'],
  fine: ['知道了', 'OK'],
  backAgain: ['放回去', 'Put it back'],
  putBack: [(about) => `好，${about || '那个提醒'}放回去了。`, (about) => `OK, ${about ? `the reminder “${about}”` : 'that reminder'} is back.`],
  memoDropped: ['笔记删掉了', 'Note gone'],
  memoGone: [(text) => `好，「${text.slice(0, 40)}」删掉了。`, (text) => `OK, the note “${text.slice(0, 40)}” is gone.`],
  memoBack: ['好，放回去了。', 'OK, it is back.'],
  noneAbout: [(about) => `没有${about}的提醒。`, (about) => `There is no reminder about ${about}.`],
  stoppedThere: [(names) => `${names.join('、')} 停下了。`, (names) => `Stopped ${names.join(', ')}.`],
  noneBusy: ['现在没有项目在做事。', 'No project is busy.'],
  notBusy: [(name) => `${name} 现在没在做事。`, (name) => `${name} is not busy.`],
  unqueuedTitle: ['不排了', 'Not lined up'],
  unqueued: [(text) => `好，「${text.slice(0, 40)}」不做了。`, (text) => `OK, “${text.slice(0, 40)}” will not be done.`],
  noContext: ['还没有这个数字，Claude 回答一次以后才有。', 'There is no figure yet. It comes with an answer of Claude.'],
  contextTokens: [(k) => `用了大约 ${k} 千个 token。`, (k) => `About ${k} thousand tokens are used.`],
  contextUsed: [(n) => `上下文用了 ${n}%，还不用压缩。`, (n) => `The context is ${n}% full. No need to compact it yet.`],
  contextFull: [(n) => `上下文用了 ${n}%，要压缩吗？`, (n) => `The context is ${n}% full. Compact it?`],
  contextTitle: ['上下文', 'Context'],
  squeeze: ['压缩', 'Compact it'],
  brokeOff: ['出错停下了', 'stopped with an error'],
  wasStopped: ['被停下了', 'was stopped'],
  lastSaid: [(text) => `你说的是：${text}`, (text) => `You said: ${text}`],
  saidNothing: ['在这个项目里还没说过什么。', 'You have not said anything in this project yet.'],
  firmwareIs: [(v) => `手表固件是 ${v}。`, (v) => `The watch has firmware ${v}.`],
  noFirmware: ['手表没连上，不知道固件版本。', 'The watch is not connected, so its firmware is unknown.'],
  firmwareNew: [(v) => `有新的固件 ${v}，要插线更新。`, (v) => `There is newer firmware, ${v}. It is written over the cable.`],
  upFor: [
    (min) => `walkie 已经开了 ${min < 60 ? `${min} 分钟` : min < 2880 ? `${Math.round(min / 60)} 小时` : `${Math.round(min / 1440)} 天`}。`,
    (min) => `walkie has been running for ${min < 60 ? plural(min, 'minute') : min < 2880 ? plural(Math.round(min / 60), 'hour') : plural(Math.round(min / 1440), 'day')}.`,
  ],
  howUpdate: ['看有没有新版本：在电脑上运行 walkie update。', 'To look for a new version, run walkie update on the PC.'],
  notConnected: ['手表现在没连着电脑。', 'The watch is not connected to the PC now.'],
  byCable: ['手表用数据线连着，不走 Wi-Fi。', 'The watch is on the cable, not on Wi-Fi.'],
  byAir: ['手表走 Wi-Fi，经过中继连着。', 'The watch is on Wi-Fi, through the relay.'],
  byWifi: [
    (n, dbm) => `手表走 Wi-Fi，信号${['很好', '还行', '比较弱，可能会慢', '很弱，离路由器近一点'][n]}（${dbm} dBm）。`,
    (n, dbm) => `The watch is on Wi-Fi and the signal is ${['good', 'fair', 'weak, so it may be slow', 'very weak: go nearer to the router'][n]} (${dbm} dBm).`,
  ],
  noPhonePage: ['这里没有给手机的页面。', 'There is no page for a phone here.'],
  alwaysWhere: ['少问几次要加一条允许规则，只能在电脑的网页上加：设置里的「审批规则」。手表上不能加，免得捡到手表的人也能加。', 'To be asked less, add an allow rule. That is done on the page on your PC, in the settings under Approval rules, and never from the watch, so that nobody who finds the watch can do it.'],
  alwaysNow: ['这一次还是要按键允许。', 'This one still needs the key.'],
  snoozed: [(n, about) => `好，${n} 分钟后再提醒你${about}。`, (n, about) => `OK, again in ${n} min${about ? `: ${about}` : ''}.`],
  alarmSet: [(at) => `好，闹钟定在${/^\d/.test(at.trim()) ? ' ' : ''}${at.trim()}。安静时段也会响，按正面键停。`, (at) => `OK, the alarm is set for ${at.trim()}. It rings in quiet hours too, until you press the front key.`],
  noMoreOfThis: ['好，这次不读了。以后都不要读，就说“静音”。', 'OK, no more of this one. To turn reading off for good, say “mute”.'],
  noteWhat: ['记什么？按住说。', 'What shall I note? Hold the key and say it.'],
  wrongHow: ['停了。哪里不对？按住说。', 'Stopped. What is wrong? Hold the key and say it.'],
  requestFirst: ['先看这个请求。', 'This request first.'],
  timerMore: [(m) => `好，还有 ${m} 分钟。`, (m) => `OK, ${m} minutes left now.`],
  listAt: [(l, next) => `${l.total} 步做完了 ${l.done} 步。现在：${l.now}。${next ? `接下来：${next}。` : ''}`, (l, next) => `${l.done} of ${l.total} steps done. Now: ${l.now}.${next ? ` Then: ${next}.` : ''}`],
  listDone: [(n) => `${n} 步都做完了。`, (n) => `All ${n} steps are done.`],
  noWords: ['没听清，再说一次。', 'I did not catch that. Say it again.'],
  maySleep: ['电脑又可以自己睡了。', ' The PC may go to sleep again.'],
  allRight: ['好。', 'All right.'],
  fineBusy: [(name) => `好。${name} 还在做，要停下吗？`, (name) => `All right. ${name} is still at it. Stop it?`],
  letGoOn: ['让它继续', 'Let it go on'],
  stopIt: ['停下', 'Stop it'],
  noAwake: ['这里管不了电脑睡不睡。', 'Whether the PC sleeps cannot be set from here.'],
  aboutThat: ['可以这么说。', 'You can say these.'],
  welcome: ['不客气。', 'You are welcome.'],
  noneRuns: ['现在没有项目在做事。', 'No project is at work now.'],
  allDone: ['都做完了。', 'Everything is done.'],
  willCall: [(name) => `好，${name} 做完了叫你。`, (name) => `OK, I will call you when ${name} is done.`],
  noPrevious: ['这次启动后还没换过项目。', 'You have been in this project since walkie started.'],
  noneOn: [(day) => `${day}没有提醒。`, (day) => `No reminders for ${day}.`],
  movedTo: [(about, at) => `好，${about || '那个提醒'}改到${/^\d/.test(at) ? ' ' : ''}${at.trim()}。`, (about, at) => `OK, ${about ? `“${about}”` : 'that reminder'} is now at ${at.trim()}.`],
  notMoved: ['改不到那个时间：可能已经过了。重复的提醒只能改几点。', 'It cannot move there: that may be past. Of a reminder that comes back only the hour can change.'],
  notedToo: [(n) => `没定时间的还记着 ${n} 条。`, (n) => `${plural(n, 'note')} without a time.`],
  claudeLater: [(n) => `到时间交给 Claude 做的有 ${n} 件。`, (n) => `For Claude, at a set time: ${n}.`],
  noReminders: ['现在没有提醒。', 'There are no reminders.'],
  noSuchReminder: [(about) => `没有找到“${about}”的提醒。`, (about) => `There is no reminder about ${about}.`],
  unreminded: [(about) => `好，${about || '那个提醒'}取消了。`, (about) => `OK, ${about ? `the reminder “${about}”` : 'that reminder'} is gone.`],
  tooOften: ['让 Claude 做的事，最少隔一小时。', 'Work for Claude can come back every hour at most.'],
  afterThat: [(first, then) => `好，${first} 做完就让 ${then} 开始。`, (first, then) => `OK, ${then} starts when ${first} is done.`],
  afterNow: [(first, then) => `${first} 现在没有在做事，${then} 直接开始了。`, (first, then) => `Nothing is running in ${first}, so ${then} starts now.`],
  notBoth: ['没听出是哪两个项目。', 'I did not get which two projects.'],
  onPhone: ['发到手机了。', 'Sent to your phone.'],
  noPhone: ['还没有手机的地址，先在页面的设置里填上。', 'There is no address for your phone yet. Set one in the settings of the page.'],
  phoneFailed: ['没发出去，可能是网络不通。', 'It could not be sent. The network may be down.'],
  inFile: [(name) => `存好了：${name}。`, (name) => `Saved as ${name}.`],
  noFile: ['还没有放笔记的文件夹，先在页面设置的“日记”里选一个。', 'There is no folder for notes yet. Choose one under Diary in the settings of the page.'],
  fileFailed: ['没存下来，看看文件夹还在不在。', 'It could not be saved. Is the folder still there?'],
  notReading: ['没有在读的东西了。', 'There is nothing left to read.'],
  whichDay: ['没听懂是哪一天。可以说“昨天做了什么”，或者“12 月 20 号的记录”。', 'Which day? Say “what did we do yesterday”, or “the history of 20 December”.'],
  testAfter: [(name) => `好，以后 ${name} 改了文件就接着跑测试。`, (name) => `All right: in ${name}, the tests follow every change from now on.`],
  noTests: [(name) => `好。不过 ${name} 里还没看到测试脚本，有了才会跑。`, (name) => `All right. There is no test script in ${name} yet, so nothing runs until there is.`],
  noTestAfter: [(name) => `好，${name} 改完不自动跑测试了。`, (name) => `All right: no automatic tests in ${name}.`],
  notInDemo: ['演示里不打开别的窗口。真正用的时候，电脑上会开一个终端，接着现在的对话。', 'The demo opens no other window. With the real one, a terminal opens on the PC and goes on from here.'],
  noOlder: ['前面没有回答了。', 'There is no answer before that.'],
  noNewer: ['这就是最新的回答。', 'That was the newest answer.'],
  nothingRuns: [(name) => `${name} 现在没有在做的事。`, (name) => `Nothing is being done in ${name} right now.`],
  called: [(name, words) => `${name} 做完了。${words}`, (name, words) => `${name} is done. ${words}`],
  calledBad: [(name) => `${name} 没做成，看一下手表。`, (name) => `${name} ran into trouble. Look at the walkie.`],
  today: ['今天', 'Today'],
  week: ['最近 7 天', 'The last 7 days'],
  testsTitle: ['测试', 'Tests'],
  writtenTitle: ['今天写的', 'Written today'],
  ownFailed: [(why) => `这个没做成：${why}`, (why) => `That did not work: ${why}`],
  doThere: [(name) => `要切到 ${name} 做吗？`, (name) => `Go to ${name} and do it?`],
  lookThere: [(name) => `要切到 ${name} 看吗？`, (name) => `Go to ${name} to see?`],
  goLook: [(name) => `切到 ${name}`, (name) => `Go to ${name}`],
  notNow: ['先不用', 'Not now'],
  noSpeechKey: ['还没有语音识别的 key。在电脑上运行 walkie setup。', 'There is no key for speech recognition yet. Run walkie setup on the PC.'],
  keyRefused: ['语音识别的 key 被拒绝了，可能过期了。在电脑上运行 walkie doctor。', 'The key for speech recognition was turned down. Run walkie doctor on the PC.'],
  takeKept: ['现在连不上语音识别。这句话先留着，连上了就听，听完会问你要不要发。', 'Speech recognition cannot be reached. This is kept, heard once it can be, and then you are asked whether to send it.'],
  standupTitle: ['站会', 'Stand-up'],
  recapTitle: ['上次说到', 'Where we were'],
  nextRow: ['接下来做什么', 'What next'],
  nothingWaits: ['没有什么在等你。', 'Nothing is waiting for you.'],
  manyOf: [(what, n) => `${what} ${n} 个`, (what, n) => `${what}, ${n}`],
  waits: [(n, names) => `${n > 1 ? `有 ${n} 件事` : '有一件事'}等你：${names}${n > 3 ? '，还有别的' : ''}。`, (n, names) => `${n > 1 ? `${n} things wait` : 'One thing waits'} for you: ${names}${n > 3 ? ', and more' : ''}.`],
  stillBusy: [(names) => `${names} 还在忙。`, (names) => ` ${names} still at work.`],
  fixTests: ['把没过的测试修好', 'Fix the failing tests'],
  runTests: ['跑一遍测试', 'Run the tests'],
  fixOne: [(name) => `先只看这一个没过的测试，把它修好：${name}`, (name) => `Take only this failing test for now, and fix it: ${name}`],
  looseTitle: ['没收尾的改动', 'Loose ends'],
  allTitle: ['所有项目', 'All projects'],
  noWatch: ['手表上的固件还没有秒表。', 'The firmware on the walkie has no stopwatch.'],
  watch0: ['秒表清掉了。', 'The stopwatch is cleared.'],
  watch1: ['秒表开始了。', 'The stopwatch is running.'],
  watch2: ['秒表停住了。', 'The stopwatch is stopped.'],
  queued: [(text) => `好，做完再做：${text}`, (text) => `After this one: ${text}`],
  steps: [(n) => `分 ${n} 步，一步一步来。`, (n) => `${n} steps, one after another.`],
  blank: [(text) => `说出空着的地方：${text}`, (text) => `Say what goes in the blank: ${text}`],
  phraseKept: [(t) => `存成短语了：${t}`, (t) => `Kept as a phrase: ${t}`],
  noRecap: ['这个项目还没有聊过。', 'Nothing has been said in this project yet.'],
  youSaid: [(when, text) => `${when}你说：${text}`, (when, text) => `${when}you said: ${text}`],
  claudeSaid: [(text) => `Claude 说：${text}`, (text) => `Claude said: ${text}`],
  resting: ['现在都闲着。', 'Nothing is at work.'],
  newAnswer: ['有新回答', 'has a new answer'],
  memoKept: ['记下了。', 'Noted.'],
  nothingToRedo: ['没有撤掉过的改动可以放回去。', 'There is no change that was taken back.'],
  nothingToUndo: ['没有可以撤掉的改动。', 'There is no change to take back.'],
  nothingToRepeat: ['这个项目还没有回答过。', 'There is no answer in this project yet.'],
  givenTo: [(name, text) => `已经让 ${name} 去做：${text}`, (name, text) => `${name} is on it: ${text}`],
  notGiven: [(name) => `${name} 现在接不了，同时在忙的项目太多了。`, (name) => `${name} cannot take it now: too many projects are at work.`],
  noneThere: [(name) => `${name} 还没有回答过。`, (name) => `There is no answer in ${name} yet.`],
  idleThere: [(name, voice) => `${name} 现在闲着。最后的回答：${voice}`, (name, voice) => `${name} is idle. Its last answer: ${voice}`],
  alsoCalled: [(name, also) => `好，${name} 也叫「${also}」。`, (name, also) => `OK, ${name} is also called ${also}.`],
  talkNamed: [(name) => `好，这个对话叫「${name}」。`, (name) => `OK, this conversation is called ${name}.`],
  sayingKept: [(a, b) => `好，以后说「${a}」就是：${b}`, (a, b) => `OK. From now on "${a}" means: ${b}`],
  sayingGone: [(a) => `「${a}」这个说法去掉了。`, (a) => `"${a}" means nothing special any more.`],
  noSaying: [(a) => `没有「${a}」这个说法。`, (a) => `There is no saying "${a}".`],
  whichSaying: ['没听清是哪个说法。这样说：以后说上线，就是运行部署脚本。', 'Say it like this: from now on when I say ship it, it means run the deploy script.'],
  whichChoice: ['没听清要改什么。可以说：用 Opus，多想一会儿，以后说短一点。', 'Say it like this: use Opus, think harder, from now on shorter answers.'],
  quietUntil: [(at) => `好，安静到${/^\d/.test(at) ? ' ' : ''}${at}。`, (at) => `OK, quiet until ${at}.`],
  whenQuiet: ['没听清安静到什么时候。可以说：安静一小时，或者安静到三点。', 'Until when? Say: be quiet for an hour, or be quiet until 3 pm.'],
  noCopies: ['这里开不了副本。', 'There are no copies here.'],
  noTalkYet: ['这个项目还没有对话可以起名。', 'There is no conversation to name in this project yet.'],
  louder: ['大声一点了。', 'A bit louder.'],
  faster: ['好，读快一点。', 'OK, a bit faster.'],
  slower: ['好，读慢一点。', 'OK, a bit slower.'],
  noFaster: ['已经是最快了。', 'That is as fast as it goes.'],
  noSlower: ['已经是最慢了。', 'That is as slow as it goes.'],
  quieter: ['小声一点了。', 'A bit quieter.'],
  muted: ['好，不出声了。', 'OK, I will stay quiet.'],
  unmuted: ['好，会读出来。', 'OK, I will read answers out.'],
  askLater: [(at, name, text) => `好，${at.trimEnd()} 让 Claude 在 ${name} 里做：${text}。`, (at, name, text) => `OK. At ${at} Claude does this in ${name}: ${text}.`],
  askedNow: [(name, text) => `到时间了，已经让 Claude 在 ${name} 里开始：${text}。`, (name, text) => `It is time. Claude has started in ${name}: ${text}.`],
  askMissed: [(at, name, text) => `${at}该让 Claude 在 ${name} 里做的事没有开始：${text}。`, (at, name, text) => `This was due in ${name} at ${at} and did not start: ${text}.`],
  whenIsIt: ['没听出时间，或者那个时间已经过了。说“十分钟后提醒我看测试”，或者“下周一下午三点提醒我开会”。', 'I did not catch the time, or it is past. Say "remind me in ten minutes to check the tests", or "remind me next Monday at three to call".'],
  reminderSet: [(at, about) => `好，${at.trim()} 提醒你${about}。`, (at, about) => `OK, I will remind you at ${at.trim()}${about ? `: ${about}` : ''}.`],
  reminded: [(about) => (about ? `提醒你：${about}。` : '时间到了。'), (about) => (about ? `A reminder: ${about}.` : 'Time is up.')],
  remindedLate: [(at, about) => `${at}的提醒，当时没能告诉你：${about || '时间到了'}。`, (at, about) => `A reminder from ${at} that could not reach you: ${about || 'time is up'}.`],
  reminder: ['提醒', 'Reminder'],
  noLimits: ['Claude 今天还没报过额度，说一句话之后就有了。', 'Claude has not reported its limits yet. It does once it has answered something.'],
  meanwhile: [(name) => `${spaced(name)}刚才的回答：`, (name) => `${name} answered: `],
});

const REMIND_MS = 27_000; // into the 55 seconds that a request waits
// While a question of Claude's is open, what they say is its answer, except for these.
const WRIST_ONLY = new Set(['open_web', 'open_files', 'lock_pc', 'show_pc', 'copy', 'code_block', 'to_pc', 'dictate']); // what reaches into the PC
// What a phone's page has no button for has no sentence there either: how the watch sounds and looks, its links, copies, models and what is open.
const PC_ONLY = new Set(['newcomer', 'my_rules', 'pc_awake', 'leaving', 'back', 'daily', 'stop_reading', 'good_night', 'learn_word', 'phone_page', 'also_called', 'to_file', 'test_after', 'no_test_after', 'hush', 'mute', 'unmute', 'louder', 'quieter', 'faster', 'slower', 'meeting_over', 'watch_setting', 'tighten', 'servers', 'port', 'saying', 'keep_phrase', 'choose', 'try_copy', 'to_phone', 'link_code', 'phone_port']);
// The manager does these, and the page has a button for each: as a sentence they are answered there too.
// What walkie does to a conversation or to the files, and Claude cannot do when it is told to.
const WALKIES = new Set(['new_session', 'compact', 'plan_first', 'no_plan', 'undo', 'redo', 'checkpoint', 'back_to_checkpoint', 'talk_back', 'branch_talk']);
// "This answer", "about this" at the end of a reminder.
const OF_THIS = /(?:这个|刚才的?|上一个)(?:回答|答案|方案|建议|问题)$|^(?:这个|这件事|这事)$|(?:this|that)(?: answer| plan| idea)?$/i;
const gistOf = (e) => (e.voice || e.text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
// About the question that is open: say it again.
const ASKS_WHAT = /^(?:刚才)?(?:问的是什么|问题是什么|有哪些选项|有什么可选|选项是什么|什么问题)[。？?]?$|^(?:what (?:was|is) the question|what are (?:the|my) (?:options|choices))\??$/i;
const ASIDE = new Set(['clock', 'battery', 'louder', 'quieter', 'faster', 'slower', 'mute', 'unmute', 'help', 'keys', 'usage', 'status', 'how_long', 'reminders', 'connection', 'everyone', 'brief', 'waiting', 'newcomer', 'pc_battery', 'good_night', 'walkie_check', 'about_walkie']);
const MANAGED = new Set(['stop', 'continue', 'compact', 'status', 'new_session', 'switch_project', 'talk_back', 'branch_talk', 'plan_first', 'no_plan']);
const NOT_AN_ANSWER = new Set(['remind', 'taught', 'any_keys', 'my_rules', 'pc_awake', 'run_how', 'leaving', 'back', 'memo', 'queue', 'everyone', 'recap', 'week', 'ci', 'brief', 'copy', 'code_block', 'lock_pc', 'dictate', 'look_up', 'find_code', 'file_log', 'overview', 'link_code', 'keep_phrase', 'faster', 'slower', 'try_copy', 'read_doc', 'saying', 'choose', 'for_all', 'hush', 'help', 'older', 'newer', 'commits', 'loose_ends', 'checkup', 'what_next', 'waiting', 'against', 'stashes', 'midway', 'versions', 'licences', 'deps', 'env', 'old_branches', 'release', 'spent', 'meeting_over', 'phone_port', 'pc_battery', 'also_for', 'open_web', 'port_watch', 'wrong_key', 'watch_setting', 'open_list', 'figure', 'port', 'servers', 'standup', 'ready', 'allowed', 'written', 'branches', 'todos', 'open_files', 'checkpoint', 'back_to_checkpoint', 'to_pc', 'test_after', 'no_test_after', 'tests', 'clock', 'battery', 'what_open', 'tighten', 'issues', 'pulls', 'my_pull', 'that_day', 'read_on', 'read_skip', 'read_point', 'read_back', 'to_phone', 'to_file', 'after', 'talk_back', 'branch_talk', 'reminders', 'unremind', 'move_reminder', 'switch_back', 'how_long', 'call_me', 'ask_again', 'name_talk', 'newcomer', 'daily', 'walkie_check', 'snooze', 'stop_reading', 'about_project', 'claude_list', 'did', 'no_sound', 'numbered', 'my_issues', 'my_reviews', 'own_version', 'uses', 'keys', 'always_allow', 'good_night', 'learn_word', 'memo_answer', 'remote_news', 'connection', 'phone_page', 'about_walkie', 'said_last', 'why_stopped', 'context_left', 'unqueue', 'stop_there', 'memo_drop', 'also_called', 'timer', 'stopwatch', 'usage', 'digest', 'changes', 'undo', 'redo', 'stop', 'switch_project', 'status', 'repeat', 'louder', 'quieter', 'mute', 'unmute']);

// 16:05 today, or with the day in front.
function clockText(at, now) {
  const time = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
  const days = Math.round((new Date(at).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0) return time;
  if (days === 1) return pick(`明天 ${time} `, `${time} tomorrow`);
  return pick(`${at.getMonth() + 1} 月 ${at.getDate()} 日周${'日一二三四五六'[at.getDay()]} ${time} `, `${time} on ${at.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`);
}

// 明天, or 12 月 28 日周一.
function dayText(day, now) {
  const days = Math.round((new Date(day).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days === 0 || days === 1) return days ? pick('明天', 'tomorrow') : pick('今天', 'today');
  return pick(`${day.getMonth() + 1} 月 ${day.getDate()} 日周${'日一二三四五六'[day.getDay()]}`, day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }));
}

// Resolves true after `ms`, or false at once when `signal` aborts.
export const sleepMs = (ms, signal) =>
  new Promise((resolve) => {
    if (signal?.aborted) return resolve(false);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

// link: the S3. speech: createSpeech's hear and say. manager: the session manager. approvals: the queue of tool calls waiting
// for a yes. ui: createUi over the same link. `sleep` and `now` are the clocks; `tone` is the sound for a reply that has no voice.
// These look into the project's folder. When it is not there they would say that it has no Git, or nothing in it, which is not what is wrong.
const IN_FOLDER = new Set(['changes', 'commits', 'what_next', 'checkup', 'ready', 'any_keys', 'checkpoint', 'back_to_checkpoint', 'undo', 'redo', 'branches', 'against', 'midway', 'stashes', 'about_project', 'numbered', 'my_issues', 'my_reviews', 'own_version', 'uses', 'remote_news', 'old_branches', 'release', 'my_pull', 'issues', 'pulls', 'ci', 'find_code', 'file_log', 'todos', 'overview', 'run_how', 'read_doc', 'env', 'versions', 'deps', 'licences', 'open_files', 'try_copy']);
const SAID_LATER_MS = 15 * 60_000; // an answer is still read out when the watch is back within this
const KEPT_MS = 5000; // how long it says that a take was kept

export function createTurn({ link, speech, manager, approvals, ui, log = () => {}, now = () => Date.now(), sleep = sleepMs, idleSleep = sleepMs, takeIdleMs = 500, confirmMs = 1000, inbox = createInbox(), device = null, voicePref = { get: () => true, set: () => {} }, quiet = null, recall = () => null, changes = null, undo = null, reminders = null, today = () => [], digest = null, history = null, keepPhrase = null, openList = () => {}, closeList = null, clock = () => '', ci = null, pc = null, brief = null, memos = null, queue = null, retry = null, voiceOf = () => null, pace = () => false, missed = () => null, copies = () => null, docs = null, sayings = null, choices = null, store = null, help = null, named = null, comeBack = () => {}, whatNext = null, waiting: waitingPage = null, ciPage = null, canList = () => true, reminderList = null, showPhone = null, openings = () => null, learn = () => {}, toPc = null, branches = null, todos = null, ready = null, standup = null, spent = null, wrongKey = null, pcPower = null, remoteNews = null, ownVersion, uses, claudeList = null, goingOut = null, cameBack = null, anyKeys = null, rules = null, awake = null, words = null, voices = null, checks = null, aboutIt = null, night = null, helpAbout = null, openWeb = null, ports = null, release = null, oldBranches = null, env = null, checkup = null, against = null, stashes = null, licences = null, midway = null, versions = null, deps = null, findCode = null, fileLog = null, overview = null, allowed = null, written = null, openChanged = null, marks = null, pushable = () => false, inGit = () => false, holdTake = null, goneFolder = () => null, scripts = () => [], github = null, toPhone = null, toFile = null, rowNamed = null, nameTalk = () => false, alsoCalled = null, projects = () => [], recent = () => [], questions = null, unclearMs = 2000, reasonWaitMs = 10_000, tone = failureTone }) {
  const collector = new TakeCollector();
  const events = new EventEmitter();
  const life = new AbortController(); // close() ends everything that is waiting
  const work = { busy: false, tool: null, summary: '', startedAt: 0, todo: null }; // what Claude is doing, for the WORKING screen
  let shown = 'idle'; // what this module last put on the screen: idle | transcribing | confirm | working | reply | error
  let epoch = 0; // counts the screens put up, so that a timer can tell whether its screen is still the one showing
  let current = null; // the take being heard: {ctl, phase: 'hearing' | 'confirm'}
  let held = null; // the screen Claude asked for while CONFIRM was up: it waits for the take to leave CONFIRM
  let idle = null; // the wait that ends a take whose last frame never came
  let speechCtl = new AbortController(); // everything queued to be spoken, and what is being spoken
  let turnTail = Promise.resolve();
  let speakTail = Promise.resolve();
  const talkWaiters = new Set(); // replies waiting for the take that is open to end
  const reasons = new Map(); // approval id -> {text}: a spoken reason; text is null while it is being transcribed
  const verdicts = new Map(); // approval id -> {ctl}: a denial that waits for its spoken reason
  const last = new Map(); // project -> {voice, screen, text}: its newest answer, for repeat and read_full
  let noted = ''; // the line under the clock that was last sent
  const closed = () => life.signal.aborted;
  // A listener that throws must not take the turn down with it.
  function tell(name, payload) {
    try {
      events.emit(name, payload);
    } catch (err) {
      log(`turn: a ${name} listener failed: ${err?.message ?? err}`);
    }
  }

  // ---- the screen

  let spoken = null; // {text, at, project}: the last thing they said to Claude, for "no, I said ..."
  let noting = 0; // until when the next thing they say is a memo
  let filling = null; // {text, until}: a phrase whose blank the next thing they say goes into
  const BLANK = /_{3,}/;
  let long = null; // {parts, at, project}: the answer on the screen, when it takes more than one frame
  const mark = () => `${long.parts[long.at]}\n(${long.at + 1}/${long.parts.length})`;
  function show(kind, state, fields = {}) {
    if (closed()) return;
    if (kind === 'reply' && !fields.part) {
      const parts = Buffer.byteLength(fields.text ?? '') > LIMITS.text ? partsOf(fields.text, LIMITS.text - 12) : [];
      long = parts.length > 1 ? { parts, at: 0, project: fields.project ?? manager.project() } : null;
      if (long) fields = { ...fields, text: mark() };
    }
    shown = kind;
    epoch++;
    ui.show(state, { project: manager.project(), ...fields });
  }
  const busyBehind = () => (manager.overview?.() ?? []).filter((p) => p.busy && !p.active).map((p) => p.name);
  // What is new or at work elsewhere, then the next reminder when it is due within half a day.
  function noteText() {
    const next = reminders?.list()[0];
    const at = next && Date.parse(next.at);
    const due = at && at - now() < 12 * 3_600_000 ? TEXT.nextDue(clockText(new Date(at), new Date(now())).trim(), Boolean(next.project)) : '';
    return [missed()?.note() ?? '', inbox.note(busyBehind()), due].filter(Boolean).join(' · ');
  }
  function note() {
    noted = noteText();
    return noted ? { note: noted } : {};
  }
  const showIdle = () => show('idle', UI_STATE.IDLE, note());
  // How far Claude is in its own list, then the tool it is using.
  const workingText = () => [work.todo ? `${work.todo.done}/${work.todo.total} ${work.todo.now}`.trim() : '', toolText()].filter(Boolean).join('\n');
  const toolText = () => (work.tool ? `${work.tool}${work.summary ? `: ${work.summary}` : ''}` : TEXT.thinking);
  const showWorking = () => show('working', UI_STATE.WORKING, { text: workingText(), elapsedMs: Math.max(0, now() - work.startedAt), ...note() });
  const restore = () => (work.busy ? showWorking() : showIdle());
  // Something changed in the background: the line about it changes on the two screens that have one.
  function refreshNote() {
    if (noteText() === noted) return;
    if (shown === 'idle') showIdle();
    else if (shown === 'working') showWorking();
  }
  // A screen that Claude's events ask for. While the words they may still cancel are on the S3 it keeps them: replacing
  // CONFIRM would take the side key's cancel away (the S3 sends BUTTON_CANCEL only over CONFIRM). The latest one waits.
  function driven(fn) {
    if (current?.phase === 'confirm') held = fn;
    else fn();
  }
  function flushHeld() {
    const fn = held;
    held = null;
    if (fn && !closed()) fn();
  }
  const showError = (text) => show('error', UI_STATE.ERROR, { text });

  let echo = null; // hears what a sentence from the page brought: {text, rows?, id?}
  const listed = new Map(); // id -> {project, items}: the last lists the page was given, for a row to be chosen there and for its way back
  let lists = 0;
  // Rows for the page. `can`: it leads somewhere. `wrist`: only a key on the watch may do it, so the page does not get the row.
  // `all`: the list is about every project, so it holds when they change to another one.
  function rowsOf({ items: every, all = false }) {
    const items = every.filter((i) => !i.wrist);
    listed.set(++lists, { project: all ? null : manager.project(), items });
    listed.delete(lists - 8);
    return { id: lists, rows: items.map((i) => ({ label: i.label, detail: i.detail ?? '', can: Boolean(i.run || i.open || i.load) })) };
  }
  // What `fn` has walkie say or show, for the page.
  async function hearing(fn, far = false) {
    const got = [];
    const hear = (x) => got.push(x);
    echo = hear;
    try {
      await fn();
    } finally {
      if (echo === hear) echo = null;
    }
    const told = got.at(-1) ?? { text: '' };
    if (told.id) listed.get(told.id).far = far;
    return told;
  }
  // Only to read, on the watch and on the page that asked.
  function showText(text) {
    echo?.({ text });
    show('reply', UI_STATE.REPLY, { text });
  }
  // Said although reading out is off or it is quiet: they asked to hear something, or why they hear nothing.
  function sayAnyway(text) {
    showText(text);
    speak(text, { always: true });
  }
  // A line for them to read, and the same line spoken; `screen`, when given, is read instead of it.
  function announce(text, screen = text) {
    echo?.({ text: screen });
    show('reply', UI_STATE.REPLY, { text: screen });
    speak(text);
  }

  // ---- the voice

  const cancelSpeech = () => {
    speechCtl.abort();
    speechCtl = new AbortController();
  };

  function afterTalk(signal) {
    if (!collector.open) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        talkWaiters.delete(done);
        signal.removeEventListener('abort', done);
        resolve();
      };
      talkWaiters.add(done);
      signal.addEventListener('abort', done, { once: true });
    });
  }
  const releaseTalk = () => {
    for (const done of [...talkWaiters]) done();
  };

  function speak(text, { always = false } = {}) {
    if (!always && (!voicePref.get() || quiet?.active())) return;
    const { signal } = speechCtl;
    const voice = voiceOf(); // of the project they are in now, whatever comes before this is said
    speakTail = speakTail.then(() => play(text, signal, voice)).catch((err) => log(`turn: speaking failed: ${err?.message ?? err}`));
  }

  // Long texts, with their place kept. The watch shows the piece that is being said, as long as nothing else has come onto its screen, and the whole
  // text again when it stops.
  let caption = null; // {epoch, whole}
  function captioned(fields) {
    if (!caption || caption.epoch !== epoch || approvals.current?.()) return; // a text from here would take a request off the screen
    show('reply', UI_STATE.REPLY, fields);
    caption.epoch = epoch;
  }
  function readAloud(whole, text = whole) {
    showText(whole);
    caption = { epoch, whole };
    reader.read(text);
  }
  const reader = createReader({
    onPiece: (text, at, of) => of > 1 && captioned({ text: `${text}\n(${at + 1}/${of})`, part: true }), // `part`: where they are in the whole text is kept
    onEnd: () => caption && captioned({ text: caption.whole }),
    say(text, begins = () => {}) {
      const { signal } = speechCtl;
      const said = speakTail.then(() => {
        if (!signal.aborted) begins();
        return play(text, signal, voiceOf());
      });
      speakTail = said.catch((err) => log(`turn: speaking failed: ${err?.message ?? err}`));
      return speakTail.then(() => !signal.aborted);
    },
  });
  // Something found in the history: said, with a list to go through where there is one.
  function offer({ voice, page }) {
    if (!page) return announce(voice);
    const { text = '', items, all } = page();
    echo?.({ text: voice, ...rowsOf({ items, all }) });
    if (canList()) {
      restore();
      openList(page);
    } else show('reply', UI_STATE.REPLY, { text: [text || voice, ...items.map((i) => [i.label, i.detail].filter(Boolean).join(' · '))].join('\n') }); // firmware from before lists: at least to read
    speak(voice);
  }
  // An answer of the history, from a list that is there again afterwards.
  const readAgain = (e) => {
    comeBack();
    this_.reread({ screen: e.text, voice: e.voice });
  };
  // Changes to a project, says what came in meanwhile, and goes on with `then` there.
  async function goTo(project, then = null) {
    if (project !== manager.project()) await act({ intent: 'switch_project', project, text: '' }, 'voice');
    if (project !== manager.project()) return undefined; // it could not be opened, and what was meant for it is not for this one
    return then?.();
  }
  function moveReading(by) {
    restore();
    if (caption) caption.epoch = epoch;
    if (!reader.move(by)) announce(TEXT.notReading);
    return true;
  }

  // The answer that came while the watch was out of reach is on its screen as soon as it is back (ui.js); it is said then, unless that is long ago.
  const away = () => device?.state?.().connected === false;
  let unheard = null; // {project, voice, at}
  let rang = null; // {about, at}: the last reminder that came
  let playing = false; // something is being said right now
  let cutAt = 0; // when they last talked into it
  let saying = null; // the answer that is being read out: the link going down in the middle makes it one of those
  function sayAnswer(answer) {
    saying = answer;
    speak(answer.voice);
    void speakTail.then(() => saying === answer && (saying = null));
  }
  function sayUnheard() {
    const u = unheard;
    unheard = null;
    if (!u || shown !== 'reply' || u.project !== manager.project()) return;
    if (u.voice.trim() && now() - u.at < SAID_LATER_MS && voicePref.get()) sayAnswer(u);
    else device?.chime(CHIME.DONE);
  }

  async function play(text, signal, voice) {
    await afterTalk(signal);
    if (signal.aborted || away()) return; // nobody would hear it, and it costs all the same
    let audio;
    try {
      ({ audio } = await speech.say(text, { signal, voice }));
    } catch (err) {
      if (isAbort(err) || signal.aborted) return;
      log(`turn: ${err.message}`);
      if (err.kind === 'unavailable') await link.playAudio(tone(), { signal }).catch((e) => log(`turn: the tone could not be played: ${e.message}`));
      return;
    }
    playing = true;
    try {
      await link.playStream(audio, { signal });
    } catch (err) {
      if (!isAbort(err) && !signal.aborted) log(`turn: the reply could not be played: ${err.message}`);
    } finally {
      playing = false;
    }
  }

  // ---- a take

  function onUp(frame) {
    if (closed() || frame.flags & FLAG.NOTE) return; // a note from while the S3 was away: notes.js
    const wasOpen = collector.open;
    const pcm = collector.push(frame);
    if (!wasOpen) waker.stop();
    if (!wasOpen && playing) cutAt = now();
    if (!wasOpen) cancelSpeech(); // they are talking: what is being said, or waits to be, ends
    watchTake();
    if (!pcm) return;
    releaseTalk();
    const approval = collector.lastReason ? approvals.current() : null;
    if (approval) void reasonTake(pcm, approval.id);
    else enqueue(pcm);
  }

  // About one S3-to-PC frame in a thousand arrives damaged, and the last frame of a take may be that one. A take that goes
  // quiet for takeIdleMs is dropped, so that replies are not held for ever and the next take does not start from half of it.
  function watchTake() {
    idle?.abort();
    idle = null;
    if (!collector.open || closed()) return;
    const ctl = new AbortController();
    idle = ctl;
    void idleSleep(takeIdleMs, ctl.signal).then((expired) => {
      if (!expired || idle !== ctl) return;
      idle = null;
      if (!collector.open) return;
      log('turn: a take went quiet without its last frame and is dropped');
      collector.reset();
      releaseTalk();
    });
  }

  function enqueue(pcm) {
    turnTail = turnTail.then(() => ordinaryTake(pcm)).catch((err) => log(`turn: ${err?.stack ?? err}`));
  }

  async function ordinaryTake(pcm) {
    if (closed()) return;
    const ctl = new AbortController();
    const onLife = () => ctl.abort();
    life.signal.addEventListener('abort', onLife, { once: true });
    const mine = { ctl, phase: 'hearing' };
    current = mine;
    show('transcribing', UI_STATE.TRANSCRIBING);
    let window = null;
    let understood = false;
    try {
      const heard = await speech.hear(pcm, {
        currentProject: manager.project(),
        busy: work.busy,
        signal: ctl.signal,
        onTranscript: (text) => {
          mine.phase = 'confirm';
          show('confirm', UI_STATE.CONFIRM, { text });
          window = sleep(typeof confirmMs === 'function' ? confirmMs() : confirmMs, ctl.signal);
        },
      });
      tell('heard', heard);
      if (heard.status !== 'ok') {
        const deaf = heard.reason === 'unavailable' ? speech.deaf?.() : null;
        if (deaf) return unclear(deaf === 'no-key' ? TEXT.noSpeechKey : TEXT.keyRefused, KEPT_MS);
        return heard.reason === 'unavailable' && holdTake?.(pcm) ? unclear(TEXT.takeKept, KEPT_MS) : unclear();
      }
      await window;
      if (ctl.signal.aborted) return cancelled();
      current = null; // from here the words are Claude's
      understood = true;
      flushHeld();
      if (noting) {
        const open = now() < noting;
        noting = 0;
        if (open && /^(?:算了|不用了|不记了|取消|never ?mind|cancel|forget it)[。.!！]?$/i.test(heard.transcript.trim())) return restore();
        if (open) return void (await act({ intent: 'memo', project: null, text: heard.transcript }, 'voice'));
      }
      if (filling) {
        const { text, until } = filling;
        filling = null;
        if (now() < until) return void (await fill(text.replace(BLANK, () => heard.transcript.trim().replace(/[。.，,！!？?]+$/u, '')), 'voice'));
      }
      if (questions?.current() && asksTime(withoutLead(heard.transcript))) {
        speak(leftText(questions.leftMs()), { always: true });
        return void questions.again({ aloud: false });
      }
      if (questions?.current() && (heard.intent === 'repeat' || ASKS_WHAT.test(heard.transcript.trim()))) return void questions.again();
      // A look at the clock in the middle of a question: the question comes back by itself.
      if (questions?.current() && ASIDE.has(heard.intent) && !['help', 'keys', 'good_night'].includes(heard.intent)) {
        const open = questions.current().id;
        await act({ intent: heard.intent, project: heard.project, text: heard.text }, 'voice');
        setTimeout(() => !closed() && questions.current()?.id === open && shown === 'reply' && questions.again({ aloud: false }), 5000).unref?.();
        return;
      }
      if (questions?.current() && !NOT_AN_ANSWER.has(heard.intent) && questions.say(heard.transcript, withoutLead(heard.transcript))) return restore();
      // A row of the list that was open when they began to talk.
      const row = rowNamed?.(heard.transcript, { part: !fixedPhrase(heard.transcript, projects()) });
      if (row) {
        restore();
        return void (await row());
      }
      // One of their own short ways to say something: it is as if they had said the long one.
      const meant = sayings?.meaning(heard.transcript) ?? sayings?.meaning(withoutLead(heard.transcript));
      if (meant) return void ((await act(fixedPhrase(meant, projects()) ?? { intent: 'to_claude', project: null, text: meant }, 'voice')) || shown !== 'confirm' || restore());
      const timed = fixedPhrase(heard.transcript, projects()); // "have blog run the tests tomorrow at nine" is not for now
      if (timed?.intent === 'remind' || timed?.intent === 'stop_there') return void ((await act(timed, 'voice')) || shown !== 'confirm' || restore());
      const over = readSwitchThen(heard.transcript, projects());
      if (over) return void (await goTo(over.project, () => act(fixedPhrase(over.text, projects()) ?? { intent: 'to_claude', project: null, text: over.text }, 'voice')));
      const two = fixedPhrase(heard.transcript, projects()) ? null : readTwo(heard.transcript, (s) => fixedPhrase(s, projects()));
      if (two) {
        let said = false;
        for (const one of two) said = await act(one, 'voice');
        return void (said || shown !== 'confirm' || restore());
      }
      const there = readElsewhere(heard.transcript, projects());
      const offerThere = (name, plain, same) => {
        const page = () => ({ title: name, items: [{ label: TEXT.goLook(name), detail: plain, run: () => goTo(name, () => act(same, 'voice')) }, { label: TEXT.notNow, run: () => {} }] });
        return offer({ voice: (WALKIES.has(same.intent) ? TEXT.doThere : TEXT.lookThere)(name), page });
      };
      // "让 blog 开个新对话": Claude there cannot do that by being told so, walkie can.
      const ours = there?.kind === 'task' ? fixedPhrase(there.text, projects()) : null;
      if (ours && WALKIES.has(ours.intent)) return there.project === manager.project() ? void ((await act(ours, 'voice')) || shown !== 'confirm' || restore()) : offerThere(there.project, there.text, ours);
      if (there && there.project !== manager.project()) return void about(there);
      if (there && there.kind !== 'task') return void ((await act({ intent: there.kind === 'how' ? 'status' : 'repeat' }, 'voice')) || shown !== 'confirm' || restore());
      // A question that walkie answers itself, with the name of a project in it: of the one they are in at once, of another after a press.
      for (const p of fixedPhrase(heard.transcript, projects()) ? [] : projects()) {
        const [plain, same] = namelessWays(heard.transcript, p).map((s) => [s, fixedPhrase(s, projects())]).find(([, a]) => a && a.intent !== 'to_claude') ?? [];
        if (!same) continue;
        if (p.name === manager.project()) return void ((await act(same, 'voice')) || shown !== 'confirm' || restore());
        return offerThere(p.name, plain, same);
      }
      // "No, I said ...": it takes the place of the sentence that was heard wrong.
      const right = spoken && now() - spoken.at < CORRECT_MS && spoken.project === manager.project() ? readCorrection(heard.transcript) : null;
      if (right) {
        const wrong = spoken.text;
        await act(fixedPhrase(right, projects()) ?? { intent: 'to_claude', project: null, text: work.busy ? right : meantText(right), instead: work.busy }, 'voice');
        if (spoken) spoken.text = right;
        const page = ruleOffer(wrong, right, learn);
        if (page) openList(page);
        return;
      }
      // "Stop, do it this way": the turn ends, and the rest of the sentence is the next one.
      const other = work.busy ? instead(heard.transcript) : null;
      if (other) {
        await act({ intent: 'to_claude', project: null, text: other, instead: true }, 'voice');
        return;
      }
      if (!(await act({ intent: heard.intent, project: heard.project, text: heard.text }, 'voice')) && shown === 'confirm') restore();
    } catch (err) {
      if (isAbort(err)) return cancelled();
      log(`turn: ${err?.message ?? err}`);
      if (understood) return announce(TEXT.ownFailed(String(err?.message ?? err).split('\n')[0].slice(0, 160)));
      tell('heard', { status: 'unclear', reason: 'failed', transcript: '' });
      unclear();
    } finally {
      life.signal.removeEventListener('abort', onLife);
      if (current === mine) current = null;
      flushHeld();
    }
  }

  // Something for or about a project they are not in, which they stay out of.
  function about({ kind, project, text }) {
    if (kind === 'task') return announce(this_.task(project, text, 'voice') ? TEXT.givenTo(project, text) : TEXT.notGiven(project));
    const p = manager.overview().find((x) => x.name === project);
    if (kind === 'how' && p?.busy) {
      const what = p.todo?.now || p.summary || p.tool || TEXT.thinking;
      return announce(pick(`${project} 忙了 ${Math.max(1, Math.round((now() - p.startedAt) / 60_000))} 分钟，在做：${what}`, `${project} has been busy for ${plural(Math.max(1, Math.round((now() - p.startedAt) / 60_000)), 'minute')}: ${what}`));
    }
    const r = inbox.take(project) ?? last.get(project) ?? recall(project);
    refreshNote();
    if (!r) return announce(TEXT.noneThere(project));
    announce(kind === 'how' ? TEXT.idleThere(project, r.voice) : r.voice, r.screen || r.text || r.voice);
  }

  // A phrase with ___ in it: asked for a blank at a time, and sent when none is left.
  function fill(text, via) {
    if (!BLANK.test(text)) return act({ intent: 'to_claude', project: null, text }, via).then((said) => said || restore());
    announce(TEXT.blank(text.replace(BLANK, '…')), TEXT.blank(text));
    filling = { text, until: now() + 60_000 };
    return Promise.resolve();
  }

  // Does what was asked, however it was asked: by voice, from the list on the S3, or on the page. True when something was said about it.
  async function act(answer, via) {
    const before = manager.project();
    const own = OWN[answer.intent];
    if (own) {
      const lost = IN_FOLDER.has(answer.intent) ? goneFolder(before) : null;
      if (lost) {
        announce(folderGone(before), folderGone(before, lost));
        return true;
      }
      try {
        const done = own(answer);
        return typeof done?.then === 'function' ? await done : done;
      } catch (err) {
        if (isAbort(err)) throw err;
        log(`turn: ${answer.intent} failed: ${err?.stack ?? err}`);
        announce(TEXT.ownFailed(String(err?.message ?? err).split('\n')[0].slice(0, 160)));
        return true;
      }
    }
    if (answer.intent === 'to_claude' && !answer.text?.trim() && !answer.blocks?.length) { // never an empty message, whatever went wrong on the way here
      announce(TEXT.noWords);
      return true;
    }
    if (answer.intent === 'stop' || answer.instead) retry?.drop(before);
    if (answer.intent === 'stop') lined.drop();
    if (answer.instead) await manager.handle({ intent: 'stop', project: null, text: '' });
    const steps = answer.intent === 'to_claude' && !answer.blocks?.length ? queue?.steps(answer.text?.trim() ?? '') : null;
    if (steps) {
      queue.add(before, steps);
      speak(TEXT.steps(steps.length));
      return false;
    }
    if (answer.intent === 'to_claude' && answer.text?.trim()) {
      if (via === 'voice') spoken = { text: answer.text.trim(), at: now(), project: before };
      tell('sent', { project: before, text: answer.text.trim(), via });
    }
    const done = await manager.handle(answer);
    const project = manager.project();
    const waiting = project !== before ? inbox.take(project) : null;
    if (waiting) {
      announce(`${done?.speak ?? ''}${TEXT.meanwhile(project)}${waiting.voice}`, waiting.screen);
      return true;
    }
    if (done?.speak) announce(done.speak, done.screen);
    return Boolean(done?.speak);
  }

  const pointDoors = { read: (text) => (restore(), readAloud(text)), ask: (text) => this_.phrase(text) };
  const newest = () => last.get(manager.project()) ?? recall(manager.project());
  // Through the answers of a project, one at a time: from the newest, or from the one that was read last.
  let leafed = null; // {project, id, newest}
  function leaf(step) {
    const project = manager.project();
    const list = history?.find({ project, kind: 'reply', limit: 200 }) ?? [];
    const from = leafed?.project === project && leafed.newest === list[0]?.id ? Math.max(0, list.findIndex((e) => e.id === leafed.id)) : 0;
    const e = list[from + step];
    if (!e) announce(step > 0 ? TEXT.noOlder : TEXT.noNewer);
    else {
      leafed = { project, id: e.id, newest: list[0].id };
      const said = clockText(new Date(e.at), new Date(now()));
      showText(`${said.trim()}\n${e.text}`);
      speak(e.voice || e.text.slice(0, 200), { always: true });
    }
    return true;
  }
  // What this module answers itself: things about speaking.
  function testAfter(on) {
    const project = manager.project();
    choices?.set(project, { check: on });
    announce((!on ? TEXT.noTestAfter : hasTests(scripts(project)) ? TEXT.testAfter : TEXT.noTests)(project));
    return true;
  }

  const OWN = {
    repeat() {
      const r = newest();
      if (!r) announce(TEXT.nothingToRepeat);
      else {
        showText(r.screen || r.voice);
        speak(r.voice, { always: true });
      }
      return true;
    },
    read_point({ text }) {
      const r = newest();
      const list = r ? pointsOf(r.text || r.screen) : [];
      if (!list.length && !/^(?:再)?(?:读|念|read|say|repeat)/i.test(text)) return act({ intent: 'to_claude', project: null, text }, 'voice'); // about something else, that Claude knows of
      if (!r) return OWN.repeat();
      const found = answerPoints(readPoints(text) ?? {}, list, pointDoors);
      if (found.read) readAloud(found.read);
      else offer(found);
      return true;
    },
    keep() {
      const e = history?.find({ project: manager.project(), kind: 'reply', limit: 1 })[0];
      if (e) history.star(e.id);
      announce(e ? TEXT.starred : TEXT.nothingToRepeat);
      return true;
    },
    memo_answer() {
      const e = history?.find({ project: manager.project(), kind: 'reply', limit: 1 })[0];
      const gist = e && gistOf(e);
      if (!gist) announce(TEXT.nothingToRepeat);
      else {
        try {
          memos.add(gist, manager.project());
          announce(TEXT.memoKept, gist);
        } catch (err) {
          announce(err.message);
        }
      }
      return true;
    },
    memo_drop({ text }) {
      const words = readMemoDrop(text) ?? '';
      const all = (memos?.list() ?? []).map((m) => ({ ...m, about: m.text }));
      // "删掉笔记" does not say which: they pick. "删掉最后一条笔记" does.
      const last = /最后|刚|上一?条|这条|那条|last|latest|that/i.test(text);
      const found = words ? meant(all, words) : last ? all.slice(-1) : all;
      if (!found.length) return act({ intent: 'to_claude', project: null, text }, 'voice'); // about notes that are not walkie's
      const page = named?.('reminders');
      if (page && (found.length > 1 || (!words && !last))) {
        restore();
        openList(page);
        return true;
      }
      const gone = found.at(-1);
      memos.remove(gone.id);
      const again = () => (memos.add(gone.text, gone.project ?? manager.project()), announce(TEXT.memoBack));
      offer({ voice: TEXT.memoGone(gone.text), page: () => ({ title: TEXT.memoDropped, items: [{ label: TEXT.fine, run: () => {} }, { label: TEXT.backAgain, detail: gone.text, run: again }] }) });
      return true;
    },
    // From a button there is no sentence: the project it names, or all of them.
    async stop_there({ text, project = null }) {
      const wanted = text ? readStopThere(text, projects()) : project ? { project } : { all: true };
      if (!wanted) return act({ intent: 'to_claude', project: null, text }, 'voice');
      if (wanted.all) lined.drop(); // what was to start when there is room does not start any more
      const names = wanted.all ? manager.overview().filter((p) => p.busy).map((p) => p.name) : [wanted.project];
      const stopped = [];
      for (const name of names) {
        retry?.drop(name);
        if (await manager.stop(name)) stopped.push(name);
      }
      announce(stopped.length ? TEXT.stoppedThere(stopped) : wanted.all ? TEXT.noneBusy : TEXT.notBusy(wanted.project));
      return true;
    },
    unqueue({ text }) {
      const words = readUnqueue(text);
      const all = (queue?.list() ?? []).map((i) => ({ ...i, about: i.text }));
      const found = words && all.length ? meant(all, words) : [];
      if (!found.length) return act({ intent: 'to_claude', project: null, text }, 'voice'); // a queue in their code
      if (found.length > 1 && named?.('queue')) {
        restore();
        openList(named('queue'));
        return true;
      }
      const [gone] = found;
      queue.remove(gone.id);
      const { about: _, ...item } = gone;
      const again = () => (queue.putBack(item), announce(TEXT.memoBack));
      offer({ voice: TEXT.unqueued(gone.text), page: () => ({ title: TEXT.unqueuedTitle, items: [{ label: TEXT.fine, run: () => {} }, { label: TEXT.backAgain, detail: gone.text, run: again }] }) });
      return true;
    },
    context_left() {
      const c = manager.overview().find((p) => p.active)?.context;
      if (!c) announce(TEXT.noContext);
      else if (c.percent === null) announce(TEXT.contextTokens(Math.round(c.tokens / 1000)));
      else {
        const page = () => ({ title: TEXT.contextTitle, items: [{ label: TEXT.squeeze, run: () => void act({ intent: 'compact', project: null, text: '' }, 'key') }, { label: TEXT.notNow, run: () => {} }] });
        if (c.percent >= 60) offer({ voice: TEXT.contextFull(c.percent), page });
        else announce(TEXT.contextUsed(c.percent));
      }
      return true;
    },
    why_stopped() {
      offer(
        whyStopped.why(manager.project(), {
          waiting: approvals.current(),
          missed: missed()?.list() ?? [],
          clock: (at) => clockText(new Date(at), new Date(now())).trim(),
          goOn: () => void act({ intent: 'continue', project: null, text: '' }, 'key'),
          hear: () => void act({ intent: 'repeat', project: null, text: '' }, 'key'),
          askAgain: (m) => missed()?.againById(m.id),
        })
      );
      return true;
    },
    said_last() {
      const e = history?.find({ project: manager.project(), kind: 'said', limit: 1 })[0];
      const text = spoken?.project === manager.project() ? spoken.text : e?.text;
      announce(text ? TEXT.lastSaid(text) : TEXT.saidNothing);
      return true;
    },
    connection() {
      const d = device?.state() ?? {};
      if (!d.connected || d.usb === undefined) announce(TEXT.notConnected);
      else if (d.usb) announce(TEXT.byCable);
      else announce(d.rssi ? TEXT.byWifi(d.rssi >= -60 ? 0 : d.rssi >= -70 ? 1 : d.rssi >= -80 ? 2 : 3, d.rssi) : TEXT.byAir);
      return true;
    },
    phone_page() {
      if (!showPhone) announce(TEXT.noPhonePage);
      else {
        restore();
        showPhone();
      }
      return true;
    },
    learn_word({ text }) {
      const wanted = readLearnWord(text);
      const answer = wanted && words ? learnWord(wanted, words, (line) => announce(line)) : null;
      if (!answer) return act({ intent: wanted?.drop && readSaying(text) ? 'saying' : 'to_claude', project: null, text }, 'voice'); // "forget the word ship it" may be a saying
      offer(answer);
      return true;
    },
    taught() {
      offer(taught({ sayings, words, tell: announce, run: (said) => void act(fixedPhrase(said, projects()) ?? { intent: 'to_claude', project: null, text: said }, 'voice') }));
      return true;
    },
    // Nothing goes to Claude. What is at work may be what they meant, so stopping it is one press away.
    never_mind() {
      if (!work.busy) announce(TEXT.allRight);
      else offer({ voice: TEXT.fineBusy(manager.project()), page: () => ({ title: manager.project(), items: [{ label: TEXT.letGoOn, run: () => restore() }, { label: TEXT.stopIt, run: () => act({ intent: 'stop', project: null, text: '' }, 'key') }] }) });
      return true;
    },
    thanks({ text } = {}) {
      const back = readWish(text);
      if (back) {
        announce(back);
        return true;
      }
      announce(TEXT.welcome);
      return true;
    },
    read_full() {
      const r = newest();
      if (!r) return OWN.repeat();
      readAloud(r.screen || r.voice, r.screen || r.text || r.voice);
      return true;
    },
    async changes() {
      const { voice, screen } = await changes.say(manager.project());
      offer({ voice, page: screen ? await changes.page?.() : null }); // the same list as the row on the watch
      return true;
    },
    what_open() {
      const o = openings();
      offer({ voice: o.say(), page: o.page((text) => announce(text)) });
      return true;
    },
    my_rules({ text } = {}) {
      if (!rules) return OWN.what_open();
      if (readRulesAsked(text) === 'pause') announce(stopRules(rules));
      else offer(rulesSaid(rules, { announce, now }));
      return true;
    },
    pc_awake({ text } = {}) {
      const now = awake?.();
      if (!now) announce(TEXT.noAwake);
      else offer(awakeSaid(now, readAwake(text), announce));
      return true;
    },
    tighten() {
      announce(openings().tighten());
      return true;
    },
    async my_issues() {
      offer(await github.look(manager.project(), 'issue', { forMe: true }));
      return true;
    },
    async my_reviews() {
      offer(await github.look(manager.project(), 'pr', { forMe: true }));
      return true;
    },
    async numbered({ text }) {
      offer(await github.number(manager.project(), readNumbered(text)));
      return true;
    },
    async issues() {
      offer(await github.look(manager.project(), 'issue'));
      return true;
    },
    async my_pull() {
      offer(await github.mine(manager.project()));
      return true;
    },
    async pulls() {
      offer(await github.look(manager.project(), 'pr'));
      return true;
    },
    async commits({ text } = {}) {
      const span = readCommitSpan(text, new Date(now()));
      if (span && changes.sayCommits) {
        const { voice, screen } = await changes.sayCommits(manager.project(), span);
        announce(voice, screen);
        return true;
      }
      const { voice, screen } = await changes.sayLog(manager.project());
      offer({ voice, page: screen ? await changes.logPage?.() : null });
      return true;
    },
    switch_back() {
      const to = manager.previous();
      if (to) return act({ intent: 'switch_project', project: to, text: '' }, 'voice');
      announce(TEXT.noPrevious);
      return true;
    },
    also_for({ text }) {
      const [here, there] = [manager.project(), readAlsoFor(text, projects())];
      const words = spoken?.project === here ? spoken.text : history?.find({ project: here, kind: 'said', limit: 1 })[0]?.text;
      if (!there) return act({ intent: 'to_claude', project: null, text }, 'voice');
      if (there === here) announce(pick(`现在就在 ${here} 里。`, `You are in ${here} already.`));
      else if (!words) announce(pick('这个项目里还没有说过什么。', 'Nothing has been said in this project yet.'));
      else {
        const given = giveIfRoom(there, words);
        if (!given) lined.add(there, words);
        const short = words.length > 60 ? `${words.slice(0, 60)}…` : words;
        announce(given ? pick(`好，${there} 也在做了：${short}`, `${there} is on it too: ${short}`) : pick(`好，${there} 排在后面，有空位就开始。`, `${there} will start when there is room.`), given ? `${there}\n${words}` : undefined);
      }
      return true;
    },
    after({ text }) {
      const both = queue && readAfter(text, projects());
      if (!both) announce(TEXT.notBoth);
      else announce((queue.addAfter(both.after, both.project, both.text) ? TEXT.afterThat : TEXT.afterNow)(both.after, both.project));
      return true;
    },
    link_code() {
      const r = newest();
      const { voice, page, shown } = linkCode(r?.text || r?.screen, (title, text) => ui.code(title, text));
      if (!shown) offer({ voice, page });
      else {
        restore();
        shown();
        speak(voice);
      }
      return true;
    },
    async to_phone() {
      const r = newest();
      if (!r) announce(TEXT.nothingToRepeat);
      else {
        try {
          announce((await toPhone?.(manager.project(), r.screen || r.text || r.voice)) ? TEXT.onPhone : TEXT.noPhone);
        } catch {
          announce(TEXT.phoneFailed);
        }
      }
      return true;
    },
    to_file() {
      const r = newest();
      if (!r) announce(TEXT.nothingToRepeat);
      else {
        try {
          const asked = history?.find({ project: manager.project(), kind: 'said', limit: 1 })[0]?.text;
          const name = toFile?.({ project: manager.project(), text: r.screen || r.text || r.voice, asked });
          announce(name ? TEXT.inFile(name) : TEXT.noFile);
        } catch {
          announce(TEXT.fileFailed);
        }
      }
      return true;
    },
    read_on: () => moveReading(0),
    read_skip: () => moveReading(1),
    read_back: () => moveReading(-1),
    async loose_ends() {
      const { voice, rows = [] } = await changes.loose();
      const page = () => ({ title: TEXT.looseTitle, all: true, items: rows.map((r) => ({ label: r.name, detail: r.detail, run: () => goTo(r.name, () => (whatNext ? OWN.what_next() : OWN.changes())) })) });
      offer({ voice, page: rows.length ? page : null });
      return true;
    },
    async checkpoint() {
      announce(marks ? await marks.make() : pick('这里存不了档。', 'Checkpoints cannot be made here.'));
      return true;
    },
    back_to_checkpoint() {
      const page = marks?.page();
      if (!page) announce(marks?.none() ?? pick('这里没有存档。', 'There are no checkpoints here.'));
      else {
        restore();
        openList(page);
      }
      return true;
    },
    redo() {
      if (!undo?.ask(true)) announce(TEXT.nothingToRedo);
      return true;
    },
    undo() {
      if (!undo?.ask()) announce(TEXT.nothingToUndo);
      return true;
    },
    reminders({ text } = {}) {
      const day = readDayOf(text, new Date(now()));
      const about = day ? null : readWhenOf(text);
      const every = reminders?.list() ?? [];
      const all = !about && !day; // the list "For me"
      const list = about ? meant(every, about) : every.filter((r) => (day ? sameDay(r.at, day) : !r.project));
      const rest = all ? [memos?.list().length ? TEXT.notedToo(memos.list().length) : '', every.length > list.length ? TEXT.claudeLater(every.length - list.length) : ''].filter(Boolean) : [];
      const line = (r) => `${r.every === undefined ? clockText(new Date(r.at), new Date(now())).trim() : `${everyText(r.every)} ${clockText(new Date(r.at), new Date(r.at)).trim()}`} ${r.about || pick('时间到', 'time is up')}`;
      if (about && !list.length && (/的/.test(about) || about.length > 30)) return act({ intent: 'to_claude', project: null, text }, 'voice'); // about reminders in their code
      if (about && !list.length) announce(TEXT.noneAbout(about));
      else if (list.length || rest.length) offer({ voice: [list.length ? `${list.slice(0, 3).map(line).join(pick('；', '; '))}${list.length > 3 ? pick(`；一共 ${list.length} 个`, `; ${list.length} in all`) : ''}${pick('。', '.')}` : TEXT.noReminders, ...rest].join(pick('', ' ')), page: reminderList && (() => reminderList(day, about ? list.map((r) => r.id) : null)) });
      else announce(day ? TEXT.noneOn(dayText(day, new Date(now()))) : TEXT.noReminders);
      return true;
    },
    move_reminder({ text }) {
      const move = readMove(text);
      const all = reminders?.list() ?? [];
      const found = meant(all, move?.words ?? '');
      if (!all.length) announce(TEXT.noReminders);
      else if (!found.length) announce(TEXT.noSuchReminder(move.words));
      else if (!move || found.length > 1) {
        restore();
        openList(() => reminderList(null, (found.length ? found : all).map((r) => r.id)));
      } else {
        const at = movedTo(found[0], move, new Date(now()));
        if (at) reminders.move(found[0].id, at);
        announce(at ? TEXT.movedTo(found[0].about, clockText(at, new Date(now()))) : TEXT.notMoved);
      }
      return true;
    },
    // One that is clearly meant goes at once; when it could be several, they pick from the list.
    unremind({ text }) {
      const words = readUnremind(text) ?? '';
      const all = reminders?.list() ?? [];
      const day = onlyDay(words, new Date(now()));
      const found = day ? all.filter((r) => sameDay(r.at, day)) : meant(all, words);
      if (!all.length) announce(TEXT.noReminders);
      else if (!found.length) announce(day ? TEXT.noneOn(dayText(day, new Date(now()))) : TEXT.noSuchReminder(words));
      else if (found.length === 1 && !(day && found[0].every !== undefined)) { // one that comes back does not go for the sake of a day
        const [gone] = found;
        reminders.remove(gone.id);
        const again = () => {
          if (Date.parse(gone.at) <= now()) return announce(TEXT.whenIsIt);
          reminders.add(new Date(gone.at), gone.about, { every: gone.every ?? null, project: gone.project ?? null });
          announce(TEXT.putBack(gone.about));
        };
        const page = () => ({ title: TEXT.dropped, items: [{ label: TEXT.fine, run: () => {} }, { label: TEXT.backAgain, detail: gone.about, run: again }] });
        offer({ voice: TEXT.unreminded(gone.about), page });
      } else {
        restore();
        openList(() => reminderList(null, found.map((r) => r.id)));
      }
      return true;
    },
    remind({ text, project = null }) {
      const there = project ?? manager.project();
      const r = reminders && parseReminder(text, new Date(now()));
      if (!r) announce(TEXT.whenIsIt);
      else {
        const at = r.every === null ? clockText(r.at, new Date(now())) : minutesOf(r.every) ? pick(`${everyText(r.every)}（从 ${clockText(r.at, r.at).trim()} 起）`, `${clockText(r.at, r.at)}, then ${everyText(r.every)}`) : pick(`${everyText(r.every)} ${clockText(r.at, r.at)} `, `${clockText(r.at, r.at)} ${everyText(r.every)}`);
        // "明天提醒我看这个回答": by then "this" says nothing, so what it was about goes with it.
        const e = OF_THIS.test(r.about) && history?.find({ project: there, kind: 'reply', limit: 1 })[0];
        if (e) r.about = `${/^(?:这个|这件事|这事|this|that)$/i.test(r.about) ? '' : `${r.about}${pick('：', ': ')}`}${gistOf(e)}`.slice(0, 200).replace(/[。.？?！!，,\s]+$/u, '');
        if (!r.about && rang && now() - rang.at < 30 * 60_000) r.about = rang.about; // "十分钟后再提醒我"
        if (!r.about && /叫醒|\bwake\b/i.test(text)) r.about = pick('起床', 'time to get up');
        const task = forClaude(r.about);
        if (task && minutesOf(r.every) < 60 && minutesOf(r.every)) {
          announce(TEXT.tooOften);
          return true;
        }
        reminders.add(r.at, task ?? r.about, { every: r.every, ...(task ? { project: there } : {}) });
        announce(task ? TEXT.askLater(at, there, task) : isWake(r.about) ? TEXT.alarmSet(at) : TEXT.reminderSet(at, r.about));
      }
      return true;
    },
    stopwatch({ text }) {
      const to = parseStopwatch(text) ?? 1;
      announce(device?.stopwatch?.(to) ? TEXT[`watch${to}`] : TEXT.noWatch);
      return true;
    },
    timer({ text }) {
      if (asksTimer(text)) {
        const left = device?.timerLeft?.() ?? 0;
        announce(left ? TEXT.timerLeft(left) : TEXT.noTimerHere);
        return true;
      }
      const more = addsTime(text);
      if (more !== null) {
        const left = device?.timerLeft?.() ?? 0;
        const sum = Math.min(240, Math.ceil(left / 60_000) + more);
        if (!left) return act({ intent: 'to_claude', project: null, text }, 'voice'); // no timer to add to: it is about their work
        announce(device.timer(sum) ? TEXT.timerMore(sum) : TEXT.noTimer);
        return true;
      }
      const minutes = parseTimer(text);
      if (minutes === null) announce(TEXT.whichTimer);
      else if (!device?.timer(minutes)) announce(TEXT.noTimer);
      else announce(minutes ? TEXT.timerSet(minutes) : TEXT.timerOff);
      return true;
    },
    async queue({ text }) {
      const words = readLater(text) ?? String(text ?? '').trim();
      const project = manager.project();
      if (!queue.busy(project) && !queue.list().some((i) => i.project === project)) return act({ intent: 'to_claude', project: null, text: words }, 'voice');
      try {
        queue.add(project, [words]);
        announce(TEXT.queued(words));
      } catch (err) {
        announce(err.message);
      }
      return true;
    },
    recap() {
      const talk = recent(manager.project()); // the oldest first
      const said = talk.findLast((e) => e.kind === 'said');
      const reply = talk.findLast((e) => e.kind === 'reply');
      if (!said && !reply) announce(TEXT.noRecap);
      else {
        const gist = (e) => e.voice || e.text.replace(/\s+/g, ' ').slice(0, 80);
        const voice = [said ? TEXT.youSaid(`${clockText(new Date(said.at), new Date(now())).trim()} `, gist(said)) : '', reply ? TEXT.claudeSaid(gist(reply)) : ''].filter(Boolean).join(pick('。', '. '));
        const rows = talk.toReversed().map((e) => ({ label: `${e.kind === 'said' ? '> ' : ''}${gist(e)}`, detail: clockText(new Date(e.at), new Date(now())).trim(), run: () => readAgain({ text: e.text, voice: '' }) }));
        offer({ voice, page: () => ({ title: TEXT.recapTitle, items: [...(whatNext ? [{ label: TEXT.nextRow, run: () => (comeBack(), OWN.what_next()) }] : []), ...rows] }) });
      }
      return true;
    },
    everyone() {
      const all = manager.overview();
      const at = all.filter((p) => p.busy).map((p) => ({ name: p.name, what: p.todo?.now || p.summary || p.tool || TEXT.thinking, min: Math.max(1, Math.round((now() - p.startedAt) / 60_000)) }));
      const fresh = all.filter((p) => !p.busy && inbox.has(p.name)).map((p) => `${p.name} ${TEXT.newAnswer}`);
      const broken = all.filter((p) => !p.busy && !inbox.has(p.name) && whyStopped.ended(p.name) === 'failed').map((p) => `${p.name} ${TEXT.brokeOff}`);
      const voice = [...at.map((p) => pick(`${spaced(p.name)}忙了 ${p.min} 分钟，在做：${p.what}`, `${p.name} has been busy for ${plural(p.min, 'minute')}: ${p.what}`)), ...fresh, ...broken].map((s) => `${s}${pick('。', '.')}`).join(pick('', ' ')) || TEXT.resting;
      const line = (p) => `${p.name} · ${p.busy ? pick(`忙 ${at.find((x) => x.name === p.name).min} 分钟`, `busy ${at.find((x) => x.name === p.name).min} min`) : inbox.has(p.name) ? TEXT.newAnswer : { failed: TEXT.brokeOff, stopped: TEXT.wasStopped }[whyStopped.ended(p.name)] ?? pick('闲着', 'idle')}`;
      if (all.length < 2) announce(voice, all.map(line).join('\n'));
      else offer({ voice, page: () => ({ title: TEXT.allTitle, all: true, items: all.map((p) => ({ label: p.name, detail: line(p).slice(p.name.length + 3), mark: inbox.has(p.name), run: () => goTo(p.name, p.active ? () => act({ intent: 'status', project: null, text: '' }, 'voice') : null) })) }) });
      return true;
    },
    memo({ text }) {
      if (ASKS_MEMO.test(String(text ?? '').trim())) {
        noting = now() + 60_000;
        announce(TEXT.noteWhat);
        return true;
      }
      const words = readMemo(text) ?? String(text ?? '').trim();
      try {
        memos.add(words, manager.project());
        announce(TEXT.memoKept, words);
      } catch (err) {
        announce(err.message);
      }
      return true;
    },
    show_pc({ text }) {
      const wanted = readShow(text) ?? { what: /剪贴板|复制|clipboard|copied/i.test(text) ? 'clipboard' : 'screen', ask: text };
      restore();
      pc.ask(wanted);
      return true;
    },
    that_day({ text }) {
      const cost = readCost(text, new Date(now()));
      const span = readSpan(text, new Date(now()));
      const day = readThatDay(text, new Date(now()));
      if (cost) announce(thatCost({ history, span: cost }));
      else if (span) offer(thatSpan({ history, span, project: manager.project(), when: clock, now: new Date(now()), read: readAgain }));
      else if (!day) announce(TEXT.whichDay);
      else offer(thatDay({ history, day, project: manager.project(), when: clock, now: new Date(now()), read: readAgain }));
      return true;
    },
    async find_code({ text }) {
      const words = readFindCode(text);
      if (!words) return act({ intent: 'to_claude', project: null, text }, 'voice');
      offer(await findCode(manager.project(), words));
      return true;
    },
    async file_log({ text }) {
      const changed = readFileChange(text);
      const at = changed ? null : readFileLine(text);
      const shows = changed ? null : (at?.name ?? readFileShow(text));
      const name = changed ?? shows ?? readFileLog(text);
      const answer = name && fileLog ? await fileLog(manager.project(), name, { open: Boolean(changed), card: Boolean(shows), line: at?.line ?? 0 }) : null;
      if (!answer) return act({ intent: 'to_claude', project: null, text }, 'voice'); // no file of this project
      if (answer.screen) announce(answer.voice, answer.screen);
      else offer(answer);
      return true;
    },
    async overview() {
      offer(await overview(manager.project()));
      return true;
    },
    look_up({ text }) {
      const words = readLookUp(text) ?? text;
      const found = lookUp({ history, words, project: manager.project(), when: clock, read: readAgain });
      // "Did we talk about login" may be about the conversation Claude is in; only a plain search ends at "nothing found".
      if (!found.page && !/找|搜|查|find|look up|search/i.test(text)) return act({ intent: 'to_claude', project: null, text }, 'voice');
      offer(found);
      return true;
    },
    keep_phrase() {
      const said = recent(manager.project()).findLast((e) => e.kind === 'said');
      if (!said) announce(TEXT.noRecap);
      else {
        try {
          keepPhrase(said.text);
          announce(TEXT.phraseKept(said.text));
        } catch (err) {
          announce(err.message);
        }
      }
      return true;
    },
    async lock_pc() {
      await pc.lock();
      return true;
    },
    async dictate({ text }) {
      const words = readDictation(text) ?? '';
      if (words) await pc.copy(words);
      else announce(TEXT.whatDictate);
      return true;
    },
    async code_block({ text }) {
      const want = readCodeBlock(text);
      if (!want) return act({ intent: 'to_claude', project: null, text }, 'voice');
      const r = newest();
      const { voice, page, run } = codeBlock(want, r?.text || r?.screen, { copy: (code) => pc.copy(code), show: showText });
      if (run) await run();
      else offer({ voice, page });
      return true;
    },
    async copy() {
      const r = newest();
      if (!r) announce(TEXT.nothingToRepeat);
      else await pc.copy(r.screen || r.text || r.voice);
      return true;
    },
    async ci() {
      const told = await ci.look(manager.project());
      const page = told.failed ? ciPage?.({ project: manager.project(), ...told }) : null; // as when the checks end by themselves
      if (page) offer({ voice: told.voice, page });
      else announce(told.voice, told.screen);
      return true;
    },
    async brief() {
      if (quiet?.ends()) quiet.until(null); // they are up before the night they asked for is over
      const { voice, screen, rows = [], week = '' } = await brief.make();
      const open = {
        reminder: () => ({ open: () => reminderList() }),
        answer: ({ name }) => ({ run: () => goTo(name, name === manager.project() ? () => OWN.repeat() : null) }),
        changes: ({ name }) => ({ run: () => goTo(name, () => (whatNext ? OWN.what_next() : OWN.changes())) }),
      };
      if (week || !rows.length) announce(voice, screen); // on a Monday there is more to read than a list holds
      else offer({ voice, page: () => ({ title: TEXT.today, all: true, items: rows.map((r) => ({ label: r.label, detail: r.detail, ...open[r.kind](r) })) }) });
      return true;
    },
    week: () => OWN.digest({ days: 7 }),
    digest({ days = 1 } = {}) {
      const { voice, rows = [] } = digest(days);
      const day = (at) => clockText(new Date(at), new Date(now())).trim();
      const of = (r) => () => ({ title: r.name, all: true, items: r.answers().map((e) => ({ label: (e.voice || e.text).replace(/\s+/g, ' '), detail: day(e.at), run: () => readAgain(e) })) });
      offer({ voice, page: rows.length ? () => ({ title: days === 1 ? TEXT.today : TEXT.week, all: true, items: rows.map((r) => ({ label: r.name, detail: r.detail, open: of(r) })) }) : null });
      return true;
    },
    usage() {
      const sums = today();
      const replies = sums.reduce((n, s) => n + s.replies, 0);
      const limits = manager.limits?.() ?? [];
      const lines = limits.map((w) => pick(`${w.name}用了 ${w.percent}%，${w.resets} 重置${w.out ? `，照现在的速度 ${w.out} 就会用完` : ''}。`, `${w.name}: ${w.percent}% used, resets at ${w.resets}${w.out ? `; at this pace it runs out at ${w.out}` : ''}.`));
      announce([pick(`今天 ${replies} 个回答。`, `${plural(replies, 'answer')} today.`), ...(lines.length ? lines : [TEXT.noLimits])].join(pick('', ' ')));
      return true;
    },
    async try_copy({ text }) {
      const task = readTryCopy(text) ?? text;
      const project = manager.project();
      announce(await (copies()?.start(project, task, (name, words) => this_.task(name, words, 'voice')) ?? Promise.reject(new Error(TEXT.noCopies))).catch((err) => err.message));
      return true;
    },
    choose({ text }) {
      const wanted = readChoice(text);
      announce(wanted && choices ? applyChoice(choices, manager.project(), wanted) : TEXT.whichChoice);
      return true;
    },
    for_all({ text }) {
      const task = readForAll(text);
      if (!task || !openList) return false;
      restore();
      openList(forAllPage({ task, projects: projects().map((p) => p.name), give: giveIfRoom, wait: lined.add, announce }));
      return true;
    },
    saying({ text }) {
      const s = readSaying(text);
      try {
        if (!s) announce(TEXT.whichSaying);
        else if (s.forget) announce(sayings?.forget(s.forget) ? TEXT.sayingGone(s.forget) : TEXT.noSaying(s.forget));
        else {
          sayings.add(s);
          announce(TEXT.sayingKept(s.say, s.does));
        }
      } catch (err) {
        announce(err.message);
      }
      return true;
    },
    async read_doc({ text }) {
      try {
        const doc = await docs.byName(manager.project(), readDocName(text) ?? text);
        this_.readAloud(doc.text);
      } catch (err) {
        announce(err.message);
      }
      return true;
    },
    also_called({ text }) {
      const wanted = readAlsoCalled(text, projects());
      if (!wanted || !alsoCalled) return act({ intent: 'to_claude', project: null, text }, 'voice');
      try {
        alsoCalled(wanted.project, wanted.name);
        announce(TEXT.alsoCalled(wanted.project, wanted.name));
      } catch (err) {
        announce(err.message); // the name is taken
      }
      return true;
    },
    name_talk({ text }) {
      const name = readTalkName(text);
      announce(name && nameTalk(name) ? TEXT.talkNamed(name) : TEXT.noTalkYet);
      return true;
    },
    ask_again() {
      missed()?.again();
      return true;
    },
    faster() {
      announce(pace(1) ? TEXT.faster : TEXT.noFaster);
      return true;
    },
    slower() {
      announce(pace(-1) ? TEXT.slower : TEXT.noSlower);
      return true;
    },
    louder() {
      device?.louder();
      announce(TEXT.louder);
      return true;
    },
    quieter() {
      device?.quieter();
      announce(TEXT.quieter);
      return true;
    },
    async second({ text }) {
      if (second) await second(text);
      return true;
    },
    call_me({ text }) {
      const wanted = readCallMe(text, projects());
      if (wanted?.all) {
        const n = callMe.wantAll(TEXT.allDone);
        announce(n ? TEXT.willCallAll(n) : TEXT.noneRuns);
        return true;
      }
      const project = wanted?.project ?? manager.project();
      announce(callMe.want(project) ? TEXT.willCall(project) : TEXT.nothingRuns(project));
      return true;
    },
    older: () => leaf(1),
    newer: () => leaf(-1),
    tests() {
      const t = manager.tests?.(manager.project()) ?? null;
      const words = testsSpoken(t, t ? sinceSaid(now() - t.at) : '');
      const give = (label, asked = label) => ({ label, run: () => act({ intent: 'to_claude', project: null, text: asked }, 'list') });
      const again = !t || t.stale || t.failed ? hasTests(scripts(manager.project())) : false;
      const items = [
        ...(t?.failed ? [give(TEXT.fixTests)] : []),
        ...(again ? [give(TEXT.runTests)] : []),
        ...(t?.failed ? (t.names ?? []).map((name) => give(name, TEXT.fixOne(name))) : []),
      ];
      offer({ voice: words, page: items.length ? () => ({ title: TEXT.testsTitle, items }) : null });
      return true;
    },
    async to_pc() {
      announce(toPc ? await toPc().catch((err) => err.message) : TEXT.notInDemo);
      return true;
    },
    test_after: () => testAfter(true),
    no_test_after: () => testAfter(false),
    async open_files() {
      announce(openChanged ? await openChanged(manager.project()) : pick('这里打不开电脑上的文件。', 'Files on the PC cannot be opened here.'));
      return true;
    },
    allowed({ text } = {}) {
      offer(allowed(text));
      return true;
    },
    async written() {
      const { voice, rows = [] } = await written();
      const page = () => ({ title: TEXT.writtenTitle, all: true, items: rows.map((r) => ({ label: r.name, detail: r.detail, run: () => goTo(r.name, () => (r.open ? OWN.changes() : OWN.commits())) })) });
      offer({ voice, page: rows.length ? page : null });
      return true;
    },
    open_list({ text }) {
      const key = readList(text);
      if (!key) return act({ intent: 'to_claude', project: null, text }, 'voice');
      const page = named?.(key);
      if (!page) announce(pick(`“${LISTS[key]}”现在是空的。`, `There is nothing under "${LISTS[key]}" now.`));
      else {
        restore();
        openList(page);
      }
      return true;
    },
    watch_setting({ text }) {
      const want = readWatchSetting(text);
      if (!want) return act({ intent: 'to_claude', project: null, text }, 'voice');
      if (!want.open) announce(changeWatch(want, device));
      else if (device?.openOwn?.(want.open)) restore();
      else announce(pick('手表没连上，或者固件太旧。', 'The watch is not connected, or its firmware is too old.'));
      return true;
    },
    figure({ text }) {
      const found = readFigure(text, new Date(now()));
      if (!found) return act({ intent: 'to_claude', project: null, text }, 'voice');
      announce(found.say, found.screen || found.say);
      return true;
    },
    async port_watch({ text }) {
      const want = readPortWatch(text);
      if (!want) return act({ intent: 'to_claude', project: null, text }, 'voice');
      announce(await portWatch.want(want));
      return true;
    },
    async open_web({ text }) {
      const what = readOpenWeb(text);
      if (!what) return act({ intent: 'to_claude', project: null, text }, 'voice');
      announce(await openWeb(manager.project(), what));
      return true;
    },
    async phone_port({ text }) {
      const port = readPhonePort(text);
      if (!port) return act({ intent: 'to_claude', project: null, text }, 'voice');
      const { voice, code } = await ports.phone(port);
      if (!code) announce(voice);
      else {
        restore();
        ui.code(code.title, code.url);
        speak(voice);
      }
      return true;
    },
    async port({ text }) {
      const port = readPort(text);
      if (!port) return act({ intent: 'to_claude', project: null, text }, 'voice');
      offer(await ports.on(port));
      return true;
    },
    async servers() {
      offer(await ports.servers());
      return true;
    },
    async release() {
      offer(await release(manager.project()));
      return true;
    },
    async old_branches() {
      offer(await oldBranches(manager.project()));
      return true;
    },
    async env() {
      offer(await env(manager.project()));
      return true;
    },
    async checkup() {
      show('reply', UI_STATE.REPLY, { text: pick('正在看这个项目……', 'Looking the project over…') }); // it takes a second or two
      offer(await checkup(manager.project()));
      return true;
    },
    waiting({ after = '' } = {}) {
      const page = waitingPage?.();
      const items = page?.items ?? [];
      const busy = manager.overview().filter((p) => p.busy).map((p) => p.name);
      const names = items.slice(0, 3).map((i) => (/^\d+$/.test(i.detail ?? '') ? TEXT.manyOf(i.label, i.detail) : i.label)).join(pick('，', '; '));
      const voice = items.length ? TEXT.waits(items.length, names) : TEXT.nothingWaits;
      offer({ voice: `${voice}${busy.length ? TEXT.stillBusy(busy.join(pick('、', ', '))) : ''}${after}`, page: items.length ? waitingPage : null });
      return true;
    },
    async what_next() {
      offer(await whatNext(manager.project()));
      return true;
    },
    async wrong_key() {
      announce(await wrongKey());
      return true;
    },
    about_walkie() {
      const d = device?.state() ?? {};
      const parts = [d.version ? TEXT.firmwareIs(d.version) : TEXT.noFirmware, d.newer ? TEXT.firmwareNew(d.newer) : '', TEXT.upFor(Math.round(process.uptime() / 60)), TEXT.howUpdate].filter(Boolean);
      announce(parts.slice(0, -1).join(pick('', ' ')), parts.join('\n'));
      return true;
    },
    async pc_battery() {
      announce(await pcPower.say());
      return true;
    },
    meeting_over() {
      quiet?.until(null);
      return OWN.everyone();
    },
    async against() {
      offer(await against(manager.project()));
      return true;
    },
    async remote_news() {
      offer(await remoteNews(manager.project()));
      return true;
    },
    async stashes() {
      offer(await stashes(manager.project()));
      return true;
    },
    async licences() {
      offer(await licences(manager.project()));
      return true;
    },
    async midway() {
      offer(await midway(manager.project()));
      return true;
    },
    async versions() {
      offer(await versions(manager.project()));
      return true;
    },
    async deps() {
      show('reply', UI_STATE.REPLY, { text: pick('正在问 npm……', 'Asking npm…') }); // it goes through every package
      offer(await deps(manager.project()));
      return true;
    },
    // Its list, while there is one. Without any, what the plan is only Claude can say.
    claude_list({ text }) {
      const list = manager.overview().find((p) => p.active)?.todo;
      if (!list) return act({ intent: 'to_claude', project: null, text }, 'voice');
      const left = list.items.filter((i) => i.status !== 'completed');
      offer({ voice: left.length ? TEXT.listAt(list, left.find((i) => i.text !== list.now && i.status === 'pending')?.text ?? '') : TEXT.listDone(list.total), page: claudeList });
      return true;
    },
    run_how({ text }) {
      const what = readRunHow(text);
      const told = what && runHow(what, scripts(manager.project()), { ask: (t) => act({ intent: 'to_claude', project: null, text: t }, 'voice'), all: () => OWN.open_list({ text: pick('看看脚本', 'show the scripts') }) });
      if (!told) return act({ intent: 'to_claude', project: null, text }, 'voice');
      offer(told);
      return true;
    },
    did({ text }) {
      const told = didText(readDid(text) ?? 'all', manager.steps?.() ?? [], { tell: showText, open: (file) => OWN.file_log({ text: pick(`看看 ${file}`, `show me ${file}`) }) });
      if (!told) return act({ intent: 'to_claude', project: null, text }, 'voice');
      offer(told);
      return true;
    },
    async spent() {
      const { voice, screen } = spentText(spent(manager.project()));
      announce(voice, screen);
      return true;
    },
    async standup() {
      const { voice, rows = [] } = await standup();
      const page = () => ({ title: TEXT.standupTitle, all: true, items: rows.map((r) => ({ label: r.name, detail: r.detail, run: () => goTo(r.name, () => (!r.open ? OWN.commits() : whatNext ? OWN.what_next() : OWN.changes())) })) });
      offer({ voice, page: rows.length ? page : null });
      return true;
    },
    async any_keys() {
      offer(await anyKeys(manager.project()));
      return true;
    },
    async ready() {
      offer(await ready(manager.project()));
      return true;
    },
    async todos() {
      offer(await todos(manager.project()));
      return true;
    },
    async branches() {
      offer(await branches(manager.project()));
      return true;
    },
    clock() {
      announce(timeText(new Date(now())));
      return true;
    },
    battery() {
      announce(batteryText(device?.state?.() ?? {}));
      return true;
    },
    how_long() {
      const here = manager.overview().find((p) => p.active);
      announce(howLong(here, history?.find({ project: here.name, kind: 'reply', limit: 20 }).map((e) => e.ms) ?? [], now()));
      return true;
    },
    help({ text } = {}) {
      const words = readHelpAbout(text);
      const some = words && helpAbout?.(words);
      if (words && !some) return act({ intent: 'to_claude', project: null, text }, 'voice'); // "how do I say this in French"
      if (some) {
        offer({ voice: TEXT.aboutThat, page: some });
        return true;
      }
      restore();
      openList(help);
      return true;
    },
    async about_project() {
      offer(await aboutIt(manager.project()));
      return true;
    },
    async own_version() {
      offer(await ownVersion(manager.project()));
      return true;
    },
    async uses() {
      offer(await uses(manager.project()));
      return true;
    },
    // "别读了": the press to say it has cut the reading off already. Without any it is about reading at all.
    stop_reading() {
      if (now() - cutAt > 60_000) return OWN.mute();
      cutAt = 0;
      showText(TEXT.noMoreOfThis); // shown and not said
      return true;
    },
    // "不对" while Claude works: it stops before more goes wrong, and what is wrong comes next. After an answer it is a reply to it.
    async wrong({ text }) {
      if (!work.busy) return act({ intent: 'to_claude', project: null, text }, 'voice');
      retry?.drop(manager.project());
      await manager.handle({ intent: 'stop', project: null, text: '' });
      announce(TEXT.wrongHow);
      return true;
    },
    newcomer({ text }) {
      const wanted = readNewcomer(text);
      if (!wanted) return act({ intent: 'to_claude', project: null, text }, 'voice');
      offer(answerNewcomer(wanted, { project: manager.project(), days: history?.keepDays ?? 0, setLanguage: (lang) => device?.setLanguage(lang), help: () => OWN.help(), keys: () => OWN.keys() }));
      return true;
    },
    daily({ text }) {
      const wanted = readDaily(text);
      if (!wanted || !brief || !quiet || !voices) return act({ intent: 'to_claude', project: null, text }, 'voice');
      offer(setDaily(wanted, { brief, quiet, voices, say: sayAnyway }));
      return true;
    },
    async walkie_check() {
      offer(walkieCheck(await checks()));
      return true;
    },
    // The reminder that rang last, as long as that is not long ago.
    snooze({ text }) {
      const { minutes } = readSnooze(text) ?? { minutes: 10 };
      if (!rang || now() - rang.at > 30 * 60_000) {
        const plainly = parseReminder(text, new Date(now()));
        return act({ intent: plainly ? 'remind' : 'to_claude', project: null, text }, 'voice');
      }
      const { about } = rang;
      rang = null;
      reminders.add(new Date(now() + minutes * 60_000), about);
      announce(TEXT.snoozed(minutes, about));
      return true;
    },
    keys() {
      offer(keysHelp());
      return true;
    },
    always_allow() {
      announce(TEXT.alwaysWhere);
      return true;
    },
    leaving() {
      const told = goingOut?.({ tell: announce, lock: echo ? null : () => OWN.lock_pc() }); // a page can lock nothing: only the watch does
      if (!told) return act({ intent: 'to_claude', project: null, text: pick('我要出门了。', 'I am going out.') }, 'voice');
      offer(told);
      return true;
    },
    // What they missed is asked again; without any, what waits for them.
    back() {
      const usual = cameBack?.() ? TEXT.maySleep : '';
      if (missed()?.list().length) {
        missed().again();
        return true;
      }
      return OWN.waiting({ after: usual });
    },
    async good_night() {
      const n = await night?.();
      if (!n || !quiet) announce(TEXT.whenQuiet);
      else {
        announce(n.voice); // said before it goes quiet
        quiet.until(n.until);
      }
      return true;
    },
    hush({ text }) {
      const at = readHush(text, new Date(now()));
      if (!at || !quiet) announce(TEXT.whenQuiet);
      else {
        cancelSpeech();
        quiet.until(at);
        announce(TEXT.quietUntil(clockText(at, new Date(now())).trim()));
      }
      return true;
    },
    no_sound() {
      const why = whySilent({ muted: !voicePref.get(), quiet, volume: device?.state?.().volume ?? null });
      if (why.unmute) voicePref.set(true);
      if (why.volume !== null) device.volume(why.volume);
      sayAnyway(why.say);
      return true;
    },
    mute() {
      cancelSpeech();
      voicePref.set(false);
      announce(TEXT.muted);
      return true;
    },
    unmute() {
      quiet?.until(null);
      voicePref.set(true);
      if (quiet?.active()) { // the hours of every day are not over with this
        const { say } = whySilent({ muted: false, quiet, volume: null });
        sayAnyway(say);
        return true;
      }
      announce(TEXT.unmuted);
      return true;
    },
  };

  function cancelled() {
    if (closed()) return;
    log('turn: the take was cancelled from the device');
    current = null;
    if (held) flushHeld();
    else restore();
  }

  function unclear(text = TEXT.again, ms = unclearMs) {
    showError(text);
    const mine = epoch;
    void sleep(ms, life.signal).then((elapsed) => {
      if (elapsed && epoch === mine) restore();
    });
  }

  // ---- a spoken reason for a denial. The device sends the answer (APPROVAL_RES) when they let go of the key, and the take
  // ends a moment later or a moment sooner, so the two meet here in either order.

  async function reasonTake(pcm, id) {
    reasons.set(id, { text: null });
    let text = '';
    try {
      const heard = await speech.hear(pcm, { currentProject: manager.project(), busy: work.busy, classify: false, signal: life.signal });
      if (heard.status === 'ok') text = heard.transcript;
    } catch (err) {
      if (!isAbort(err)) log(`turn: the reason could not be heard: ${err?.message ?? err}`);
    }
    const reason = reasons.get(id);
    if (!reason) return; // its approval ended while it was being heard
    reason.text = text;
    settle(id);
  }

  // The volume changes at once, the time is said; the rest waits until the request has its answer.
  function asideOf(intent, r) {
    if (intent === 'louder') device?.louder();
    if (intent === 'quieter') device?.quieter();
    if (r) speak(intent === 'louder' || intent === 'quieter' ? whatText(r) : intent === 'clock' ? clockText(new Date(now()), new Date(now())).trim() : TEXT.requestFirst, { always: true });
  }

  // Answers the denial of `id` once both the verdict and the words are in.
  function settle(id) {
    const verdict = verdicts.get(id);
    const reason = reasons.get(id);
    if (!verdict || !reason || reason.text === null) return;
    verdict.ctl.abort();
    verdicts.delete(id);
    reasons.delete(id);
    const saidOf = withoutLead(reason.text); // "嗯，可以"
    const other = fixedPhrase(reason.text, projects())?.intent;
    const always = other === 'always_allow'; // neither a yes nor a no
    const wait = asksTime(saidOf);
    const yes = saysYes(saidOf);
    const what = asksWhat(saidOf);
    // "几点了", "大声点": nothing to do with the request, so it is no reason to refuse it.
    const aside = ASIDE.has(other);
    if (always || wait || yes || what || aside || asksWhy(saidOf)) {
      const r = approvals.again(id);
      if (aside) return void asideOf(other, r);
      if (r) speak(what ? whatText(r) : yes ? yesText(r.risk) : wait ? leftText(approvals.leftMs()) : always ? `${TEXT.alwaysNow}${pick('', ' ')}${TEXT.alwaysWhere}` : asksSafe(saidOf) ? safeText(r) : whyText({ ...r, said: manager.said(r.project) }), { always: true });
      return;
    }
    const asked = approvals.current();
    approvals.answer(id, { allow: false, reason: reason.text });
    // "停" as the reason: refusing this one step would let Claude look for another way, so the work ends too.
    if (fixedPhrase(reason.text, projects())?.intent !== 'stop') return;
    const project = asked?.id === id && asked.project ? asked.project : manager.project();
    retry?.drop(project);
    void manager.stop(project).then(
      (ended) => ended && announce(TEXT.stoppedThere([project])),
      (err) => log(`turn: ${project} could not be stopped: ${err?.message ?? err}`)
    );
  }

  function onVerdict({ id, allow, reasonFollows }) {
    if (allow || !reasonFollows) {
      if (!approvals.answer(id, { allow })) log(`turn: an answer came for approval ${id}, which is not the one on the screen`);
      return;
    }
    verdicts.get(id)?.ctl.abort();
    const verdict = { ctl: new AbortController() };
    verdicts.set(id, verdict);
    void sleep(reasonWaitMs, verdict.ctl.signal).then((elapsed) => {
      if (!elapsed || reasons.has(id)) return; // answered, or the words are on their way
      verdicts.delete(id);
      log(`turn: no spoken reason came for approval ${id}`);
      approvals.answer(id, { allow: false });
    });
    settle(id);
  }

  function forget(id) {
    verdicts.get(id)?.ctl.abort();
    verdicts.delete(id);
    reasons.delete(id);
  }

  // ---- wiring

  manager.on('working', (w) => {
    if (w.background) return refreshNote();
    Object.assign(work, { busy: true, tool: w.tool, summary: w.summary, startedAt: w.startedAt, todo: w.todo ?? null });
    driven(showWorking);
  });
  manager.on('idle', (p) => {
    if (p?.background) return refreshNote();
    work.busy = false;
    if (shown === 'working') showIdle();
  });
  function behind(project, voice, screen, { matters = false } = {}) {
    inbox.put(project, { voice, screen });
    if (matters || !choices?.get(project).calm) device?.chime(CHIME.OTHER);
    refreshNote();
  }
  const second = choices && history ? createSecond({ store, manager, choices, history, announce: (words) => announce(words), send: (ask) => act({ intent: 'to_claude', project: null, text: ask }, 'second') }) : null;
  const portWatch = createPortWatch({ ring: () => device?.ring?.(CHIME.OTHER), say: (words) => speak(words, { always: true }) });
  const callMe = createCallMe({ manager, ring: () => device?.ring?.(CHIME.OTHER), say: (words) => speak(words, { always: true }) });
  const whyStopped = createWhyStopped({ manager, now });
  manager.on('reply', (r) => {
    const called = r.kind !== 'compact' && callMe.tell(r.project, TEXT.called(r.project, r.voice ?? ''));
    const warned = r.tests ? testsWarning(r.tests, r.voice ?? '') : '';
    if (r.tests) r = { ...r, voice: [r.voice, warned].filter(Boolean).join(pick('', ' ')), screen: `${r.screen || r.voice}\n\n${testsList(r.tests)}` };
    if (r.kind !== 'compact') last.set(r.project, { voice: r.voice, screen: r.screen, text: r.text });
    if (r.background) return behind(r.project, r.voice, r.screen || r.voice, { matters: Boolean(r.tests?.failed) });
    if (!called && (!r.voice?.trim() || !voicePref.get())) device?.chime(CHIME.DONE);
    driven(() => show('reply', UI_STATE.REPLY, { project: r.project, text: r.screen || r.voice, keep: r.kind !== 'compact' }));
    const answer = { project: r.project, voice: r.voice ?? '', at: now() };
    if (away()) unheard = answer;
    else if (r.voice?.trim() && !called) sayAnswer(answer);
  });
  function trouble(p, text) {
    if (p.background) return behind(p.project, text, text, { matters: true });
    device?.chime(CHIME.ERROR);
    driven(() => showError(text));
  }
  manager.on('failure', (f) => void callMe.tell(f.project ?? manager.project(), TEXT.calledBad(f.project ?? manager.project())));
  manager.on('failure', (f) => trouble(f, [f.message, retry?.after(f)].filter(Boolean).join(pick('。', ' '))));
  manager.on('notice', (n) => trouble(n, n.text));
  manager.on('warning', ({ text }) => outside({ name: 'Claude', voice: text, screen: text }));
  manager.on('project', ({ name }) => {
    const here = manager.overview?.().find((p) => p.name === name); // it may have been at work in the background
    if (here) Object.assign(work, { busy: here.busy, tool: here.tool, summary: here.summary, startedAt: here.startedAt ?? 0, todo: here.todo ?? null });
    if (shown === 'idle' || (here && shown === 'working')) restore();
  });

  approvals.on('show', (r) => ui.approval({ id: r.id, tool: `${r.tool}${r.project && r.project !== manager.project() ? ` · ${r.project}` : ''}${r.behind ? ` +${r.behind}` : ''}`, preview: r.preview, risk: r.risk }));
  // Once more, half-way: the first sound may have been missed. In quiet hours it is as quiet as the first.
  approvals.on('show', ({ id }) => {
    const t = setTimeout(() => approvals.current?.()?.id === id && device?.chime(CHIME.ASK), REMIND_MS);
    t.unref?.();
  });
  approvals.on('clear', ({ id }) => {
    forget(id);
    ui.approvalClear(id);
  });

  ui.on('cancel', () => {
    if (current?.phase === 'confirm') current.ctl.abort();
  });
  reminders?.onChange?.(refreshNote);
  const waker = createWake({ ring: () => device?.ring?.(CHIME.OTHER) });
  for (const key of ['cancel', 'stop', 'dismiss', 'repeat', 'pick', 'back', 'closed', 'menu', 'replies', 'shortcut', 'verdict']) ui.on(key, () => waker.stop());
  ui.on('repeat', () => void act({ intent: 'repeat' }, 'key').catch((err) => log(`turn: ${err?.message ?? err}`)));
  ui.on('stop', () => {
    retry?.drop(manager.project());
    manager
      .handle({ intent: 'stop' })
      .then((done) => done?.speak && announce(done.speak))
      .catch((err) => log(`turn: stopping failed: ${err?.message ?? err}`));
  });
  ui.on('dismiss', () => {
    filling = null;
    if (shown === 'reply' || shown === 'error') restore();
  });
  ui.on('switching', () => {
    log('turn: the device is switching to its other firmware');
    cancelSpeech();
  });
  ui.on('verdict', onVerdict);

  link.on('audio-up', onUp);
  link.on('played', (p) => {
    if (p.reason === 1) cancelSpeech(); // stopped from the S3's key: nothing more of it, nor of what waits behind it
  });
  link.on('down', () => {
    idle?.abort();
    collector.reset();
    releaseTalk();
    unheard ??= saying;
    cancelSpeech();
  });
  link.on('hello', () => {
    idle?.abort();
    collector.reset();
    releaseTalk();
    sayUnheard();
  });

  function outside({ name, voice, screen }) {
    device?.chime(CHIME.OTHER);
    if (shown === 'idle' && !collector.open && !work.busy && device?.state().connected !== false) return announce(voice, screen);
    inbox.put(name, { voice, screen });
    refreshNote();
  }

  async function settled() {
    let tails;
    do {
      tails = [turnTail, speakTail];
      await Promise.all(tails);
    } while (tails[0] !== turnTail || tails[1] !== speakTail);
  }

  // A project that finds no room waits without an error on the screen.
  const giveIfRoom = (project, words) => manager.hasRoom(project) && this_.task(project, words, 'voice');
  const lined = createWaiting({ manager, give: giveIfRoom });
  const this_ = {
    settled,
    announce,
    inbox,
    // One thing to do, from somewhere other than the microphone: `via` is 'list' or 'page'.
    async run(answer, via = 'list') {
      if (closed()) return false;
      cancelSpeech();
      const said = await act(answer, via);
      if (!said) restore();
      return said;
    },
    // Puts a text on the screen to be read again, and says `voice` when there is one.
    // A text of theirs, on the screen and read out.
    readAloud(text) {
      cancelSpeech();
      readAloud(text);
    },
    // The numbered points of the last answer: how many there are and the page with them, or null.
    points() {
      const r = newest();
      const list = r ? pointsOf(r.text || r.screen) : [];
      return list.length ? { count: list.length, page: () => pointsPage(list, pointDoors) } : null;
    },
    reread({ screen, voice = '' }) {
      echo?.({ text: screen });
      show('reply', UI_STATE.REPLY, { text: screen });
      if (voice) speak(voice, { always: true });
    },
    // A phrase of theirs, from the list; one with a blank is filled by what they say next.
    // One of the sentences walkie answers itself, from the page: it shows on the watch as if it had been said, and what it brought comes back. Null when
    // it is not one of those, or is one that only the wrist may say.
    // far: from the page on a phone.
    canAsk(text, far = false) {
      const answer = fixedPhrase(text, projects());
      return Boolean(answer && (OWN[answer.intent] || MANAGED.has(answer.intent)) && !WRIST_ONLY.has(answer.intent) && !(far && PC_ONLY.has(answer.intent)) && answer.intent !== 'open_list'); // the page has tabs of its own
    },
    async ask(text, far = false) {
      if (closed() || !this_.canAsk(text, far)) return null;
      const answer = fixedPhrase(text, projects());
      cancelSpeech();
      return hearing(async () => {
        if (!(await act(answer, 'page'))) restore();
      }, far);
    },
    // A row of a list that ask() brought, chosen on the page. Null when that list is too old, or about another project.
    async pick(id, at, far = false) {
      const list = listed.get(id);
      if (far && !list?.far) return null; // a phone goes on only with what a phone has asked
      const item = list && (list.project === null || list.project === manager.project()) ? list.items[at] : null;
      if (closed() || !item || !(item.run || item.open || item.load)) return null;
      cancelSpeech();
      return hearing(async () => {
        const next = item.open ?? (item.load ? await item.load() : null);
        if (next) {
          const p = next();
          return void echo?.({ text: [p.title, p.text].filter(Boolean).join('\n'), ...rowsOf(p) });
        }
        closeList?.();
        await item.run?.();
      }, far);
    },
    // A row of a list, or an answer of walkie's own, that did not work.
    failed: (why) => announce(TEXT.ownFailed(why)),
    // One of the examples of the help, as if they had said it.
    example: (text) => act(fixedPhrase(text, projects()) ?? { intent: 'to_claude', project: null, text }, 'list'),
    phrase: (text) => (BLANK.test(text) ? (cancelSpeech(), fill(text, 'list')) : this_.run({ intent: 'to_claude', project: null, text })),
    // The rest of an answer that takes more than one screenful to send: {next, total} when there is more, and showing it.
    // What the newest answer asks them to choose from.
    offers() {
      if (manager.overview().some((p) => p.active && p.busy)) return [];
      const asked = readOffers(newest()?.text);
      return asked.length ? asked : nextSteps(manager.did?.() ?? {}, { canTest: () => hasTests(scripts(manager.project())), canPush: () => pushable(manager.project()), canCommit: () => inGit(manager.project()) });
    },
    more: () => (long && long.at + 1 < long.parts.length ? { next: long.at + 2, total: long.parts.length } : null),
    showMore() {
      if (!long || long.at + 1 >= long.parts.length) return;
      long.at++;
      show('reply', UI_STATE.REPLY, { project: long.project, text: mark(), part: true });
    },
    // News from outside walkie's own sessions: told at once when nothing else is going on, and kept for later otherwise.
    outside,
    // How the last turn of a project ended, when not with an answer: 'failed', 'stopped' or ''.
    ended: whyStopped.ended,
    // Gives a project something to do on their behalf, whichever one is on the screen. True when Claude has it.
    refreshNote,
    task(project, text, via, blocks) {
      const started = !closed() && manager.ask(project, text, blocks);
      if (started) tell('sent', { project, text, via });
      return Boolean(started);
    },
    // One of their reminders is due.
    reminded({ at, about, late, project }) {
      if (project) {
        const started = !late && manager.ask(project, about);
        if (started) tell('sent', { project, text: about, via: 'timer' });
        const said = started ? TEXT.askedNow(project, about) : TEXT.askMissed(clockText(new Date(at), new Date(now())), project, about);
        return outside({ name: TEXT.reminder, voice: said, screen: said });
      }
      rang = { about, at: now() };
      if (!late && isWake(about)) waker.start();
      const text = late ? TEXT.remindedLate(clockText(new Date(at), new Date(now())), about) : TEXT.reminded(about);
      outside({ name: TEXT.reminder, voice: text, screen: text });
    },
    // A question of Claude's, said over whatever the screen shows, and the end of saying it.
    asks(text) {
      device?.chime(CHIME.ASK);
      speak(text);
    },
    // A word in passing: heard, and nothing changes on the screen.
    nudge(text) {
      device?.chime(CHIME.OTHER);
      speak(text);
    },
    hush: cancelSpeech,
    // Says a text now, whether or not answers are read out, and leaves the screen as it is.
    say(text) {
      cancelSpeech();
      speak(text, { always: true });
    },
    showing: () => shown,
    // Nothing is being said, heard or done.
    free: () => shown === 'idle' && !work.busy && !collector.open && !current,
    on(name, fn) {
      events.on(name, fn);
      return () => events.off(name, fn);
    },
    // Ends the take that is being heard and the speech, and resolves when they have let go.
    async close() {
      lined.close();
      portWatch.close();
      life.abort();
      idle?.abort();
      cancelSpeech();
      for (const verdict of verdicts.values()) verdict.ctl.abort();
      verdicts.clear();
      reasons.clear();
      releaseTalk();
      await settled();
    },
  };
  return this_;
}
