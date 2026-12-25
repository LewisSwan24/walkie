// What can be said to walkie, for the list on the S3 ("我能说什么") and on the page. Anything else goes to Claude. An example with `go` can be
// tried from the list as it stands. One key goes through a group on the wrist, so none is longer than eleven.
import { pick } from '../i18n.js';

const go = true;
const ALL = [
  ['work', ['交给 Claude', 'Work for Claude'], [
    [['停', 'stop'], ['停下手上的事', 'ends what it is doing'], go],
    [['所有项目都停下', 'stop everything'], ['也能只停一个：“让 blog 停下来”', 'or only one of them: “stop blog”'], go],
    [['为什么停了', 'why did it stop'], ['出错了、被停下了，还是有个请求没人回应', 'an error, a stop, or a request that nobody answered'], go],
    [['算了', 'never mind'], ['什么都不交给 Claude；它在做事就问要不要停', 'nothing goes to Claude; when it is at work, asks whether to stop it'], go],
    [['继续', 'continue'], ['停下以后，让 Claude 接着做', 'has Claude go on after a stop'], go],
    [['停，先做登录页', 'stop, do the login page first'], ['停下来，马上换成后面这件', 'ends it and starts on the rest of the sentence']],
    [['等做完再跑测试', "when it's done, run the tests"], ['排在现在这件后面', 'lines it up after this one']],
    [['有什么在排队', 'what is lined up'], ['交给 Claude 的事：排着的和定了时间的，可以提前或不做', 'what is there for Claude: the work that waits and the work with a time; do one first, or drop it'], go],
    [['先给计划', 'plan first'], ['Claude 先列计划，你同意了才动手', 'Claude shows a plan and waits for your yes'], go],
    [['开个副本试一下：换个配色', 'try this in a copy: new colours'], ['在副本里做，原来的文件夹不动', 'works in a copy; the project stays as it is']],
    [['所有项目都跑一下测试', 'all projects: run the tests'], ['列出来让你确认，再交给每个项目', 'shows the list, then gives it to every project']],
    [['blog 也做一遍', 'send that to blog too'], ['刚才那句话，另一个项目也照着做', 'the last thing you asked, in another project as well']],
    [['以后改完都跑测试', 'test after every change'], ['Claude 改了文件就接着跑测试，照样会先问你', 'the tests follow every change, and still ask first'], go],
    [['换个模型再答一遍', 'ask another model the same'], ['让别的模型重新想一遍，说哪里不同意，答完换回来', 'another model thinks it through and says where it disagrees; then yours is back'], go],
  ]],
  ['waiting', ['等着和请求', 'Waiting and requests'], [
    [['有什么在等我', 'what did I miss'], ['错过的请求、没听的回答、没发出去的留言和别处来的消息，一次列出来', 'requests you missed, answers you have not heard, unsent notes and messages from outside, in one list'], go],
    [['怎么样了', 'how is it going'], ['Claude 在做什么、做了多久；说项目名就问那个项目', 'what Claude is doing and for how long; name a project to ask about that one'], go],
    [['做完了叫我', "call me when it's done"], ['做完会响铃并读出来，安静时段也一样', 'rings and says so when it is done, in quiet hours too'], go],
    [['还要多久', 'how much longer'], ['做了多久，照这个速度还要多久', 'how long it has been, and a guess from its pace'], go],
    [['刚才为什么这么久', 'why did that take so long'], ['上一次回答的时间花在哪了：等你、跑工具、想和写', 'where the time of the last answer went: waiting for you, tools, thinking and writing'], go],
    [['你刚才跑了什么命令', 'what commands did you run'], ['还可以问“你删了什么吗”“你读了哪些文件”', 'also “did you delete anything”, “which files did you read”'], go],
    [['看看计划', "what's the plan"], ['Claude 列的步骤，做到了哪一步', "the steps on Claude's list, and where it is"], go],
    [['我要出门了', 'I am going out'], ['手表的电量，在外面连不连得上，电脑会不会睡', 'the watch\'s charge, whether it can be reached out there, whether the PC may sleep'], go],
    [['我回来了', 'I am back'], ['没来得及回答的请求再问一次；没有的话，说有什么在等你', 'asks a missed request again; without any, says what waits for you'], go],
    [['按错了', 'I pressed the wrong key'], ['刚拒绝的，让 Claude 再问一次；刚允许的，让它马上停下', 'after a no, Claude asks again; after a yes, it is stopped at once']],
    [['今天允许了什么', 'what did I allow today'], ['今天的每个请求和结果', "today's requests and what became of each"], go],
    [['安全情况', 'what is open'], ['手机、自动规则、中继各是什么状态。“全部收紧”一次关掉', 'phones, rules and the relay. “lock everything down” closes them'], go],
    [['哪些会自动允许', 'what is allowed automatically'], ['念出在用的允许规则；说「暂停规则」就全部问你', 'names the allow rules in use; “pause the rules” has every step ask you'], go],
  ]],
  ['hear', ['听回答和往回找', 'Answers, now and before'], [
    [['再说一遍', 'say that again'], ['重复上一个回答', 'the last answer once more'], go],
    [['全部读出来', 'read it all'], ['完整地读一遍', 'reads the whole of it out'], go],
    [['继续读', 'keep reading'], ['接着刚才停下的地方。“跳过这段”“上一段”可以前后移', 'from where it stopped; “skip this part” and “back one part” move'], go],
    [['读第二条', 'read the second point'], ['回答分了几条的时候；“有哪几条”列出来，可以挑一条让 Claude 做', 'when the answer has points; “list the points” shows them, and you can have Claude do one'], go],
    [['给 shop 加个叫法叫小店', 'also call shop the store'], ['名字老是听错的时候，多一个叫法', 'another name, for one that is hard to hear']],
    [['收藏这个回答', 'keep this answer'], ['以后说“看看收藏”找回来', 'say “my starred answers” to find it again'], go],
    [['上一个回答', 'the previous answer'], ['一个一个往前听，“下一个回答”往后', 'goes back one at a time; "the next answer" goes forward'], go],
    [['刚才说到哪了', 'where were we'], ['上一句话和它的回答', 'the last thing you said and its answer'], go],
    [['昨天做了什么', 'what did we do yesterday'], ['也可以说“上周三”“12 月 20 号”', 'or “on Tuesday”, “on 20 December”'], go],
    [['上周做了什么', 'what did we do last week'], ['也可以说“上个月”“过去三天”；一天一行，按进去看', 'or “last month”, “in the last three days”; a row for each day, which opens it'], go],
    [['上周花了多少钱', 'how much did last week cost'], ['Claude Code 报的费用，也可以问今天或某一天', 'the cost Claude Code reports, for today or any day too'], go],
    [['找一下之前说的登录', 'find what we said about login'], ['在历史记录里找', 'looks in the history']],
  ]],
  ['along', ['把回答放到别处', 'Taking the answer along'], [
    [['复制那条命令', 'copy the command'], ['回答里的命令或代码单独放进剪贴板；说「刚才的代码」就在手表上看', 'only the command or the code of the answer; “the code in the answer” shows it on the watch'], go],
    [['复制回答', 'copy the answer'], ['放进电脑的剪贴板', "puts it on the PC's clipboard"], go],
    [['发到我手机上', 'send that to my phone'], ['把刚才的回答发到你设好的地址', 'sends the last answer to the address you set'], go],
    [['把链接给我', 'show me the link'], ['回答里的链接变成二维码，用手机扫', 'the link of the last answer as a QR code for your phone'], go],
    [['存成笔记', 'save that as a note'], ['放进日记的文件夹，一个回答一个文件', 'a file for the answer, in the folder of the diary'], go],
    [['在电脑上接着聊', 'continue on the PC'], ['在电脑上打开终端，接着现在的对话', 'opens a terminal there that goes on from here'], go],
  ]],
  ['projects', ['项目和对话', 'Projects and conversations'], [
    [['切到 网站', 'switch to site'], ['换项目，原来的继续做', 'another project; the one you leave works on']],
    [['切回上一个项目', 'switch back'], ['回到刚才的项目', 'back to the project you came from'], go],
    [['大家都在做什么', 'what is everyone doing'], ['每个项目一行', 'every project in a line'], go],
    [['shop 做完了让 blog 更新依赖', 'when shop is done, ask blog to update the package'], ['两个项目接力，前一个的回答会带过去', 'one project after another; the answer of the first goes along']],
    [['从这里分一段对话出来', 'branch this conversation'], ['试别的做法，原来那段不变', 'to try something else; the first one stays as it is'], go],
    [['回到上一段对话', 'previous conversation'], ['不小心开了新对话也能回去', 'also after a new one begun by mistake'], go],
    [['开个新对话', 'new conversation'], ['从头开始聊，原来那段还在', 'starts afresh; the one before is kept']],
    [['压缩上下文', 'compact the context'], ['对话太长时用，Claude 只留下要点', 'for a long conversation: Claude keeps the gist'], go],
    [['把这个对话叫做登录页', 'call this conversation the login page'], ['在列表里好认', 'so that it is easy to find in the lists']],
    [['接上电脑', 'pick up from the PC'], ['接着 Claude 桌面应用里最新的那段对话', "goes on with the newest conversation of the Claude desktop app"]],
  ]],
  ['changes', ['改动和提交', 'Changes and commits'], [
    [['接下来做什么', 'what next'], ['没测、没提交、没推送的，还有你记的事，先做的排在最上面', 'what is left to test, commit or push, and your notes, the first step on top'], go],
    [['改了什么', 'what changed'], ['上次提交以后改过的文件', 'the files changed since the last commit'], go],
    [['看看 login.js 第 2 行', 'line 2 of login.js'], ['报错里提到的那一行，连同前后几行；也能在电脑上打开到那里', 'the line an error names, with those around it; the PC can open it there, too']],
    [['怎么跑测试', 'how do I run the tests'], ['说出用哪条命令，也可以让 Claude 去跑', 'names the command, and Claude can run it'], go],
    [['login.js 改了什么', 'what changed in login.js'], ['一个文件里还没提交的改动', 'what is not committed in one file']],
    [['项目体检', 'project check-up'], ['密钥、测试、分支、环境变量、没收尾的事，一次看完', 'keys, tests, branches, variables and loose ends, all at once'], go],
    [['有没有把密钥提交进去', 'did I commit any secrets'], ['看没提交的改动和没推送的提交', 'looks at what is not committed and at the commits that are not pushed'], go],
    [['可以提交吗', 'can I commit'], ['看看改动里有没有密钥、冲突和忘了删的断点', 'looks for keys, conflicts and breakpoints in what changed'], go],
    [['测试过了吗', 'did the tests pass'], ['直接看测试程序打印的结果，不问 Claude', 'read from what the test program printed, without asking Claude'], go],
    [['最近提交了什么', 'recent commits'], ['提交记录，箭头表示还没推送', 'the last commits; an arrow marks one that is not pushed'], go],
    [['有什么没提交的', 'what is not committed'], ['看所有项目，没提交和没推送的都算', 'over all projects, commits that are not pushed too'], go],
    [['撤销刚才的改动', 'undo that'], ['先问你，再把上一个回答的改动撤掉', 'asks, then takes back what the last answer changed'], go],
    [['把改动放回去', 'put the changes back'], ['撤掉以后又想要', 'when you want them after all'], go],
    [['存个档', 'make a checkpoint'], ['记住所有文件现在的样子，改坏了可以整个回来', 'keeps how every file is now, to come back to when things go wrong'], go],
    [['回到存档', 'go back to the checkpoint'], ['先告诉你会变几个文件，再问你', 'says how many files would change, and asks'], go],
    [['站会说什么', 'what do I say at standup'], ['上个工作日到现在提交了什么，还有什么没收尾', 'what you committed since the last working day, and what is still open'], go],
  ]],
  ['branches', ['分支和 GitHub', 'Branches and GitHub'], [
    [['在哪个分支', 'which branch'], ['分支、没推送和没提交的；列表里选一个，让 Claude 切过去', 'the branch and what is not pushed; pick one and Claude changes to it'], go],
    [['这个分支改了什么', 'what does this branch change'], ['和主分支比，还能知道合并会不会冲突', 'against the main one, and whether merging would conflict'], go],
    [['远程有更新吗', 'is there anything new on the remote'], ['别人推了、这边还没有的提交', 'commits others pushed that are not here yet'], go],
    [['哪些文件冲突了', 'which files are in conflict'], ['合并或变基做到一半时，可以让 Claude 解决、做完或者放弃', 'when a merge or rebase is half done, Claude can solve, finish or give it up'], go],
    [['有没有收起来的改动', 'any stashes'], ['用 git stash 收起来以后忘了的，可以让 Claude 看看还有没有用', 'what was put away with git stash and forgotten; Claude can say whether it is still of use'], go],
    [['哪些分支可以删', 'which branches can go'], ['已经合并的本地分支，可以让 Claude 删掉', 'local branches that are merged; Claude can delete them'], go],
    [['上次发布以后改了什么', 'what changed since the last release'], ['上一个标签以后的提交，还能让 Claude 写发布说明', 'the commits since the last tag; Claude can write the notes'], go],
    [['CI 过了吗', 'did CI pass'], ['GitHub 上最近一次的检查', 'the GitHub checks of the last push'], go],
    [['PR 怎么样了', 'how is my PR'], ['这个分支的 PR：检查、批准和收到的意见；可以让 Claude 逐条处理', 'the PR of this branch: its checks, whether it is approved, and the comments, which Claude can go through'], go],
    [['有哪些 issue', 'what issues are open'], ['选一个，看全文，或者让 Claude 修。“看看 PR”也一样', 'pick one to read, or have Claude fix it. “show me the PRs” too'], go],
    [['看看 issue 12', 'show me issue 12'], ['说标题，可以看全文，也可以让 Claude 修；PR 也一样', 'says its title; read it, or have Claude fix it. PRs, too']],
    [['有哪些 PR 等我审', 'which PRs need my review'], ['还可以说“分配给我的 issue”', 'also “issues assigned to me”'], go],
    [['打开 GitHub', 'open GitHub'], ['在电脑的浏览器里打开；也能说“打开 PR”“打开 3000 端口”“打开对话页面”', 'in the browser of the PC; also “open the PR”, “open port 3000”, “open the walkie page”']],
  ]],
  ['code', ['代码和依赖', 'Code and packages'], [
    [['在代码里找 login', 'find login in the code'], ['不经过 Claude，列出有这个词的行，选一行看前后', 'lists the lines with the word, without Claude; pick one to see around it'], go],
    [['谁改过 login.js', 'who changed login.js'], ['说出最后是谁、什么时候改的，再列出这个文件的提交', 'who and when last, then the commits of that file'], go],
    [['代码里有哪些 TODO', 'any todos'], ['留在代码里的 TODO 和 FIXME，选一条让 Claude 做', 'the TODO and FIXME notes in the code; pick one and Claude does it'], go],
    [['这个项目有多大', 'how big is this project'], ['文件、行数、语言和提交次数', 'files, lines, languages and commits'], go],
    [['这个项目是做什么的', 'what is this project'], ['README 开头的介绍', 'the opening of its README'], go],
    [['现在什么版本', 'what version is it'], ['项目文件里的版本号，和最近的标签', 'the version in the project\'s files, and the latest tag'], go],
    [['用了哪些依赖', 'which packages do we use'], ['点一个问 Claude 它是做什么用的', 'pick one to ask Claude what it is for'], go],
    [['读一下 README', 'read the README'], ['直接读文档，不经过 Claude', 'reads a document out, without Claude'], go],
    [['环境变量齐了吗', 'is my env complete'], ['跟样例文件比，还差哪些环境变量；只看名字，不看内容', 'which variables of the example file are missing; only names are read, never values'], go],
    [['版本对不对', 'is my node version right'], ['项目要的 Node 和 Python 版本，和这台电脑上的比', 'the Node and Python versions the project asks for, against those of this PC'], go],
    [['依赖有没有更新', 'are my packages up to date'], ['问一下 npm，小更新可以让 Claude 做', 'asks npm; Claude can take the small updates'], go],
    [['依赖是什么许可证', 'what licences do my packages have'], ['列出要留意的，比如 GPL 和没写的', 'names those to look at, such as GPL or none stated'], go],
  ]],
  ['pc', ['这台电脑', 'This PC'], [
    [['开着哪些服务', 'which servers are running'], ['这台电脑上开着的开发服务和它们的端口', 'the development servers on this PC and their ports'], go],
    [['3000 端口被谁占了', 'what is on port 3000'], ['哪个程序在用这台电脑的一个端口', 'which program of this PC uses a port']],
    [['3000 端口开了叫我', 'call me when port 3000 is up'], ['开发服务起来了就响一声；也可以等它关', 'rings once a development server answers; also when it is down']],
    [['3000 端口的二维码', 'open port 3000 on my phone'], ['手机扫一下就能打开正在开发的页面，要连同一个 Wi-Fi', 'scan it to open the page you are working on, on the same Wi-Fi']],
    [['打开改过的文件', 'open the changed files'], ['在电脑上的 VS Code 里打开还没提交的文件，最近改的在前', 'in VS Code on the PC: what is not committed, the latest first'], go],
    [['看一下屏幕，这个报错是什么意思', 'look at my screen, what is this error'], ['你同意以后发一张截图过去', 'sends one picture of the screen after your yes']],
    [['听写：明天下午三点开会', 'dictate: the meeting is at three'], ['把后面的话放进电脑的剪贴板，不经过 Claude', "puts the words on the PC's clipboard, without Claude"]],
    [['电脑还有多少电', 'how much battery does the PC have'], ['笔记本没插电、Claude 又在做事的时候，快没电了会告诉你一次', 'on a laptop that is not plugged in, walkie also tells you once when it runs low while Claude works'], go],
    [['别让电脑睡觉', 'keep the PC awake'], ['walkie 开着的时候一直不睡；说「电脑可以睡了」改回来', 'as long as walkie runs; “the PC can sleep” takes it back']],
    [['锁电脑', 'lock the PC'], ['人走开了才想起来的时候用。只能锁，不能解锁', 'for when you have already walked away; it can lock, never unlock'], go],
  ]],
  ['timers', ['提醒和计时', 'Reminders and timers'], [
    [['十分钟后提醒我看测试', 'remind me in ten minutes to check the tests'], ['提醒，电脑不在时手表自己响', 'a reminder; the watch rings even without the PC']],
    [['下周一上午九点提醒我交周报', 'remind me next Monday at nine to send the report'], ['日期也行，“1月5日”“3号”；不说几点就按上午九点', 'a date works too, “January 5”, “the 3rd”; without a time it is nine in the morning']],
    [['每两小时提醒我喝水', 'remind me every two hours to drink'], ['也可以说“每月一号”“每周一”“工作日”', 'also “every month on the 1st”, “every Monday”, “every weekday”']],
    [['每天早上九点让 Claude 看一下测试', 'every morning at nine have Claude look at the tests'], ['到时候 Claude 自己开始，要批准的还是会问你', 'Claude starts by itself then, and still asks for approval']],
    [['有哪些提醒', 'my reminders'], ['说出接下来的几个', 'says the next few'], go],
    [['把交周报的提醒改到下周二', 'move the reminder to send the report to next Tuesday'], ['换个时间；也可以说“推迟半小时”', 'another time; “postpone the reminder by half an hour” works too']],
    [['取消喝水的提醒', 'cancel the reminder to drink'], ['不说是哪个就列出来选', 'without a name you pick from the list']],
    [['几点提醒我站会', 'when is the standup reminder'], ['只看这一个提醒', 'only that one']],
    [['定个明天七点的闹钟', 'set an alarm for 7 am'], ['安静时段也会响，按正面键停', 'it rings in quiet hours too, until you press the front key']],
    [['计时二十五分钟', 'set a timer for 25 minutes'], ['手表上倒计时', 'a countdown on the watch']],
    [['开始秒表', 'start the stopwatch'], ['在手表上往上数。也能说“秒表停一下”和“清掉秒表”', 'counts up on the watch; "stop the stopwatch" and "clear the stopwatch" work too'], go],
    [['记一下按钮太小了', 'note that the button is too small'], ['没有时间的提醒，和提醒放在一起', 'a reminder without a time; it stands with the others']],
    [['看看笔记', 'my notes'], ['提醒你的事，带时间的在前面；记的事可以发给 Claude', 'what is there for you, the ones with a time first; a note can go to Claude'], go],
  ]],
  ['today', ['今天和时间', 'Today and the time'], [
    [['今天有什么', 'what is on today'], ['提醒、没提交的改动、新回答', 'reminders, uncommitted work and new answers'], go],
    [['今天做了什么', 'what was done today'], ['一两句话说完', 'the day in a sentence or two'], go],
    [['用了多少额度', 'how much have I used'], ['今天的回答数和额度', "today's answers and Claude's limits"], go],
    [['几点了', 'what time is it'], ['时间和日期；「手表还有多少电」也可以问', 'the time and the date; “how much battery is left” works too'], go],
    [['算一下 240 的 15%', 'what is 15% of 240'], ['简单的算式，也能问“255 的十六进制”和“时间戳 1735000000 是什么时候”', 'a plain sum; also “255 in hex” and “what is timestamp 1735000000”'], go],
    [['今天写了多少代码', 'how many lines today'], ['所有项目加起来，加了多少行，删了多少行', 'over all projects: lines added and removed'], go],
  ]],
  ['habits', ['声音和习惯', 'Voice and habits'], [
    [['大声一点', 'louder'], ['音量加一格', 'one step up'], go],
    [['音量调到三', 'volume to 3'], ['一共五格，也能说“最大”“最小”', 'of five steps; “max” and “min” work too'], go],
    [['读快一点', 'read faster'], ['语速加一档', 'one step faster'], go],
    [['安静一小时', 'be quiet for an hour'], ['到时候自动恢复', 'and then as before'], go],
    [['怎么没声音', 'no sound'], ['说出原因，能调好的直接调好', 'says why, and puts right what can be'], go],
    [['晚安', 'good night'], ['安静到早上，说一下还有什么没做完', 'quiet until the morning, and what is still open'], true],
    [['每天晚上十一点到七点不要出声', 'quiet hours from 11 pm to 7 am'], ['每天的安静时段', 'the quiet hours of every day']],
    [['每天九点给我早报', 'morning brief at nine'], ['说“关掉早报”就停', 'say “turn off the morning brief” to stop it']],
    [['换个声音', 'change the voice'], ['选了马上读一句给你听', 'you hear a sentence at once'], go],
    [['我去开会了', 'I am in a meeting'], ['安静一小时，只在屏幕上显示；说“开完会了”就恢复，并告诉你各个项目怎么样了', 'an hour of quiet, on the screen only; “the meeting is over” ends it and tells you how the projects stand']],
    [['打开代码', 'open code'], ['直接打开那张列表；别的列表也能这样叫出来', 'goes straight to that list; the others can be opened by name too'], go],
    [['手表亮一点', 'make the watch brighter'], ['表盘、提示音、大字回答这些也能说', 'its clock face, sounds and large answers too'], go],
    [['按键怎么用', 'how do the keys work'], ['两个键在每个画面上各做什么', 'what the two keys do on each screen'], go],
    [['你会录音吗', 'are you recording'], ['怎么加项目、怎么连 Wi-Fi、要不要钱，也可以问', 'also how to add a project, set up Wi-Fi, and what it costs'], go],
    [['以后说短一点', 'from now on shorter answers'], ['少说几句，屏幕上还是完整的', 'says less; the screen still has it all'], go],
    [['以后说上线，就是运行部署脚本', 'from now on when I say ship it, it means run the deploy script'], ['自己的说法', 'a short saying of your own']],
    [['我教过你什么', 'what did I teach you'], ['你教过的说法和词，可以用，也可以忘掉', 'your own sayings and words, to use or to forget'], go],
    [['存成短语', 'save that as a phrase'], ['把刚才那句留作快捷短语', 'keeps the last thing you said as a quick phrase'], go],
    [['用 Opus', 'use Opus'], ['换这个项目的模型', 'changes the model of this project']],
    [['你在用什么模型', 'which model are you using'], ['模型和思考现在是怎么设的', 'the model and the thinking as they are set'], go],
    [['多想一会儿', 'think harder'], ['思考多一档', 'one step more thinking'], go],
  ]],
];

// [{id, title, items: [{say, about, go}]}] in the language of now.
export const examples = () => ALL.map(([id, title, items]) => ({ id, title: pick(...title), items: items.map(([say, about, ready = false]) => ({ say: pick(...say), about: pick(...about), go: ready })) }));

const ABOUT = [
  /^(?:关于|说到)?\s*(.{2,12}?)(?:的时候|方面)?(?:我)?(?:能|可以|该|要|应该)(?:怎么说|说什么|说些什么|说哪些话?)$/u,
  /^(?:想|要)(.{2,12}?)(?:应该|该|要)?怎么(?:说|跟你说)$/u,
  /^怎么(?:让你|跟你说|叫你)\s*(.{2,12})$/u,
  /^what can i say (?:about|for|to) (.{3,40})$/iu,
  /^how do i (?:ask(?: you)?(?: about| for| to)?|tell you to|say) (.{3,40})$/iu,
];
// "提醒能说什么", "what can i say about reminders": what it is about, or null.
export function readHelpAbout(text) {
  const said = String(text ?? '').trim().replace(/[。.?？!！]+$/u, '');
  return ABOUT.map((p) => p.exec(said)?.[1]?.trim()).find(Boolean) ?? null;
}

const LITTLE = new Set(['the', 'and', 'for', 'about', 'with', 'what', 'how', 'you', 'your', 'can', 'say']);
// The words of a question, cut small: every two characters of Chinese, and English words without their ending.
const pieces = (words) => [
  ...[...words.matchAll(/\p{Script=Han}{2,}/gu)].flatMap(([run]) => Array.from({ length: run.length - 1 }, (_, i) => run.slice(i, i + 2))).filter((p) => !/[这那个的]/.test(p)),
  ...[...words.toLowerCase().matchAll(/[a-z][a-z0-9.]+/g)].map(([w]) => (w.length > 4 ? w.replace(/(?:ing|ers|er|es|s)$/, '') : w)).filter((w) => (w.length > 2 || /^(?:pr|ci|pc)$/.test(w)) && !LITTLE.has(w)),
];
// The lines that are about it, the best first. A whole group when its name is meant.
export function findExamples(words, most = 12) {
  const want = pieces(String(words ?? '').replace(/怎么|如何|怎样|什么|可以|能不能/g, ' '));
  if (!want.length) return [];
  const hits = (text) => want.filter((p) => (/^[a-z]/.test(p) ? new RegExp(`(?<![a-z])${p.replaceAll('.', '\\.')}${p.length < 4 ? 's?(?![a-z])' : ''}`).test(text.toLowerCase()) : text.includes(p))).length;
  const rows = examples().flatMap((g) => g.items.map((i) => ({ ...i, score: 3 * hits(i.say) + 2 * hits(g.title) + hits(i.about) })));
  const best = Math.max(0, ...rows.map((r) => r.score));
  // Half of the question has to be found in one line, or it is about something else: "how do I say this button in French".
  const near = rows.some((r) => hits(`${r.say} ${r.about}`) * 2 >= want.length);
  return best < 2 || !near ? [] : rows.filter((r) => r.score >= Math.max(1, best / 3)).sort((a, b) => b.score - a.score).slice(0, most).map(({ score, ...i }) => i);
}
