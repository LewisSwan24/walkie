// The fixed-phrase table: the last resort when no model gave a valid intent (spec 6.5). A phrase counts only when it
// is the WHOLE utterance, so 「停止服务之前先备份数据库」 is work for Claude and never a stop. A miss is cheap: the
// utterance goes to Claude as text.
import { findProject, normalizeName } from '../config/projects.js';
import { readDictation, readShow } from '../desktop/pc.js';
import { readChoice } from '../config/choose.js';
import { readForAll } from '../turn/all.js';
import { readSaying } from './sayings.js';
import { readDocName } from '../turn/docs.js';
import { readTryCopy } from '../git/copies.js';
import { readTalkName } from '../handoff/names.js';
import { readFindCode } from '../turn/find-code.js';
import { readOpenWeb } from '../desktop/open-web.js';
import { readPhonePort, readPort } from '../desktop/ports.js';
import { readWatchSetting } from '../device/watch-settings.js';
import { readList } from '../ui/names.js';
import { readAlsoFor } from '../turn/also-for.js';
import { readFigure } from '../turn/figure.js';
import { readPortWatch } from '../turn/port-watch.js';
import { readLookUp } from '../turn/look-up.js';
import { readCost, readSpan, readThatDay } from '../turn/that-day.js';
import { readUnqueue, readLater } from '../turn/queue.js';
import { readCallMe } from '../turn/call-me.js';
import { readSecond } from '../turn/second.js';
import { ASKS_MEMO, readMemo, readMemoDrop } from '../turn/memos.js';
import { readAfter } from '../turn/after.js';
import { readLearnWord } from '../turn/learn-word.js';
import { readHelpAbout } from './examples.js';
import { readNewcomer } from '../turn/newcomer.js';
import { readNumbered } from '../git/github.js';
import { readCommitSpan } from '../git/log.js';
import { readAwake } from '../desktop/awake.js';
import { readRulesAsked } from '../perm/rules-said.js';
import { readCodeBlock } from '../turn/code-block.js';
import { readRunHow } from '../turn/run-how.js';
import { readDid } from '../turn/what-it-did.js';
import { simplified } from './script.js';
import { readWish } from '../turn/wish.js';
import { readDaily } from '../turn/daily.js';
import { readSnooze } from '../turn/wake.js';
import { readStopThere } from '../turn/stop-there.js';
import { readAlsoCalled } from '../turn/also-called.js';
import { readFileChange, readFileLine, readFileLog, readFileShow } from '../turn/file-log.js';
import { readPoints } from '../turn/points.js';
import { readDayOf, readMove, readWhenOf } from '../turn/move-reminder.js';
import { readUnremind } from '../turn/unremind.js';
import { addsTime, asksTimer, forClaude, ASKS_REMINDER, noSuchDay, parseReminder, parseStopwatch, parseTimer, readHush, wrongTimer } from '../turn/when.js';
import { claudeFor } from '../turn/elsewhere.js';

// These go on to Claude when walkie has no answer of its own, so they need what was said.
const MAY_PASS = new Set(['wrong', 'claude_list', 'allowed']);
const PHRASES = {
  taught: ['我教过你什么', '我教了你什么', '我都教过你什么', '你学会了什么', '有哪些自定义说法', '我的说法', '有哪些说法', '看看我教的', '自定义的说法', 'what did i teach you', 'what have i taught you', 'what did you learn from me', 'my sayings', 'show my sayings', 'show my shortcuts', 'which sayings do i have'],
  any_keys: ['有没有把密钥提交进去', '密钥有没有提交进去', '我有没有提交密钥', '有没有提交密钥', '有没有泄露密钥', '密钥泄露了吗', '改动里有没有密钥', '提交里有没有密钥', '检查一下密钥', 'did i commit any secrets', 'did i commit any keys', 'did i commit a secret', 'did i commit a key', 'any secrets in my commits', 'any keys in my commits', 'any secrets in my changes', 'check for secrets', 'check for keys', 'are there any secrets in the code'],
  redo: ['恢复', '恢复改动', '恢复刚才的改动', '把改动放回去', '把改动加回来', '再改回去', '改回去吧', '重做', '撤销刚才的撤销', '别撤了', '不该撤的', 'redo', 'redo that', 'undo the undo', 'put it back', 'put the changes back', 'bring the changes back'],
  never_mind: ['没事', '没事了', '没什么', '没什么事', '算了', '算了吧', '不用了', '不用', '当我没说', 'never mind', 'nevermind', 'forget it', 'no thanks', 'no thank you', 'nothing', 'it was nothing'],
  leaving: ['我要出门了', '我出门了', '我出去一下', '我要出去了', '我走了', '我先走了', '我要走了', '我离开一会儿', '我要离开一会儿', "i'm going out", 'i am going out', "i'm leaving", 'i am leaving', "i'm heading out", 'i am heading out', "i'm off", 'i have to go', "i'm stepping out"],
  back: ['我回来了', '我到家了', '我回来啦', 'i am back', 'im back', "i'm back", "i'm home", 'i am home'],
  claude_list: ['计划是什么', '看看计划', '看一下计划', '计划进行到哪了', '计划做到哪了', '计划做完几步了', '做完几步了', '待办做完几个了', '待办清单', '任务列表', '列一下待办', '你的待办', '下一步是什么', '步骤有哪些', '还有哪几步', '接下来还有什么', "what's the plan", 'what is the plan', 'show me the plan', 'how far is the plan', "what's on your list", "what's left on your list", 'show me your list', 'which steps are left', "what's the next step", '看看计划清单', '计划清单', 'show the todo list', 'show me the todo list', 'show the plan'],
  no_sound: ['怎么没声音', '怎么没有声音', '没声音', '没有声音', '没声音了', '手表没声音', '这个手表没声音', '手表怎么没声音', '听不到', '听不到声音', '怎么不说话了', '你怎么不说话', '怎么不读了', '为什么没有声音', 'no sound', 'there is no sound', 'there is no sound on the watch', 'why is there no sound', "i can't hear anything", 'i hear nothing', 'why are you silent', 'why are you not talking'],
  my_issues: ['分配给我的issue', '我的issue', '有哪些issue是我的', '我有哪些issue', '分配给我的问题', 'issues assigned to me', 'my issues', 'which issues are mine', 'what is assigned to me', "what's assigned to me"],
  my_reviews: ['谁要我review', '有要我审的pr吗', '有哪些pr等我审', '等我审的pr', '要我审什么', '有没有要我review的', '有谁等我审', 'review requests', 'any review requests', 'which prs need my review', 'what do i have to review', 'who wants my review', 'prs waiting for my review'],
  own_version: ['现在什么版本', '现在是什么版本', '现在是哪个版本', '这个项目是什么版本', '这个项目的版本', '项目版本', '项目的版本号', '版本号是多少', '当前版本', '到哪个版本了', 'what version is it', 'what version are we on', 'which version are we on', 'current version', "what's the current version", 'project version', "what's the version number"],
  uses: ['用了哪些依赖', '用了什么依赖', '用到了哪些依赖', '装了哪些依赖', '有哪些依赖', '用了哪些库', '用了什么库', '用了哪些包', '依赖有哪些', '依赖列表', 'which packages do we use', 'what packages do we use', 'which packages does it use', 'what libraries do we use', 'which libraries do we use', 'what dependencies do we have', 'which dependencies do we have', 'list the dependencies', 'list the packages'],
  wrong: ['不对', '不对不对', '错了', '你搞错了', '你理解错了', '你弄错了', '不是这个意思', '不是这样', '我不是这个意思', "that's wrong", 'that is wrong', "that's not it", "that's not what i meant", "no that's not what i meant", 'you got it wrong', 'you misunderstood', '听错了', '你听错了', '你没听对', 'you misheard me', 'you misheard', 'you heard me wrong'],
  walkie_check: ['检查一下 walkie', 'walkie 正常吗', 'walkie 出问题了', 'walkie 是不是坏了', 'walkie 体检', '给 walkie 做个体检', 'check walkie', 'is walkie ok', 'is walkie okay', 'is walkie working', 'something is wrong with walkie', 'run a health check', 'run the health check', 'walkie health check'],
  stop_reading: ['别读了', '不用读了', '别念了', '不用念了', '停止朗读', '不读了', 'stop reading', 'stop talking', 'you can stop reading', 'no need to read it'],
  about_project: ['这个项目是做什么的', '这个项目是干什么的', '这个项目是干嘛的', '介绍一下这个项目', '这是什么项目', '项目介绍', 'README 说了什么', 'what is this project', 'what is this project about', 'what does this project do', 'what does this repo do', 'introduce this project', 'what does the readme say'],
  keys: ['按键怎么用', '两个键怎么用', '按键说明', '怎么返回', '怎么返回上一级', '怎么退出', '怎么翻页', '侧面键是干什么的', '正面键是干什么的', '侧面键干什么用', '正面键干什么用', '手表怎么用', '这个手表怎么用', '怎么用手表', 'how do the keys work', 'what do the keys do', 'what do the buttons do', 'how do i go back', 'how do i use the watch', 'what does the side key do', 'what does the front key do', 'explain the keys'],
  always_allow: ['以后别问我这个', '以后不用问我', '以后别问我了', '这个以后不用问', '这个以后别问了', '以后都允许', '总是允许', '一直允许', '别再问我了', 'always allow this', 'always allow it', 'always allow', "don't ask me again", 'do not ask me again', "don't ask me about this again", 'stop asking me', '自动接受修改', '以后别问我改文件', '信任这个项目', '允许所有', '全部允许', '允许一切', '都允许', 'auto accept edits', 'allow everything', 'allow all', 'trust this project', 'stop asking about edits'],
  good_night: ['晚安', '我要睡了', '我睡了', '我去睡了', '睡觉了', '我去睡觉了', '今天就到这', '今天就到这里', '收工', '收工了', '下班了', 'good night', 'goodnight', 'i am going to bed', "i'm going to bed", 'going to bed', "i'm off to bed", 'that is it for today', "that's it for today", 'calling it a day'],
  memo_answer: ['把这个回答记成笔记', '把刚才的回答记下来', '把这个回答记下来', '把这个方案记下来', '记下这个回答', '记下刚才的回答', '把这个记下来', '记下来', 'make a note of this answer', 'make a note of that', 'note that down', 'write that down', 'note this answer'],
  remote_news: ['远程有更新吗', '远程有没有更新', '远程有新提交吗', '远程有没有新的提交', '别人推了什么', '别人有没有推新的', '有没有要拉的', '要不要拉代码', '代码是最新的吗', 'is there anything new on the remote', 'any new commits on the remote', 'is my branch up to date', 'am i up to date', 'is there anything to pull', 'did anyone push', 'what did the others push'],
  connection: ['信号好不好', '信号怎么样', '手表信号怎么样', '手表怎么连的', '手表走的是什么', 'wifi 连上了吗', 'wifi 信号怎么样', '用的是 wifi 还是数据线', '连接怎么样', 'how is the signal', 'how is the connection', 'how is the wifi', 'is the wifi connected', 'how is the watch connected', 'is it on wifi', '连的什么 Wi-Fi', '连的哪个 Wi-Fi', 'which wifi are you on', 'which wifi is this', 'what wifi are you on', '手表连的哪个 Wi-Fi', '手表连着哪个 Wi-Fi', '手表的 Wi-Fi 是哪个', '手表 Wi-Fi 是哪个', 'what wifi is the watch on', 'which wifi is the watch on', '中继开了吗', '走的是中继吗', 'is the relay on', 'is it using the relay'],
  phone_page: ['手机怎么连', '连手机', '怎么连手机', '用手机打开 walkie', '给我手机的码', '手机上怎么看', '手机扫码', 'connect my phone', 'how do i connect my phone', 'open walkie on my phone', 'show the phone code', 'code for my phone', '手机连着吗', 'is my phone connected', 'pair my phone'],
  about_walkie: ['版本号', '固件版本', '手表固件是哪个版本', 'walkie 是哪个版本', 'walkie 运行多久了', 'walkie 开了多久了', '有没有新固件', '有没有新版本', '怎么更新 walkie', 'which version of walkie is this', 'walkie version', 'firmware version', 'is there new firmware', 'how long has walkie been running', 'is there a walkie update', 'how do i update walkie', 'walkie 版本', '更新 walkie', 'walkie 有更新吗', 'what version is this', 'update walkie', 'check for updates', 'is there an update', 'is there an update for walkie', '怎么更新', 'how do i update', 'walkie 有新版本吗', 'walkie 多少版本', 'walkie 是什么版本', 'walkie 是最新的吗', '固件是最新的吗', '手表固件多少', '手表是什么固件', '更新手表', 'is walkie up to date', 'which walkie version is this', 'is the firmware up to date', 'update the watch', '手表版本', '手表的版本', '更新固件', 'update the firmware'],
  said_last: ['我刚才说了什么', '我刚刚说了什么', '我刚才问了什么', '我刚刚问的什么', '我上一句说了什么', '你听到了什么', '你听到的是什么', '你听成什么了', '把我刚才说的念一遍', 'what did i say', 'what did i just say', 'what did i just ask', 'what did you hear', 'read back what i said', '我刚才让你做什么来着', '我让你做什么来着', '我说了什么', 'what did i ask you', 'what did i ask for'],
  why_stopped: ['为什么停了', '怎么停了', '为什么停下来了', '为什么不动了', '怎么不动了', '怎么没动静了', '出什么错了', '出错了吗', '刚才出什么问题了', '为什么没做完', 'why did it stop', 'why did you stop', 'why has it stopped', 'what went wrong', 'did something go wrong', 'did it crash', 'why is nothing happening', '出什么事了', '怎么了', '刚才怎么了', '发生什么了', '是不是停了', '是不是出错了', "what's wrong", 'what is wrong', 'what happened', 'did it stop', 'is something wrong'],
  context_left: ['上下文还剩多少', '上下文用了多少', '上下文满了吗', '上下文快满了吗', '上下文多大了', '对话太长了吗', '这个对话多长了', 'how full is the context', 'how much context is left', 'is the context full', 'is this conversation too long', 'how long is this conversation', '要不要压缩一下', '需要压缩吗', 'should i compact'],
  keep: ['收藏', '收藏这个回答', '收藏刚才的回答', '把这个回答收藏', '把这个回答收藏起来', '把刚才的回答收藏起来', '收藏起来', '收藏这个', 'keep this answer', 'keep that answer', 'star this answer', 'star that', 'star it', 'bookmark this answer', 'bookmark that'],
  thanks: ['谢谢', '谢谢你', '谢了', '多谢', '谢谢啦', '好的谢谢', '好谢谢', '辛苦了', '辛苦你了', '干得好', '做得好', '真棒', 'thanks', 'thank you', 'thanks a lot', 'thank you very much', 'great thanks', 'ok thanks', 'good job', 'well done', 'nice work', 'cheers', '棒', '太棒了', '真不错', '很好', '厉害', 'perfect', 'awesome', 'amazing', 'great job', '晚上好', 'good evening'],
  lock_pc: ['锁电脑', '锁一下电脑', '把电脑锁了', '把电脑锁上', '锁上电脑', '锁定电脑', 'lock the pc', 'lock my pc', 'lock the computer', 'lock my computer'],
  commits: ['最近提交了什么', '最近的提交', '提交记录', '看看提交记录', '上次提交了什么', '最后一次提交是什么', 'recent commits', 'the last commits', 'what was committed', 'what was the last commit', 'show me the commits', '最近有哪些提交', '看看提交', '上一次提交是什么时候', '最后提交了什么', 'last commit', 'what did we commit last', '有没有要推送的', '还有几个提交没推', '还有没推送的提交吗', '谁最近提交了', '刚才提交的是什么', '上一个提交是什么', 'unpushed commits', 'is there anything to push', 'who committed last', '最近一次提交是什么时候', '上一次提交改了什么', '上次提交改了什么', '我有没有没推的', '推送了吗', '都推了吗', '都推送了吗', 'when was the last commit', 'what did the last commit change', 'did i push', 'did i push everything', '最近改了什么', '最近有什么改动', 'what changed lately', 'what changed recently', '推上去了吗', '都推上去了吗', '推了没有', 'did you push', 'is it pushed', '上次提交是什么', '谁提交的', 'last commits'],
  loose_ends: ['哪些项目还没提交', '哪些项目没提交', '有什么没提交的', '还有什么没提交', '有没有没提交的', '有没有没推送的', '什么没推送', '哪些还没推送', 'what is not committed', "what isn't committed", 'which projects are not committed', 'what is not pushed', "what isn't pushed", 'loose ends', 'any loose ends', 'anything uncommitted', 'anything not committed', 'anything not pushed', '还有没提交的吗', '有没提交的东西吗', '哪里还没提交', 'is everything committed', 'is everything pushed', '哪些项目没推送', '哪些项目还没推送', 'which projects have uncommitted work', 'which projects have uncommitted changes', 'which projects are not pushed'],
  switch_back: ['上一个项目', '切回来', '换回来', '回刚才那个项目', 'switch back', 'back to the last project', '切回上一个项目', '回到上一个项目', '换回上一个项目', '切回刚才的项目', '回到刚才的项目', '换回刚才的项目', '切回去', '换回去', 'switch back', 'the previous project', 'previous project', 'back to the previous project', 'go back to the previous project', 'go back to the last project', 'back to the last project'],
  reminders: ['有哪些提醒', '有什么提醒', '我有哪些提醒', '我有什么提醒', '看看提醒', '提醒列表', '还有哪些提醒', '还有什么提醒', 'my reminders', 'what reminders do i have', 'show my reminders', 'list my reminders', 'which reminders are there', '下一个提醒', '下一个提醒是什么', '下一个提醒是什么时候', 'next reminder', 'when is the next reminder', 'what is the next reminder', '今天还有提醒吗', '提醒有哪些', 'do i have any reminders', 'any reminders', '有哪些闹钟', '看看闹钟', '闹钟有哪些', 'show my alarms', 'what alarms do i have', 'my alarms'],
  talk_back: ['上一段对话', '回到上一段对话', '接着上一段对话', '回到之前的对话', '回到刚才的对话', '接着刚才的对话', '回到原来的对话', 'previous conversation', 'the previous conversation', 'go back to the previous conversation', 'back to the previous conversation', 'the last conversation', 'go back to the last conversation'],
  branch_talk: ['分一段对话出来', '分出一段对话', '从这里分一段出来', '从这里分一段对话出来', '复制这段对话', '把这段对话复制一份', '开个分支对话', '分支对话', 'branch this conversation', 'fork this conversation', 'branch off here', 'branch the conversation', 'copy this conversation'],
  link_code: ['把链接给我', '链接给我', '给我链接', '链接给我扫一下', '把链接变成二维码', '二维码', '显示二维码', '链接的二维码', 'show me the link', 'show the link', 'give me the link', 'the link as a code', 'show the code for the link', 'qr code', 'show the qr code', '网址给我', '把网址变成二维码', 'the link please', 'show me a qr code'],
  to_phone: ['发到手机', '发到我手机', '发到我手机上', '把回答发到手机', '把这个回答发到手机', '把刚才的回答发到手机', '把回答发到我手机上', 'send it to my phone', 'send that to my phone', 'send the answer to my phone', '发我手机上', '推到手机', 'send this to my phone', 'push it to my phone'],
  to_file: ['存成文件', '把回答存成文件', '把这个回答存成文件', '把刚才的回答存成文件', '存成笔记', '把回答存成笔记', '把这个回答存成笔记', 'save it as a file', 'save that as a file', 'save the answer', 'save the answer as a file', 'save it as a note', 'save that as a note', '保存这个回答', 'save this answer'],
  read_on: ['继续读', '接着读', '往下读', '继续念', '接着念', '读下去', 'keep reading', 'read on', 'continue reading', 'go on reading'],
  read_skip: ['跳过这段', '跳过这一段', '下一段', '读下一段', 'skip this part', 'skip this', 'skip ahead', 'next part', '跳过', '往后一点', '往后跳', 'skip'],
  read_back: ['上一段', '退回一段', '往回一段', '再读一遍上一段', '读上一段', 'back one part', 'the part before', 'go back a bit', 'previous part'],
  issues: ['有哪些issue', '看看issue', '看一下issue', '有什么issue', '有没有issue', '有没有新的issue', '看看问题列表', 'show me the issues', 'show the issues', 'what issues are open', 'which issues are open', 'open issues', 'are there any issues', '有新的issue吗', '有issue吗', 'any new issues', 'any issues on github', '有哪些问题单', '打开的 issue', 'list the issues', 'github issues'],
  my_pull: ['pr怎么样了', '我的pr怎么样了', '这个pr怎么样了', '这个分支的pr', '有什么评审意见', '有评审意见吗', 'pr有什么意见', '看看评审意见', 'how is my pr', 'how is the pr', 'how is my pull request', 'how is the pull request', 'any review comments', 'show the review comments', 'what did the review say', 'my pull request', 'pr过了吗', '我的pr过了吗', 'did my pr pass', 'is my pr approved', 'pr合了吗', '我的pr合了吗', '谁给我提了意见', '有人评审了吗', 'review comments', 'did my pr get merged', 'is my pr merged', 'has anyone reviewed my pr', 'pr 合并了吗', '有人评论吗', '有人评论我的 pr 吗', 'pr 有新评论吗', 'any comments on my pr', 'any new comments on my pr', 'did anyone comment'],
  pulls: ['有哪些pr', '看看pr', '看一下pr', '有没有pr', '有没有新的pr', '有什么pr', '有哪些合并请求', '看看合并请求', 'show me the pull requests', 'show the pull requests', 'what pull requests are open', 'which prs are open', 'open pull requests', 'open prs', 'are there any pull requests', 'show me the prs', '有没有要合并的 PR', '打开的 PR', 'list the pull requests', 'any open prs'],
  to_pc: ['在电脑上接着聊', '在电脑上接着做', '转到电脑上', '去电脑上接着聊', '在电脑上打开', '在电脑上打开这段对话', '打开终端', '在终端里接着聊', 'continue on the pc', 'go on at the pc', 'open this on the pc', 'open a terminal', 'move to the pc', 'take this to the pc'],
  test_after: ['改完自动测试', '改完自动跑测试', '以后改完都跑测试', '每次改完跑测试', '每次改完都跑测试', 'test after every change', 'run the tests after every change', 'always run the tests'],
  no_test_after: ['不用自动测试', '不用自动跑测试', '别自动跑测试', '关掉自动测试', 'stop testing after every change', 'no automatic tests', 'do not run the tests automatically'],
  todos: ['有哪些 todo', '有哪些todo', '代码里有哪些 todo', '代码里有哪些todo', '还有哪些 todo', '还有多少 todo', '看看 todo', '留了哪些 todo', 'todo 列表', 'what todos are there', 'show the todos', 'list the todos', 'any todos', 'what todos are left', 'todos in the code', '代码里的 todo', '代码里的todo', 'todos', '代码里还有多少待办', '代码里的待办', 'list todos in the code', '代码里有几个 todo', '有几个 todo', 'how many todos', 'how many todos are there'],
  allowed: ['今天允许了什么', '我今天允许了什么', '今天批准了什么', '我都允许了什么', '我都批准了什么', '今天有哪些请求', '看看今天的请求', '刚才允许了什么', 'what did i allow', 'what did i allow today', 'what have i allowed', 'what did i approve', 'what did i approve today', 'show the requests of today', "today's requests", '批准了什么', '刚才批准了什么', '我批准了什么', '今天批准了哪些', '我批准过什么', '我刚才批准了什么', '今天批准了几次', '我拒绝了什么', '我刚才拒绝了什么', '最近的请求', '最近批准了什么', 'recent approvals', 'recent requests', 'what did i refuse', 'what did i deny', '拒绝了什么', '今天拒绝了什么', '刚才拒绝了什么', '刚才那个请求是什么', '上一个请求是什么', '刚才批准的是什么', 'what did you just ask', 'what was that request', 'what was the last request', 'what did i just approve', 'what did i refuse today'],
  written: ['今天写了多少代码', '今天写了多少行', '今天改了多少行', '今天改了多少代码', '写了多少行', 'how much did we write', 'how much code did we write today', 'how many lines today', 'how many lines did we write today', 'lines written today'],
  overview: ['项目概况', '这个项目有多大', '项目有多大', '这个项目有多少行', '有多少行代码', '代码有多少行', '看看项目概况', 'how big is this project', 'how big is the project', 'how many lines of code', 'how many lines does it have', 'project overview', 'show the project overview', 'how big it is', '这个项目多大了', '代码量多少', 'how many files are there', 'size of the project', '改得最多的文件', '最近改得最多的文件', '哪个文件改得最多', '项目什么时候开始的', '这个项目做了多久了', '一共有多少个提交', '有多少个提交', '一共提交了几次', 'which file changes the most', 'how many commits are there', 'when did this project start', 'how old is this project', '有多少人写过', '谁写的这个项目', '多少行代码', '一共多少行代码', '代码多少行'],
  ready: ['可以提交吗', '能提交吗', '可以提交了吗', '能提交了吗', '提交前看一下', '提交前检查一下', '检查一下要提交的东西', 'can i commit', 'can i commit this', 'is it ready to commit', 'ready to commit', 'check before i commit', 'look before i commit', 'anything i should commit'],
  standup: ['站会说什么', '站会', '早会说什么', '昨天提交了什么', '我昨天提交了什么', '昨天写了什么代码', 'standup', 'stand-up', 'what do i say at standup', 'what did i commit yesterday', 'my standup', 'standup notes', '昨天做了哪些提交', '准备一下站会', 'what should i say at standup', 'prepare my standup'],
  release: ['上次发布以后改了什么', '上次发布到现在改了什么', '上个版本以后改了什么', '离上次发布多久了', '该发布了吗', 'what changed since the last release', 'what is new since the last release', 'what changed since the last tag', 'commits since the last release', 'is it time for a release', '上次发布以后', 'since the release', '最新版本号是多少', '最新的标签', '上一个版本是哪个', 'latest tag', 'what is the latest release', 'what was the last release', '最新的发布', '最近的发布', '上次发布是什么时候', 'latest release', 'the latest release', 'when was the last release', '最新版是多少'],
  old_branches: ['哪些分支可以删', '哪些分支可以删了', '有没有可以删的分支', '收拾一下分支', '清理分支', 'which branches can go', 'which branches can i delete', 'old branches', 'tidy up the branches', 'clean up the branches', '可以删的分支'],
  env: ['环境变量齐了吗', '环境变量齐不齐', '环境变量缺什么', '还差哪些环境变量', '缺哪些环境变量', '检查一下环境变量', 'is my env complete', 'which env variables are missing', 'which environment variables are missing', 'check my env', 'check the environment variables', 'variables missing', '环境变量缺吗', '环境变量够吗', 'any env variables missing'],
  what_next: ['接下来做什么', '接下来干什么', '接下来干嘛', '接下来呢', '下一步做什么', '下一步干什么', '下一步该做什么', '下一步', '然后做什么', '现在该做什么', '还有什么没做完', '还有什么要做', 'what next', 'what is next', "what's next", 'what should i do next', 'what do i do next', 'what is left to do', "what's left to do", 'next step'],
  waiting: ['有什么在等我', '有什么等着我', '有什么事等我', '有什么在等我处理', '有什么找我', '有谁找我', '有没有人找我', '我错过了什么', '错过了什么', '有什么新消息', '有新消息吗', '有没有新消息', '我不在的时候发生了什么', '我不在的时候有什么事', 'what is waiting for me', "what's waiting for me", 'is anything waiting', 'is anything waiting for me', 'what did i miss', 'did i miss anything', 'anything new', 'any news', 'what happened while i was away', '有人等我吗', '有什么要我批准的', '有要我批准的吗', '有什么要批准的吗', 'anything waiting for me', 'does anything need me', '有什么新的吗', '有消息吗', '有没有等我批准的', '有什么要我批准', 'is anything waiting for my approval', '还有请求吗', '还有几个请求', '有没有请求在等', 'claude 在等我吗', '是在等我吗', '有没有没听的', '有没有没听过的回答', '没听过的回答', 'any requests waiting', 'is claude waiting for me', 'is it waiting for me', 'any answers i have not heard', '它在等什么', '你在等什么', '在等什么', '有没有要批准的', '有要批准的吗', '需要我做什么吗', '需要我批准什么吗', 'anything to approve', 'is there anything to approve', 'do you need me', 'do you need anything from me', 'what is it waiting for', 'what are you waiting for'],
  checkup: ['项目体检', '给项目做个体检', '体检一下', '看看项目有什么问题', '项目健康吗', 'check up on the project', 'project check-up', 'project checkup', 'give the project a check-up', 'how healthy is the project', 'check-up'],
  wrong_key: ['按错了', '我按错了', '刚才按错了', '刚才按错键了', '点错了', '不小心按错了', 'wrong key', 'i pressed the wrong key', 'i pressed the wrong button', 'wrong button', 'that was a slip', 'i did not mean to press that'],
  pc_battery: ['电脑还有多少电', '电脑电量', '电脑电量多少', '电脑没电了吗', '电脑插着电吗', 'how much battery does the pc have', 'pc battery', 'laptop battery', 'is the pc plugged in', 'is the laptop plugged in'],
  meeting_over: ['开完会了', '会开完了', '散会了', '我开完会了', '不用安静了', '可以说话了', 'the meeting is over', 'meeting is over', 'my meeting is over', 'im out of the meeting', 'end the quiet'],
  deps: ['依赖有没有更新', '依赖有更新吗', '有哪些依赖要更新', '有没有要更新的依赖', '哪些依赖过期了', '看看依赖', 'are my packages up to date', 'are the dependencies up to date', 'any package updates', 'which packages are outdated', 'outdated packages', 'check the dependencies', '依赖的更新', 'package updates', '有过期的依赖吗', '有要更新的依赖吗', 'any outdated packages', '依赖有没有过期', '依赖过期了吗', '依赖要更新吗', '要更新依赖吗', '依赖旧不旧', 'do the packages need updating'],
  against: ['这个分支改了什么', '这个分支做了什么', '和主分支比改了什么', '和主分支差多少', '合并会不会冲突', '合并会冲突吗', '会不会有冲突', 'what does this branch change', 'what is on this branch', 'whats on this branch', 'compare with main', 'compare this branch with main', 'will it conflict', 'would it conflict with main', 'any conflicts with main', '和主分支比', 'against main', 'against the main branch', '落后多少', '落后主分支多少', '和 main 差多少', '比 main 落后多少', 'am i behind main', 'how far behind am i', 'how far behind main am i', 'are we behind main'],
  stashes: ['有没有收起来的改动', '收起来的改动', '暂存的改动', '有没有 stash', '有stash吗', '看看 stash', 'any stashes', 'show the stashes', 'git stash list', 'what did i stash', 'any stashed changes', 'stashed changes', '有哪些暂存', '看看暂存', '暂存里有什么', 'list stashes', 'what is stashed', '暂存的有哪些', 'stash 里有什么', "what's in the stash", 'what is in the stash'],
  licences: ['依赖是什么许可证', '依赖的许可证', '许可证有没有问题', '查一下许可证', 'check the licenses', 'check the licences', 'what licenses do my packages have', 'what licences do my packages have', 'any license problems', 'any licence problems', 'package licences', 'package licenses'],
  midway: ['合并到一半了吗', '有没有做到一半的合并', '哪些文件冲突了', '哪些文件在冲突', '还有冲突吗', 'which files are in conflict', 'any conflicts left', 'am i in the middle of a merge', 'am i in the middle of a rebase', 'is a merge in progress', '有没有冲突', 'files in conflict', '有冲突吗', 'any conflicts'],
  versions: ['版本对不对', '版本对吗', 'node 版本对吗', 'node 版本对不对', 'python 版本对吗', '这个项目要什么版本', '项目要哪个 node 版本', 'is my node version right', 'is the node version right', 'is my python version right', 'which node version does it need', 'are the versions right', '需要的版本', 'versions needed', 'node 是什么版本', 'node 版本', 'node version', 'python 版本', 'python version'],
  branches: ['在哪个分支', '现在用的哪个分支', '用的是哪个分支', '现在用哪个分支', '现在在哪个分支', '哪个分支', '什么分支', '有哪些分支', '看看分支', '分支列表', 'which branch', 'which branch am i on', 'what branch is this', 'show the branches', 'list the branches', 'which branches are there', 'what branches are there', '当前分支', '现在是什么分支', '我在哪个分支', 'current branch', 'what branch am i on', 'what branch is it on', 'which branch is it on', '这个分支叫什么', '切换分支', '换个分支', '换分支', 'switch branch', 'switch branches', 'change the branch'],
  open_files: ['打开改过的文件', '打开刚才改的文件', '在电脑上打开改过的文件', '在电脑上打开刚才改的文件', '把改过的文件打开', 'open the changed files', 'open the files you changed', 'open what you changed', 'open changed files'],
  clock: ['几点了', '现在几点', '现在几点了', '今天几号', '今天星期几', '今天是几号', 'what time is it', 'what is the time', 'what day is it', 'what is the date', '现在时间', '今天是星期几', '今天几月几号', 'what is the date today', 'whats the time', '几号了', '现在是几点', '星期几了', '今天是什么日子', 'what day is it today', "what's the date today", 'what time it is', 'what the time is'],
  battery: ['还有多少电', '手表还有多少电', '电量', '电量多少', '还能用多久', '手表还能用多久', 'battery', 'battery level', 'how much battery is left', 'how is the battery', '手表电量', '手表电量多少', 'how much battery do i have', 'how much battery does the watch have', 'watch battery', '手表电池', '手表还剩多少电', '手表快没电了吗', 'how is the watch battery', 'battery status', '还剩多少电'],
  tests: ['测试过了吗', '测试通过了吗', '测试怎么样', '测试结果', '测试过了没有', '测试都过了吗', 'did the tests pass', 'are the tests passing', 'how did the tests go', 'test results', '上次测试', 'last tests', '测试结果怎么样', '测试挂了吗', '测试都通过了吗', '上次测试过了吗', 'did any tests fail', 'did the tests fail', '哪些测试没过', '哪个测试没过', '哪些测试失败了', '测试输出', '测试日志', '上次测试什么时候跑的', 'which tests failed', 'which test failed', 'show the test output', 'when did the tests last run', 'did it pass the tests', 'did it pass', '测试挂了几个', '有几个测试没过', '哪个测试挂了', '最近一次测试什么时候', '上次测试是什么时候', 'how many tests failed'],
  what_open: ['安全情况', '现在开着什么', '现在有什么是开着的', '哪些是开着的', '看看安全设置', 'what is open', 'security status', 'is everything locked down', 'show the security settings', '什么会自动允许', '有哪些允许规则', 'what is allowed without asking', 'show the rules', '有哪些规则', '看看规则', '有什么规则'],
  tighten: ['全部收紧', '都收紧', '全部锁紧', '把口子都关上', 'lock everything down', 'tighten everything', 'tighten security', 'close everything', '收紧权限'],
  older: ['上一个回答', '翻到上一个回答', '看上一个回答', '再上一个', '再上一个回答', '前一个回答', '再往前一个', '再前面一个', 'the previous answer', 'previous answer', 'the answer before that', 'the one before that', 'go back one', '上一条是什么', '再上一条', '上一条回答', '再往前一条', 'the one before'],
  newer: ['下一个回答', '翻到下一个回答', '看下一个回答', '再下一个', '往后一个', '后一个回答', 'the next answer', 'next answer', 'the one after that', 'next one'],
  spent: ['刚才为什么这么久', '为什么这么久', '怎么这么久', '怎么这么慢', '时间都花在哪了', '时间花在哪了', '刚才用了多久', '上一次用了多久', 'why did that take so long', 'what took so long', 'why is it taking so long', 'where did the time go', 'how long did that take', '为什么这么慢', 'why is it so slow', 'why did it take so long'],
  servers: ['开着哪些服务', '现在开着哪些服务', '哪些端口在用', '哪些服务在跑', '开发服务器开着吗', 'which servers are running', 'what servers are running', 'which ports are in use', 'what is running on my ports', 'is the dev server running', '开着的服务', 'servers running', '有哪些服务开着', '本地开了哪些端口', '开发服务器在跑吗', 'is my dev server up'],
  how_long: ['还要多久', '还要多长时间', '大概还要多久', '还得多久', '什么时候能好', '什么时候做完', '多久能好', 'how much longer', 'how long will it take', 'when will it be done', 'how long to go', '还有多久', '大概多久能好', '什么时候能做完', '快好了吗', 'how much time is left', 'are you almost done', 'almost done', 'how long will this take', '做了多久了', '已经做了多久', '跑了多久了', 'how long has it been', 'how long has it been running', 'how long have you been at it'],
  help: ['我能说什么', '能说什么', '可以说什么', '我可以说什么', '有哪些命令', '有什么命令', '你会什么', '你能做什么', 'what can i say', 'what can you do', 'what are the commands', 'help me with walkie', '帮助', 'help', 'walkie怎么用', 'how do i use walkie', '你都会什么', '你可以做什么', '都能说什么', 'what can i ask', 'what do you do'],
  ask_again: ['刚才那个再问一次', '再问我一次', '刚才的请求再问一次', '让它再问一次', 'ask me again', 'ask again'],
  faster: ['读快一点', '说快一点', '快点说', '快点读', '读快点', '说快点', '语速快一点', 'talk faster', 'speak faster', 'read faster', '讲快一点', 'speak a bit faster'],
  slower: ['读慢一点', '说慢一点', '慢点说', '慢点读', '读慢点', '说慢点', '语速慢一点', 'talk slower', 'speak slower', 'read slower', 'slow down', '讲慢一点', 'slow down a bit'],
  keep_phrase: ['存成短语', '把这句存成短语', '把刚才那句存成短语', '加到快捷短语', '保存成快捷短语', 'save that as a phrase', 'keep that as a phrase', 'make that a phrase'],
  copy: ['复制回答', '复制刚才的回答', '把回答复制到电脑', '复制到剪贴板', '复制到电脑上', 'copy that', 'copy the answer', 'copy it to the clipboard', '复制这个回答', 'copy this', 'copy the last answer', '复制一下', 'copy it'],
  ci: ['ci怎么样了', 'ci过了告诉我', 'ci跑完告诉我', 'ci跑完叫我', 'tell me when ci passes', 'tell me when ci is done', 'tell me when the checks are done', 'ci过了吗', 'ci跑完了吗', '看一下ci', 'ci状态', '检查过了吗', 'how is ci', 'did ci pass', 'is ci done', 'how are the checks', 'did the checks pass', 'github 的 ci', 'github的ci', 'checks on github', 'CI 过没过', 'CI 挂了吗', '流水线怎么样了', '检查跑完了吗', 'is ci green', 'did the build pass', 'is the build green', 'ci 为什么挂了', 'ci 为什么失败', 'ci 哪里挂了', '检查为什么没过', 'why did ci fail', 'why is ci red', 'what failed in ci', 'what failed on ci'],
  brief: ['今天有什么', '今天有什么安排', '早报', '早上好', '说一下今天的情况', 'good morning', 'what is on today', 'brief me', 'morning brief', "what's on today", '今天有什么事', '今天怎么样', '今天的安排', '今天要做什么', 'whats my day like', 'what do i have today', '今天有什么日程'],
  week: ['这周做了什么', '这周都做了什么', '最近一周做了什么', '总结一下这周', '这周干了什么', '周报', '说一下周报', 'what was done this week', 'what did i do this week', 'sum up the week', 'what did we do this week', '这周的报告', '本周总结', '这周的总结', 'weekly report', 'the weekly report'],
  recap: ['说到哪了', '说到哪里了', '刚才说到哪了', '刚才说到哪里了', '上次说到哪了', '上次说到哪里了', '上次做到哪了', '上次做到哪里了', '回顾一下', 'where were we', 'where did we leave off', 'catch me up', 'where we were', '我们说到哪了', '刚才在做什么', '之前在做什么', 'what were we doing', 'remind me what we were doing', '上次聊到哪', '上次聊到哪了', '聊到哪了'],
  everyone: ['大家都在做什么', '所有项目怎么样了', '所有项目的进度', '每个项目怎么样了', '都在忙什么', 'what is everyone doing', 'how are all the projects', 'status of all projects', '所有项目怎么样', '大家怎么样了', '大家怎么样', '每个项目怎么样', '各个项目怎么样了', 'how all the projects are doing', 'how are all the projects doing', 'how is everyone doing', '有几个项目', '有哪些项目', 'which projects are there', 'list the projects', '其他项目怎么样', '别的项目在干嘛', '所有项目的状态', 'how are the other projects', 'what are the others doing', 'list my projects', 'show my projects', 'what projects do i have'],
  stop: ['停', '取消刚才那句', '刚才那句不算', '刚才那句别做', '算了别做了', 'forget what i said', 'ignore that', '停止', '停下', '停下来', '停一下', '停住', '先停', '先停一下', '先停住', '等一下', '等一下先停住', '别弄了', '先别弄了', '别做了', '先别做了', '别说了', '暂停', 'stop', 'stop it', 'hold on', 'wait', 'pause', 'cancel that', '快停', '别继续了', '停手', 'stop right there', 'abort', '等等', '等会', '等一等', '先等等', '先别动', '别动', '别改了', '不要改了', '别写了', '别跑了', '打住', '取消', 'cancel', 'halt', 'wait a second', 'wait a minute', 'hang on', 'do not do that', 'stop that'],
  continue: ['继续', '继续做', '继续干', '继续执行', '接着来', '接着做', '接着干', '往下', 'continue', 'go on', 'carry on', 'keep going', '接着刚才的', '接着做刚才的', '往下做', 'keep working'],
  compact: ['压缩', '压缩一下', '压缩上下文', '压缩一下上下文', '压一压上下文', '把上下文压一压', '压缩会话', 'compact', 'compact the context', 'compress the context', '清理一下上下文', '上下文压缩一下', 'compact it', 'compress the conversation'],
  new_session: ['新会话', '新对话', '开个新会话', '开个新对话', '开新会话', '新开一个会话', '重新开个会话', '重新开一个会话', '换个新会话', '重新开始', 'new session', 'new conversation', 'start a new conversation', 'start over', '新开一个对话', '新开个对话', '开一个新对话', '开始新对话', '重新开个对话', '重新开一个对话', '从头来过', 'new chat', 'start a new chat', 'open a new session', 'start over with a new chat', '清空对话', 'clear the conversation', '开新对话', '开启新对话'],
  status: ['状态', '进度', '进展如何', '怎么样了', '现在什么情况', '你在干嘛', '现在在干嘛', '你在做什么', '你现在在做什么', '做到哪了', '做到哪里了', '做到哪一步了', '你现在做到哪一步了', 'status', 'what are you doing', 'how is it going', 'where are you', '现在怎么样', 'how it is going', '在忙吗', '忙不忙', '你在忙吗', 'claude在干嘛', 'claude在做什么', 'claude在忙什么', '现在在哪个项目', '我在哪个项目', '这是哪个项目', 'are you busy', 'is claude busy', 'what is claude doing', 'which project am i in', 'what project is this', 'which project is this', 'what project am i in', '到哪一步了', '做得怎么样了', 'what is the status', 'how far are you', 'where are we at', 'is it done', 'is it done yet', 'is it finished', 'is it still working', '做完了吗', '做好了吗', '完成了吗', '弄好了吗', '搞定了吗', 'are you done', 'are you finished', 'are you done yet', 'what\'s going on', 'what is going on', 'what is it doing now', 'what is it doing', '现在在做什么', '在做什么', 'are we done yet', '还剩几步', '做到第几步了', '卡住了吗', '是不是卡住了', '你卡住了吗', 'which step are you on', 'how many steps are left', 'how many steps left', 'are you stuck', 'is it stuck', '进行到哪一步了', '第几步了', '你在改哪个文件', '在改哪个文件', '你现在在干嘛', 'which step is it on', 'what step are you on', 'which file are you editing', 'which file is it on', '好了吗', '好了没有', 'done yet', 'done already'],
  pick_up: ['接上电脑', '接上电脑的对话', '接着电脑上的', '接着电脑上的对话', '接电脑上的对话', '接上电脑上的对话', 'pick up from the pc', 'pick up the pc', 'pick up my computer'],
  repeat: ['再说一遍', '重复一遍', '重复一下', '刚才说什么', '你刚才说什么', '没听清楚', '再读一遍', 'repeat', 'say that again', 'say it again', 'what did you say', 'come again', '没听清', '我没听清', '再说一次', '再念一遍', 'repeat that', 'i did not catch that', "i didn't catch that", 'what was that', '啥', '你说什么', '再来一遍', 'pardon', 'sorry what', '上次说了什么', '上次回答了什么', 'what did claude say', 'what did it say', '读一下刚才的回答', '读一下上一个回答', 'read me the answer', 'read the answer', 'read the last answer', 'read it to me', '你刚才说了什么', '你刚刚说什么', '刚才那条', '刚才那条再说一遍', '从头念', '从头读', '从头再念一遍', 'what did you just say', 'read it from the start', 'from the beginning'],
  read_full: ['全部读出来', '都读出来', '完整读一遍', '读全文', '念全文', '全部念出来', 'read it all', 'read all of it', 'read the whole thing', 'read everything', '读完整的', '念完整的', 'read the full answer', '全部读完'],
  louder: ['大声点', '大点声', '声音大一点', '声音大点', '大声一点', '调大音量', '听不见', 'louder', 'volume up', 'speak up', 'turn it up', 'a bit louder', '再大声一点', '音量大一点', '听不清楚太小声了', 'speak louder', 'make it louder', 'can\'t hear you', 'i can not hear you', 'i can\'t hear you'],
  quieter: ['小声点', '小点声', '声音小一点', '声音小点', '小声一点', '调小音量', '太吵了', 'quieter', 'volume down', 'softer', 'turn it down', 'a bit quieter', '音量小一点', '再小声一点', 'speak softer', 'make it quieter'],
  mute: ['静音', '别出声', '不要出声', '不要读出来', '安静', 'mute', 'be quiet', 'stay quiet', 'silence', '别说话了', '不用读出来', 'shut up', '闭嘴', '关掉声音', '把声音关了', 'turn off the voice', 'sound off', '勿扰', '勿扰模式', '打开勿扰', '开启勿扰', '别吵我', '关闭语音', '关掉语音', 'do not disturb', 'turn off voice', 'quiet mode'],
  digest: ['今天做了什么', '日报', '今天忙了多久', '今天 Claude 忙了多久', '今天工作了几个小时', 'how long did claude work today', 'daily report', '今天都做了什么', '总结一下今天', '今天干了什么', 'what did i do today', 'what was done today', 'sum up today', '今天做了多少', '今天完成了什么', '今天都干了些什么', 'what did we get done today', 'what did we do today', 'summarize today', '总结今天', '今天的总结', '今天的报告', "today's report"],
  checkpoint: ['存个档', '存一个档', '存档', '记住现在的样子', '做个存档', 'make a checkpoint', 'save a checkpoint', 'checkpoint', '存一下现在的状态', '保存一下现在的样子', 'save the current state'],
  back_to_checkpoint: ['回到存档', '回到上个存档', '回到刚才的存档', '退回存档', '看看存档', 'go back to the checkpoint', 'back to the checkpoint', 'restore the checkpoint', 'show the checkpoints'],
  undo: ['撤销刚才的改动', '撤掉刚才的改动', '把刚才的改动撤了', '撤销改动', 'undo that', 'undo the changes', 'undo the last changes', 'take that back', '撤销', 'undo', '把改动撤回', '撤回刚才的改动', 'revert that', 'revert the last change'],
  changes: ['改了什么', '你改了什么', '改了哪些文件', '你改了哪些文件', '看看改动', '有什么改动', 'what changed', 'what did you change', 'show me the changes', 'which files changed', '刚才改了什么', '刚才改了哪些文件', '改了几个文件', 'which files did you change', 'what did you just change', '改动有哪些', '刚刚改了什么', '看一下改了什么', 'show the diff', 'what has changed', 'show me what changed', 'what did it change', 'what did claude change', 'show me the diff', 'what files changed', '改了几个文件了', 'how many files did you change', '有没提交的吗', '有没有没提交的改动', 'any uncommitted changes'],
  usage: ['额度', '还剩多少额度', '额度还剩多少', '用了多少额度', '今天用了多少', 'usage', 'how much have i used', 'how much is left', '额度还有多少', '额度什么时候重置', '额度什么时候恢复', 'how much quota is left', 'when does my limit reset', 'when does the limit reset', 'usage limits', '额度用了多少', '还有额度吗', '快到限额了吗', 'am i near the limit', 'how much of my limit is left', 'how much did it cost', 'how much did we spend', '花了多少钱', '花了多少', '一共花了多少钱', 'what time does it reset', 'when does it reset', '还能用多久额度', '额度快用完了吗', '额度还够吗', 'am i close to the limit', 'how close am i to the limit', 'how much is left of my limit'],
  plan_first: ['先出计划', '先做计划', '先给计划', '先给我看计划', '计划模式', '打开计划模式', '先计划再动手', 'plan first', 'plan mode', 'make a plan first', 'show me a plan first', '以后先出计划', '以后都先出计划', '每次都先出计划', 'from now on plan first', 'always plan first', 'turn on plan mode', '开计划模式', '进入计划模式', 'use plan mode'],
  no_plan: ['不用计划', '不用先出计划', '关掉计划模式', '退出计划模式', 'no plan', 'plan mode off', 'leave plan mode', '不用计划了', '不用先计划', '直接做就行', 'no need for a plan', '不用先出计划了', '以后不用先出计划', '以后直接动手', 'no plan from now on', 'turn off plan mode'],
  unmute: ['取消静音', '可以出声了', '读出来', '开始朗读', '恢复声音', 'unmute', 'read out loud', 'speak again', '说话吧', '可以说了', 'you can talk again', '打开声音', '把声音打开', 'turn on the voice', 'sound on', '取消安静', '别安静了', '结束安静', 'stop being quiet', 'you can make noise again', '关掉勿扰', '关闭勿扰', '取消勿扰', '开启语音', '打开语音', 'turn off do not disturb', 'turn on voice'],
};

const TABLE = new Map();
// Written as it is said, and as it is left of what is said: "what's next" comes here as "whatsnext".
for (const [intent, list] of Object.entries(PHRASES)) for (const phrase of list) for (const key of [normalizeName(phrase), canonical(phrase)]) if (key && !TABLE.has(key)) TABLE.set(key, intent);

const SWITCH = /^(?:切换到|切换成|切到|切成|切回|换到|换成|换回|回到|去到?|进入|打开|switchto|goto|open)(.+)$/;

// Case, spaces and punctuation do not count, and a polite particle at the end does not either.
function canonical(transcript) {
  return String(transcript ?? '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .replace(/(?:吧|啊|呀|哦|啦|呢)+$/u, '');
}

// What people put around a request without changing it: "那麻烦你帮我…", "can you … please". Taken away a piece at a time, and only a sentence
// that is then one of the list counts, so "请停止使用这个库" stays a task for Claude.
const BEFORE = /^(?:告诉我|你能告诉我|我想知道|我想问问?|帮我看看|帮我看一下|帮我查一下|tellme|canyoutellme|iwanttoknow|doyouknow|letmeknow|嗯+|呃+|那么|那|好的|好|然后|现在|麻烦你?|请你?|劳驾|帮我|给我|替我|你能不能|能不能|可不可以|我想|我要|walkie|heywalkie|hey|okay|ok|please|canyou|couldyou|wouldyou|iwantto|idliketo|now|just)/u;
const AFTER = /(?:一下|好吗|好不好|可以吗|行吗|谢谢你?|辛苦了|please|thanks|thankyou|forme|rightnow|now)$/u;

function listed(said) {
  const seen = new Set();
  const left = [said];
  while (left.length) {
    const s = left.shift();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    if (TABLE.has(s)) return TABLE.get(s);
    left.push(s.replace(BEFORE, ''), s.replace(AFTER, ''), /^(.+?)\1+$/u.exec(s)?.[1]); // and "停停停"
  }
  return null;
}

// What comes out of a mouth before the sentence does: "嗯，", "Claude，", "um, ". Without a break after it, only what is no word of its own.
const LEAD = /^(?:(?:嗯+|呃+|额+|唔+|啊+|诶+|哎+)[\s,，、。.…]*|(?:那个|这个|就是|嘿|喂|好|好的|对了|哦对了?|话说|嘿\s*(?:claude|walkie)|claude|walkie|(?:hey|hi|ok|okay|yo)[\s,]+(?:claude|walkie)|by the way|oh|okay|ok|alright|right|well|so|hey|u+m+|u+h+|e+r+m*|h+m+)\s*[,，、。.…!！]+\s*|(?:u+m+|u+h+|e+r+m*|h+m+|so|and|well|oh|claude|walkie|(?:hey|hi|ok|okay)[\s,]+(?:claude|walkie))\s+)+/iu;
// "你能告诉我几点了吗", "can you tell me …": what is asked stands behind it.
const TELL = /^(?:(?:你)?(?:能不能|能|可以)?告诉我|我想知道|我想问一?下?|帮我(?:看看|看一下|查一下|查查)|(?:(?:can|could) you (?:please )?)?tell me|i(?:'d like| want) to know|do you know)[\s,，:：]*/iu;

export const withoutLead = (text) => simplified(text).trim().replace(LEAD, '');

export function fixedPhrase(spoken, projects) {
  const transcript = simplified(spoken);
  const found = phraseIn(transcript, projects);
  if (found) return found;
  const said = String(transcript ?? '').trim();
  const bare = said.replace(LEAD, '');
  const asked = bare.replace(TELL, '');
  for (const rest of [bare, asked === bare ? '' : asked.replace(/吗?[。.？?！!]*$/u, '')]) {
    const it = rest && rest !== said ? phraseIn(rest, projects) : null;
    if (it) return it;
  }
  return null;
}

function phraseIn(transcript, projects) {
  const said = canonical(transcript);
  if (!said) return null;
  const intent = TABLE.get(said);
  if (intent) return { intent, project: null, text: MAY_PASS.has(intent) ? String(transcript).trim() : '' };
  if (readLearnWord(transcript)) return { intent: 'learn_word', project: null, text: String(transcript).trim() };
  if (readSaying(transcript)) return { intent: 'saying', project: null, text: String(transcript).trim() };
  const polite = listed(said);
  if (polite) return { intent: polite, project: null, text: '' };
  if (readChoice(transcript) && !findProject(projects, readChoice(transcript).model)) return { intent: 'choose', project: null, text: String(transcript).trim() };
  if (readStopThere(transcript, projects)) return { intent: 'stop_there', project: null, text: String(transcript).trim() };
  if (readForAll(transcript)) return { intent: 'for_all', project: null, text: String(transcript).trim() };
  if (readNewcomer(transcript)) return { intent: 'newcomer', project: null, text: String(transcript).trim() };
  if (readDaily(transcript)) return { intent: 'daily', project: null, text: String(transcript).trim() };
  if (readHush(transcript)) return { intent: 'hush', project: null, text: String(transcript).trim() };
  if (readSecond(transcript)) return { intent: 'second', project: null, text: String(transcript).trim() };
  if (readAlsoFor(transcript, projects)) return { intent: 'also_for', project: null, text: String(transcript).trim() };
  if (readAfter(transcript, projects)) return { intent: 'after', project: null, text: String(transcript).trim() };
  if (readOpenWeb(transcript)) return { intent: 'open_web', project: null, text: String(transcript).trim() };
  if (readPortWatch(transcript)) return { intent: 'port_watch', project: null, text: String(transcript).trim() };
  if (readCallMe(transcript, projects)) return { intent: 'call_me', project: null, text: String(transcript).trim() };
  if (parseStopwatch(transcript) !== null) return { intent: 'stopwatch', project: null, text: String(transcript).trim() };
  if (asksTimer(transcript) || addsTime(transcript) !== null || parseTimer(transcript) !== null || wrongTimer(transcript)) return { intent: 'timer', project: null, text: String(transcript).trim() };
  if (readPoints(transcript)) return { intent: 'read_point', project: null, text: String(transcript).trim() };
  if (readMove(transcript)) return { intent: 'move_reminder', project: null, text: String(transcript).trim() };
  if (readDayOf(transcript) || readWhenOf(transcript)) return { intent: 'reminders', project: null, text: String(transcript).trim() };
  if (readUnremind(transcript) !== null) return { intent: 'unremind', project: null, text: String(transcript).trim() };
  if (readList(transcript)) return { intent: 'open_list', project: null, text: String(transcript).trim() };
  if (readWatchSetting(transcript)) return { intent: 'watch_setting', project: null, text: String(transcript).trim() };
  if ((ASKS_REMINDER.test(transcript) && parseReminder(transcript)) || noSuchDay(transcript)) return { intent: 'remind', project: null, text: String(transcript).trim() };
  const other = claudeFor(transcript, projects);
  if (other && ASKS_REMINDER.test(other.text) && forClaude(parseReminder(other.text)?.about)) return { intent: 'remind', project: other.project, text: other.text };
  if (readDictation(transcript) !== null) return { intent: 'dictate', project: null, text: String(transcript).trim() };
  if (readShow(transcript)) return { intent: 'show_pc', project: null, text: String(transcript).trim() };
  if (readTryCopy(transcript)) return { intent: 'try_copy', project: null, text: String(transcript).trim() };
  if (readDocName(transcript)) return { intent: 'read_doc', project: null, text: String(transcript).trim() };
  if (readTalkName(transcript)) return { intent: 'name_talk', project: null, text: String(transcript).trim() };
  if (readThatDay(transcript) || readSpan(transcript) || readCost(transcript)) return { intent: 'that_day', project: null, text: String(transcript).trim() };
  if (readFigure(transcript)) return { intent: 'figure', project: null, text: String(transcript).trim() };
  if (readPhonePort(transcript)) return { intent: 'phone_port', project: null, text: String(transcript).trim() };
  if (readPort(transcript)) return { intent: 'port', project: null, text: String(transcript).trim() };
  if (readAlsoCalled(transcript, projects)) return { intent: 'also_called', project: null, text: String(transcript).trim() };
  if (readFileLog(transcript) || readFileChange(transcript) || readFileLine(transcript) || (readFileShow(transcript) && !readDocName(transcript))) return { intent: 'file_log', project: null, text: String(transcript).trim() };
  if (readFindCode(transcript)) return { intent: 'find_code', project: null, text: String(transcript).trim() };
  if (readLookUp(transcript)) return { intent: 'look_up', project: null, text: String(transcript).trim() };
  if (readLater(transcript)) return { intent: 'queue', project: null, text: String(transcript).trim() };
  if (readHelpAbout(transcript)) return { intent: 'help', project: null, text: String(transcript).trim() };
  if (readSnooze(transcript)) return { intent: 'snooze', project: null, text: String(transcript).trim() };
  if (readWish(transcript)) return { intent: 'thanks', project: null, text: String(transcript).trim() };
  if (readRulesAsked(transcript)) return { intent: 'my_rules', project: null, text: String(transcript).trim() };
  if (readAwake(transcript)) return { intent: 'pc_awake', project: null, text: String(transcript).trim() };
  if (readCodeBlock(transcript)) return { intent: 'code_block', project: null, text: String(transcript).trim() };
  if (readRunHow(transcript)) return { intent: 'run_how', project: null, text: String(transcript).trim() };
  if (readDid(transcript)) return { intent: 'did', project: null, text: String(transcript).trim() };
  if (readCommitSpan(transcript)) return { intent: 'commits', project: null, text: String(transcript).trim() };
  if (readNumbered(transcript)) return { intent: 'numbered', project: null, text: String(transcript).trim() };
  if (readUnqueue(transcript)) return { intent: 'unqueue', project: null, text: String(transcript).trim() };
  if (readMemoDrop(transcript) !== null) return { intent: 'memo_drop', project: null, text: String(transcript).trim() };
  if (ASKS_MEMO.test(String(transcript ?? '').trim())) return { intent: 'memo', project: null, text: String(transcript).trim() };
  if (readMemo(transcript)) return { intent: 'memo', project: null, text: String(transcript).trim() };
  const m = SWITCH.exec(said);
  if (!m) return null;
  const target = m[1];
  const project = findProject(projects, target) ?? findProject(projects, target.replace(/(?:那个|这个)?(?:项目|工程)?$/u, '')) ?? findProject(projects, target.replace(/^(?:the|my)|project$/g, ''));
  return project ? { intent: 'switch_project', project: project.name, text: '' } : null;
}

// A sound that is not a request: 「嗯。」, 「呃…」, "um". Breathing and a cough come back from the transcriber like this,
// and sending one to Claude would start a turn about nothing.
const FILLER = /^(?:[嗯呃额啊哦噢唔哼哈呀欸诶]+|u+m+|u+h+|h+m+|e+r+m*|a+h+|o+h+)$/u;

export function isFiller(transcript) {
  return FILLER.test(String(transcript ?? '').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, ''));
}

// True when there is anything to say: at least one letter or digit. 「。」 or "..." is a breath the transcriber wrote
// down as punctuation, and it is no more a request than 「嗯」 is.
export function hasWords(text) {
  return /[\p{L}\p{N}]/u.test(String(text ?? ''));
}

// The text with its filler sounds taken out, which is all a cleaned-up request may differ from the transcript by.
const SOUND = /[嗯呃额啊哦噢唔哼哈呀欸诶]|\b(?:u+m+|u+h+|h+m+|e+r+m*|a+h+|o+h+)\b/giu;

export function withoutSounds(text) {
  return String(text ?? '').replace(SOUND, ' ');
}
