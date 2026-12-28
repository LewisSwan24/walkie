# Using walkie

What the watch, the page and the commands do. [简体中文](guide.zh-CN.md). None of what is marked "new" in [the changelog](../CHANGELOG.md) has been checked on a real S3 yet: see [STATUS](STATUS.md).

## The two keys

| Screen | Front key, short | Front key, held | Side key, short | Side key, held |
|---|---|---|---|---|
| Clock | says the last answer again | talk | opens the list | your shortcut |
| Claude at work | | talk | opens the list | stops Claude |
| An answer | opens short replies | talk | next page, then closes | |
| A request | allows it (twice when it is in red) | says no, with your reason | says no | next page |
| A list | picks the row | talk | next row | back |
| Not connected | shows the last answer | records a note | settings | |

Both keys held for three seconds switch to the other firmware on the S3.

**What is in the list.** What waits for you comes first, then:

| Row | Inside |
|---|---|
| Projects, Quick phrases, Recent answers, This conversation | where you work, what you often say, what was answered |
| Code | what next, the changes, the check-up, whether it can be committed and the last tests; then by subject: branches and commits, GitHub, documents and TODOs, packages and setup, scripts |
| Today | what is on today, reminders, what was done, how much was written, what is not committed anywhere, the stand-up and how much is used |
| Walkie and PC | the voice, quiet hours, the watch's settings, the phone; This PC has the servers that run, what to open there, its battery and the lock; Approvals, safety has what is open now, what you allowed today and the allow rules |
| What to say | every sentence, by subject |

With the list open you can also hold the front key and say the name of a row, a part of it that no other row has, "the third one", "go back" or "never mind". The names work without the list too: "last tests", or "open code" for a whole list. A row that only shows you something brings you back: press the side key within a minute and the list is there again where you left it. A list that is too long ends with a row that says how many more there are, and opens them.

## Things to say

By subject, in the same twelve groups as "What to say" on the watch and on the page. `walkie sentences port` finds the ones about a word.

### Work for Claude

| Say | What happens |
|---|---|
| "stop", "continue", "new conversation", "compact" | what they say |
| "why did it stop" | whether it was an error, a stop, or a request that nobody answered, with a way to go on |
| "never mind", "forget it" | nothing goes to Claude. When it is at work, walkie asks whether to stop it |
| "how full is the context" | how much of it this conversation has used. From 60% on it offers to compact it |
| "stop, do the login page first" | while Claude works: ends the turn and starts on the rest of the sentence |
| "that's wrong", "you misunderstood" | while Claude works: it stops first, and then you are asked what is wrong |
| "no, I said the login page" | takes the place of the sentence that was heard wrong, and offers to remember the word |
| "remember the word Kubernetes", "what words do you know" | teaches walkie a word to listen for, which you can take off at once if it was misheard; "forget the word Kubernetes" removes it |
| "what did you hear", "ignore that" | reads your last sentence back as it was understood; the second one stops Claude |
| "when it's done, run the tests" | lined up: it starts five seconds after the answer. After a failure or a stop the line waits for you |
| "take run the tests out of the queue" | takes one thing out of what is lined up; "Put it back" undoes that |
| "what is lined up", "clear the queue" | opens the list "For Claude": the work that waits, then the work with a time of its own; do one first, drop one, or drop them all |
| "plan first", "no plan" | whether Claude shows a plan and waits for your yes |
| "try this in a copy: ..." | Claude works in a copy of the project, and the project stays as it is |
| "all projects: run the tests" | gives every project the same task, after a look at the list and a press |
| "ask site to run the tests", "in site, fix the build" | gives another project work and stays where you are |
| "stop site", "stop everything" | stops the work in another project, or in all of them. Also the last row of the project list on the watch, and in Ctrl+K on the page |
| "send that to blog too" | the last thing you asked here goes to another project as well |
| "test after every change", "no automatic tests" | for this project: when Claude has changed files, it is asked to run the tests next. Running them still needs your yes, or a rule |
| "ask another model the same", "ask Sonnet the same question" | another model thinks the last question through and says where it disagrees with the answer. Afterwards the project has its own model back |

### Waiting and requests

| Say | What happens |
|---|---|
| "call me when it's done", "tell me when site is done", "call me when they are all done" | rings three times and says so once the work is done, in quiet hours and with the voice off too. The last one waits for every project that is at work now |
| "how much longer" | how long Claude has been at it, and a guess from its list or from earlier answers |
| "why did that take so long" | where the time of the last answer went: waiting for you, tools, thinking and writing, and the longest step |
| "what's the plan", "what's the next step" | the steps on Claude's list: how many are done, which it is at and what follows. Without a list Claude is asked |
| "what commands did you run", "which files did you read", "did you delete anything", "did it build", "any errors" | from the record of the latest turn and not from Claude's memory. What a script deletes or installs inside cannot be seen, and it says so |
| "I am going out" | how long the watch lasts, whether it can be reached out there, and whether the PC may go to sleep. It can keep the PC awake until you say "I am back" |
| "I am back", "ask me again" | a request that nobody answered in time is asked again; without any, "I am back" says what waits for you |
| "what did I allow today" | today's requests with what became of each: allowed, refused, settled by a rule or not answered |
| "what is open", "lock everything down" | phones, rules that allow by themselves, the relay and news to a phone, as they stand now. The second closes phones and the rules; nothing said can open them |
| "what is allowed automatically", "pause the rules" | the allow rules in use. The second stops them, and every step asks you until you save the rules again at the PC or walkie starts again |
| "keep the PC awake", "will the PC sleep" | keeps the PC from going to sleep by itself as long as walkie runs, or says how it is set. "The PC can sleep" takes it back |
| "what did I miss", "what is waiting for me" | over all projects: work that was cut off, requests you did not answer in time, answers you have not heard, notes that were not sent and messages from outside; pick a row to deal with it |
| "how is it going" | what Claude is doing, for how long and where it is in its list; when it is idle, how many turns the conversation has had and how long the last one took |
| "I pressed the wrong key" | after a no, Claude is told to ask again; after a yes, it is stopped at once, and "undo that" takes back what was done |

### Answers, now and before

| Say | What happens |
|---|---|
| "say that again", "read it all" | the last answer, short or whole |
| "keep reading", "skip this part", "back one part" | go on with a long text where the reading stopped, or move in it. A reading pauses by itself after about 1800 characters |
| "read the second point", "what was point three", "list the points" | one point of an answer that has them, or all of them as a list. Press one to have Claude do just that |
| "the previous answer", "the next answer" | goes through earlier answers one at a time, on the screen and aloud |
| "keep this answer", "my starred answers" | keeps an answer past the days the record goes back, and lists the ones you kept |
| "where were we" | the last thing you said here and what Claude answered, with the few before that to read in full; the first row is "What next" |
| "what did we do yesterday", "the history of 20 December" | the answers of that day, as a list to go through. The page can show one day as well |
| "what did we do last week", "last month", "in the last three days" | how many answers there were, with a row for each day that opens its answers. The record goes back 30 days unless you change that |
| "how much did last week cost", "how much did today cost" | the cost that Claude Code reports, by project. With a subscription it is not a bill |
| "find what we said about login" | looks in walkie's own history and lists what it finds |

### Taking the answer along

| Say | What happens |
|---|---|
| "copy the command", "copy the code", "the code in the answer" | only that part of the answer, onto the PC's clipboard or on the watch. With several, you pick. It ends without a line break, so in a terminal the last line waits for your Enter |
| "copy the answer" | puts the last answer on the PC's clipboard |
| "send that to my phone", "save that as a note" | the last answer goes to the address set for your phone, or becomes a Markdown file in the diary's folder |
| "show me the link" | a link from the last answer as a QR code on the watch, with its host above it, to open on your phone |
| "continue on the PC" | opens a terminal on the PC in the project's folder, with Claude Code going on from here in a copy; "pick up from the PC" brings it back |

### Projects and conversations

| Say | What happens |
|---|---|
| "switch to site", "switch to site and run the tests" | another project; the one you leave works on. The rest of the sentence is done in the new one |
| "also call site the homepage" | another name for a project, for one that is hard to say or keeps being heard wrong. It is the same list as on the page |
| "switch back" | back to the project you came from |
| "what is everyone doing" | every project in a line; pick one to go there |
| "how is site doing", "the last answer from site" | how another project is doing, or its last answer read out |
| "what changed in site", "in site, any TODOs" | anything walkie answers itself can have a project's name in it. In that project the answer comes at once; from another it asks whether to go there |
| "when shop is done, ask blog to update the package" | one project after another. The second gets the answer of the first along with its work. If the first does not finish, you are asked what to do with what waits |
| "branch this conversation", "previous conversation" | goes on in a copy, to try something else while the first one stays as it is; and goes back to the conversation before, also after a new one begun by mistake |
| "call this conversation the login page" | names the conversation in walkie's lists |
| "pick up from the PC" | goes on with the newest conversation of this project in the Claude desktop app, in a copy |

### Changes and commits

| Say | What happens |
|---|---|
| "what changed" | the files changed since the last commit, as a list: pick one to read what changed in it |
| "what next" | conflicts, failing tests, work not committed or pushed, what is left of a plan, and your notes, the first step on top; pick a row to begin |
| "project check-up" | keys and conflicts, the last tests, variables, branches that can go, stashes, licences, TODOs and what is left open, the most serious first; the page has it too |
| "can I commit" | looks through what changed for keys, conflicts, breakpoints and very large files; Claude can see to what it finds, and when nothing is found the commit is the first row |
| "did I commit any secrets" | looks for keys in what is not committed and in the commits that are not pushed, and names the file and the commit, never the key. What was pushed is not looked at. Finding nothing does not prove that there is nothing |
| "did the tests pass" | how the last test run went, read from what the test program printed; says so when files were changed since |
| "recent commits" | the last commits of the project; an arrow marks one that is not pushed. Pick one to see its message and files, and on the page to its diff |
| "how many commits this week", "what did we commit last month" | how many there were and the title of each, without merges |
| "what is not committed" | over all projects: files that are not committed and commits that are not pushed; pick a project to go there and see what comes next |
| "undo that" | asks, then takes back what the last answer changed in the files |
| "redo that", "put the changes back" | asks, then puts back what you had just taken back |
| "make a checkpoint", "go back to the checkpoint" | keeps how every file of the project is now; going back says how many files would change and asks first. How things were just before is kept too, so going back can itself be taken back. Commits are not touched, files that Git ignores are not covered, and checkpoints last as long as walkie runs |
| "what do I say at standup" | what you committed since the last working day over all projects, and what is still open; pick a project to go on with it; `walkie standup` prints it as Markdown |

### Branches and GitHub

| Say | What happens |
|---|---|
| "which branch" | the branch, and what is not committed or not pushed; the list leads to the changes, a push, the comparison with the main branch, and the other branches, where Claude changes to the one you pick |
| "what does this branch change", "will it conflict" | its commits and files against the main branch, and which files would clash. Claude can write the pull request text or solve the conflicts |
| "which files are in conflict" | also says when a merge or rebase was left half done; Claude can solve the conflicts, finish it, or give it up |
| "any stashes" | what was put away with `git stash`, and from when. Pick one and Claude says whether it is still of use, without taking it out |
| "is there anything new on the remote" | looks at the remote and names the commits that are not here yet. Your files and branches stay as they are; Claude can pull them if you say so |
| "which branches can go" | local branches that are merged, or gone from the remote; Claude deletes the merged ones after your yes, never by force |
| "what changed since the last release" | the commits since the newest tag; Claude can write the notes as a draft |
| "did CI pass" | the GitHub checks of the last pushed commit. While they run, walkie says so when they are done, and offers to have Claude look at a failure. It needs `gh`, logged in, on the PC |
| "how is my PR", "any review comments" | the pull request of the branch you are on: conflicts, checks, whether it is approved, and every comment. Claude can go through the comments, fix the checks or solve the conflicts, or open one where there is none; walkie itself writes nothing on GitHub |
| "what issues are open", "show me the PRs" | what is open on GitHub, through your own `gh`. Pick one to read it, or to have Claude look at it. Walkie itself only reads |
| "show me issue 12", "which PRs need my review", "issues assigned to me" | one by its number, or only those that have to do with you |
| "open GitHub", "open the PR", "open port 3000", "open the walkie page" | in the browser of the PC, ready for when you are back at it |

### Code and packages

| Say | What happens |
|---|---|
| "find login in the code" | the lines that have the word, where it is made first; pick one to see the lines around it |
| "how do I run this", "how do I run the tests" | the command, from the project's own scripts, with a row that has Claude run it |
| "who changed login.js", "the history of login.js" | who changed that file last and when, and the commits that did; pick one to see what it changed in that file |
| "show me login.js", "open login.js" | how long it is, with rows for its text, its commits, an explanation by Claude and opening it on the PC. A file that may hold a key is not shown |
| "line 40 of login.js", "where is login.js" | the line an error names, with those around it, and the PC can open the file there. Asked where it is, walkie names the folder |
| "what changed in login.js" | what is not committed in that file, or its commits when there is nothing |
| "any TODOs", "show the todos" | the TODO, FIXME, HACK and XXX notes in the code as a list; pick one and Claude does it |
| "how big is this project" | files, lines, languages, commits, the version and the packages, and the files that change most, each to read |
| "what is this project" | answers with the opening of the README or the description in package.json; Claude can tell more |
| "what version is it", "which packages do we use" | read from package.json, pyproject.toml, Cargo.toml or go.mod, without the network. Pick a package to have Claude say what it is for |
| "read the README" | reads a document of the project out, without asking Claude |
| "is my env complete" | the names in `.env.example` that your `.env` does not have, and files with keys that Git keeps; values are never shown or sent |
| "is my node version right" | the Node and Python versions in `.nvmrc`, `package.json`, `.python-version` or `pyproject.toml`, against those of this PC; also in the check-up |
| "are my packages up to date" | what `npm outdated` finds, small updates apart from major versions; Claude can take the small ones and run the tests |
| "what licences do my packages have" | counts them from `package-lock.json` and names those to look at: copyleft, limited use, or none stated |

### This PC

| Say | What happens |
|---|---|
| "what is on port 3000", "which servers are running" | the program that uses a port of this PC, or all development servers with their ports, each of which can be opened on the PC or on your phone; walkie never ends one |
| "call me when port 3000 is up" | rings once something answers there, or once it is down; for an hour at most |
| "open port 3000 on my phone" | a QR code of that address on the watch, for a phone on the same Wi-Fi. A server that only the PC can reach has to be started with `--host` first |
| "open the changed files" | opens what is not committed in the editor on the PC, the latest first; `"editor"` in `bridge/config.json` may be `vscode`, `vscode-insiders`, `vscodium`, `cursor` or `windsurf` |
| "look at my screen, what is this error" | the watch asks first. After a yes, one picture of the screen the mouse is on goes to Claude with your question. "look at what I copied" does the same with the clipboard's text |
| "dictate: the meeting is at three" | puts the words on the PC's clipboard, ready to paste, without asking Claude |
| "how is the signal", "connect my phone" | whether the watch is on the cable or on Wi-Fi and how good that is; or the code for the page on your phone |
| "which version of walkie is this" | the firmware on the watch, whether there is newer, and how long walkie has been running |
| "is walkie OK" | the checks of `walkie doctor`: settings, keys, relay, watch. It says what is wrong and how to mend it |
| "how much battery does the PC have" | its battery, and whether it is plugged in. Walkie also says once when a laptop drops to 20% while Claude is at work |
| "lock the PC" | locks the PC's screen. Nothing on the watch can unlock it |

### Reminders and timers

| Say | What happens |
|---|---|
| "remind me in ten minutes to check the tests", "wake me at 7 am" | a reminder |
| "remind me next Monday at nine to send the report", "remind me on January 5 to renew", "remind me at midnight" | a reminder on a day. Without a time it is nine in the morning, an afternoon is three o'clock and an evening eight. A day that does not exist or is past is asked for again |
| "remind me every two hours to drink", "every month on the 1st at nine remind me to pay the rent" | reminders that come back after a while or on a day of the month. The shortest wait is 5 minutes, and an hour for work that Claude does |
| "every morning at nine have Claude look at the tests" | the same, every day; weekdays and one day of the week work too |
| "have blog run the tests tomorrow at 9 am" | the same in another project, without going there first |
| "in an hour have Claude run the tests" | Claude starts on it then; what needs approval is still asked |
| "set an alarm for seven", "wake me at 7:30 am" | an alarm rings in quiet hours too, every three seconds until you press the front key, for a minute at most. Other reminders only show in quiet hours |
| "snooze", "snooze for 5 minutes" | the reminder that just rang comes again, in ten minutes unless you say how many |
| "my reminders", "what reminders do I have tomorrow", "when is the standup reminder", "cancel the reminder to drink" | hear what is set, or take one away. When several could be meant you pick from the list |
| "move the reminder to send the report to next Tuesday", "postpone the reminder by half an hour" | another time. A day alone keeps the hour, an hour alone keeps the day, and of a reminder that comes back only the hour can change. The list on the watch has "An hour later" and "A day later", and "Another time" on the page starts the sentence for you |
| "set a timer for 25 minutes", "for an hour and a half", "how long is left on the timer" | a countdown on the watch, which goes on without the PC. From one minute up to four hours |
| "five more minutes", "how long is left on the timer" | adds to the timer that is running, or says what is left |
| "what's on tomorrow" | the reminders of that day |
| "start the stopwatch", "stop the stopwatch", "clear the stopwatch" | counts up on the watch, without the PC too. It is also a row in the watch's settings |
| "note that the button is too small", "my notes", "delete the note about milk" | a note, for later. The list "For me" has your reminders and then your notes; the last takes one away; "Put it back" undoes that |
| "take a note" | asks what, and the next thing you say is the note; "never mind" leaves it |
| "note that down", "remind me about this tomorrow" | puts the gist of the last answer among your notes, or into the reminder, so that you know which one it was |

### Today and the time

| Say | What happens |
|---|---|
| "what is on today" | reminders, uncommitted work, new answers and where you left off; pick a row to go to it. The page can set a time for it every day |
| "what was done today", "what was done this week" | the day, or the last seven days, in a sentence or two |
| "how much have I used" | today's answers and how much of Claude's limits is used |
| "what time is it", "how much battery is left" | answered at once |
| "what is 15% of 240", "255 in hex" | small questions with one right answer: sums, hexadecimal and binary, Unix times |
| "how many days until Christmas", "what date is next Friday" | counts the days; it knows the common holidays |
| "how many lines today" | lines added and removed today over all projects, and the commits; pick a project to see its changes or commits |

### Voice and habits

| Say | What happens |
|---|---|
| "louder", "quieter", "volume to 3", "mute", "unmute" | the voice |
| "stop reading" | no more of this answer; the next ones are read as before |
| "read faster", "speak slower" | one step on the scale of the page's Speed setting |
| "make the watch brighter", "watch face hands", "turn on raise to wake", "make the watch letters green" | changes the watch's own settings; "watch settings" opens the list |
| "open code", "open today", "open the menu" | goes straight to that list on the watch |
| "be quiet for an hour", "be quiet until 3 pm", "quiet for the rest of the day" | nothing is read out and nothing rings until then; "speak again" ends it sooner |
| "no sound" | turns reading out back on or the volume up when that is the reason; in quiet time it says how to end it |
| "good night" | quiet until the morning: the time of your brief, the end of your quiet hours, or eight, and sooner when a reminder is due. It tells what is still running and what is not committed. "Good morning" ends it early |
| "quiet hours from 11 pm to 7 am", "turn off quiet hours", "when are my quiet hours" | the quiet hours of every day, the same as on the page |
| "morning brief at nine", "turn off the morning brief" | when the brief is said |
| "change the voice" | pick a manner or a voice and hear a sentence at once |
| "I am in a meeting", "the meeting is over" | an hour of quiet; afterwards walkie speaks again and says how each project stands |
| "from now on when I say ship it, it means run the deploy script" | keeps a short way to say something; "forget the saying ship it" takes it away |
| "what did I teach you" | your sayings and words, to use one now or to forget it |
| "save that as a phrase" | keeps the last thing you asked as a quick phrase |
| "what can I say", "what can I say about reminders" | a list of all this on the watch, by subject, with some you can try at once; or only the lines about one thing |
| "how do the keys work" | what the two keys do on each screen; also the first row of "What to say" |
| "can you hear me", "how do I add a project", "how do I set up Wi-Fi", "how do I approve", "are you recording", "does this cost money", "do you upload my code", "what if I lose the watch", "how do I pair the watch", "can I use it outside", "can I approve from my phone", "does it work offline" | what people ask when they start. Walkie answers itself, without Claude |
| "switch walkie to Chinese" | changes the language of the watch and the page at once |
| "mute, then run the tests" | several of walkie's own things in one breath, with "then" between them; after a setting of the watch the rest may be work for Claude |
| "use Opus", "think harder", "from now on shorter answers", "from now on speak English" | changes how Claude runs or speaks in this project. "Which model are you using" says what holds now |

Anything else goes to Claude.

## Requests

Claude asks before it runs a tool that needs a yes. No answer in 55 seconds is a no.

- **In red, two presses.** A call that looks able to lose work or reach far (deleting folders, force pushes, publishing, files with keys) says why and takes two presses. The check reads the words of a command and can miss things, so a call without a warning is not a safe one.
- **Questions.** When Claude asks you to choose, the choices are a list. Pick one, or hold the front key and answer in your own words: "the last one", "the one you recommend" and "the first two" are understood, and an answer with more in it goes to Claude as you said it.
- **Rules.** `walkie rules` keeps standing answers, written at the PC only. Allow rules count after `walkie rules on`, and never for a call in red.
- **Your own Claude Code settings.** Claude always starts in the mode that asks, also when your settings start sessions in auto mode, and it is stopped if it ever starts in another one. Reading runs without asking. So does an ordinary command that your own allow list names or a hook of yours approves, as in a terminal. A change to a file and a command shown in red always come to the watch, whatever those settings say, and so do a prompt that is to run later, a message to another Claude session and a new worktree. Settings, skills and commands a project brings count only after you have run `claude` in its folder once and trusted it. Until then they and its `CLAUDE.md` are left out, and walkie says so.

**Approvals in plain words.** Under a simple command that walkie knows, such as `git push`, a line says what it does. Anything with a second command, a pipe or an unusual option gets no line.

**Thin lines.** Under the title of a request a line shows how much time is left before it counts as a no. While Claude works through a to-do list, a line shows how much of it is done.

**Ask why.** When a request is on the screen, hold the front key and ask "why?". You hear what Claude said before it asked, and the request comes back for your answer, with the time it had left. "Read it to me" says what is asked for, and "is it safe?" which danger walkie recognised; none recognised does not mean there is none. "Wait" tells how many seconds are left. "Yes" lets nothing through, because a word can be misheard; it reminds you to press the front key. "Always allow this" lets nothing through, it only tells you where rules are made. Anything else you say is a no with your reason. Say "stop" and it is refused, and Claude stops working.

**A look before a commit.** A request to commit or push names what goes with it: the files, or the commits. When Claude asks to commit, walkie goes through what would be committed first. Something that looks like a key, a file that usually holds keys, or a conflict that is not solved turns the request red with its place, takes two presses, and is asked about even when a rule allows commits. The key itself is never shown. A push is looked at in the same way, over the commits that no remote has yet, also when a later one took the key out again. Finding nothing is no promise that there is nothing.

**More than one request.** `Bash +2` in the title of a request says that two more wait behind it. The status pages in the watch's settings also list the reminders that come next.

**A second sound.** A request that nobody has answered after half its time makes its sound once more. The tab of the page says "waiting for you" for as long.

**A command that never ends.** When one command of Claude's has run for five minutes, the watch asks what to do: keep waiting, stop it, or stop it and have it run in the background. The time counts from your yes. "Say so when Claude has been busy for long" in the page's settings switches this off as well.

**A PC that stays awake.** While Claude is at work, and for a minute after, walkie keeps the PC from going to sleep by itself: a PC that sleeps ends the task and is out of the watch's reach. The screen still goes dark and the lock works as ever. "Keep this PC awake" in the page's settings changes that to never, or to as long as walkie runs.

**From VS Code.** The extension in [`editors/vscode`](../editors/vscode/README.md) sends a selection or a file's problems to the project's conversation and shows in the status bar when something waits on your wrist or a project has a new answer.

**A board for a second screen.** Press B on the page, or use the button under the projects: the whole screen shows the time, what every project is doing, and in large letters when something waits on your wrist. Any key or click leaves it.

**Files that an answer names.** On the page, a file in an answer such as `src/date.js:12` can be clicked: it opens with its lines numbered and that line marked, and one more click opens it in VS Code. Only files that Git does not ignore are shown, and none whose name says that it holds a key.

**Reviewing a change.** Under "Changes not committed" on the page, open a file and click any line to write a comment on it. When you have been through them all, "Send them to Claude" sends every comment as one message, with the file, the line and what it said. Comments you have not sent stay in that browser.

**Finding words in the code.** "Find in the code" on the page looks through the project's files, and a line opens the file there. "History" in an open file lists the commits that changed it and what each one did, and "Who changed it" does the same for the lines you have selected. Files that Git ignores are left out.

**Pictures and pages.** A changed picture opens on the page as it was at the last commit and as it is now. In the viewer, a Markdown file can be read as a page. When files are in conflict, a button above the changes asks Claude to put both sides together. An open conversation lists the commands Claude ran in it, ready to copy.

**When Claude was at work.** Under Today, a day is drawn as a line of time for each project, with a block for every piece of work. Point at a block to see how long it took and what came of it, and press a project's name for its answers of that day. The limits of your subscription also say when they would run out at the pace of late.

**The wrong key.** Say "I pressed the wrong key" within ten minutes. After a no, Claude asks again. After a yes, it is stopped at once, and "what changed" and "undo that" show and take back what it did until then.

**Missed requests.** A request nobody answers in time counts as a no. It stays in the watch's list and on the page, and you can have Claude ask it again. The new request still needs your yes.

**Cut off halfway.** When walkie or the PC ends while Claude is at work, the watch and the page say so after the next start, with what you had asked for. "Go on with it" has Claude carry on in the same conversation. It never does so by itself. A turn that stopped with an error is listed there too, until you do something else in that project.

## Away from the PC's reach

While the watch cannot reach the PC, a hold of the front key records a note: two minutes in all, kept in memory only and lost if the watch is switched off. When the link goes down while you are talking, talk on: the whole recording becomes a note. Once it is connected you see the words and choose whether they go to Claude. The ones you have not decided about are saved on the PC and are there after a restart.

**When speech recognition cannot be reached.** The PC may have no internet while the watch still reaches it. What you say is then kept, up to five recordings, in memory only. Walkie tries again every half minute, and once it has heard the words you choose whether they go to Claude. "Not heard yet" on top of the list tries at once.

**An answer while the watch is away.** It is on the screen when the watch is back, and read out then if that is within a quarter of an hour. Nothing is spoken while nobody could hear it.

**Earlier answers without the PC.** The watch keeps Claude's last five answers until it restarts. While no PC is there, a short press of the front key opens the newest and each further press goes one back; the side key turns the pages.

**Reminders without the PC.** The watch holds the next eight reminders and rings for them by itself when no PC is there. The text stays on the clock until you press a key; a locked watch shows only that something is due. Tasks for Claude still wait for the PC. A watch that was switched off since has none.

**Messages to your phone.** Under the settings of the page you can give an address, such as an ntfy topic, that gets one line when a request, a question or a finished answer comes while the watch is out of reach. It is off until you do. Only the project's name is sent unless you switch the content on, and nothing can be approved from there. Whoever knows the address can read the messages.

## The page

`http://127.0.0.1:8787/` on the PC, while walkie runs. It shows the conversation and takes text, photos and text files. Its other tabs are those of the watch's list, with the history:

| Tab | What is in it |
|---|---|
| Projects | the projects with their model, thinking and how much is said; copies; earlier conversations |
| Code | for the project you are in: the check-up, the branch against the main one, changes and commits, what each answer changed, checkpoints, CI, issues and pull requests, finding words, documents, development servers |
| Today | answers and time, the day as a line, the report, and two lists: "For me" with reminders and notes, "For Claude" with the work that waits |
| History | what was said and answered, to search |
| Settings | voice, quiet hours, Wi-Fi, the relay, quick phrases, rules, what you can say |

A long tab starts with links to its parts.

The page never answers a request. While one waits, it shows the whole call, so you can read it there and press the key on your wrist.

**On a phone.** Switch it on under Settings, then scan the code the watch shows. This works inside your own network and is not encrypted there, so leave it off on public Wi-Fi.

**Dictate.** On the PC's page, press Dictate, speak, and press it again. The words go into the box for you to read before you send them.

**Find anything on the page.** Ctrl+K opens a box that finds projects, settings, actions, your phrases and what was said and answered before, as you type. The Code tab also lists the documents of the project you are in, to read there or on the phone.

**What Claude is doing.** Under the conversation a fold lists the steps of the last answer while they happen: the tool, the file or command, how long it took and whether it failed. A file opens with a click.

**Walkie's own sentences on the page.** The list of what you can say has a "Try it" beside each sentence that needs nothing more, and Ctrl+K finds them too. A whole sentence can be typed there as well: walkie answers its own, and anything else goes into the message box for Claude. Typed into the message box, such a sentence brings up a button of its own. So "can I commit" or "what do I say at standup" works without speaking. The answer shows on the page and on the watch, and a list can be gone through in either place. Locking the PC and what touches its clipboard or screen stay with the watch, and a phone cannot say what its page has no button for.

**A word that was heard wrong.** "Heard wrong" under your sentence on the page lets you put it right. walkie finds the word that differs, keeps it in your words and corrects it by itself from then on; you can also send the corrected sentence again.

**Hear it without the watch.** The box "Read answers out on this device" above the conversation has the page read new answers with the PC's or the phone's own voice.

**The watch's settings on the page.** Brightness, sounds, the clock face and the rest can be changed on the page too. The key lock is only on the watch.

## Projects

**A colour for each project.** Each project's card on the page has a colour for the watch's title line, so that you see at a glance which one is speaking. Requests keep their amber and red.

**A quiet project.** With "Silent when done in the background" on a project's card, its answers wait for you without a sound while the watch is on another project. The line under the clock still names it. A request, a failure and failing tests sound as always.

**Try it in a copy.** The copy is a git worktree at the last commit, so changes that are not committed are not in it, and neither are ignored files such as `node_modules`. It stands beside the other projects with a conversation of its own. From "Copies" on the watch or the page you put its changes into the project, all of them or none and not committed, or you throw it away.

**What each answer changed.** Under Code, the last five answers with the files they changed. Take back puts those files as they were, all or none, and refuses when the same place has been changed again since. It needs git.

**Project scripts.** Under Code in the watch's list are the scripts of `package.json` and the targets of the Makefile. Rust, Go and Python projects have the usual commands there, such as `cargo test`. Ask "how do I run this" or "how do I run the tests" to hear the command. Picking one asks Claude to run it.

**Read an old conversation.** Every conversation under Projects has a Read button that opens it in place, on a phone too when typing is allowed there. Reading changes nothing; Carry on is still its own button.

**Look into another project.** The Read button on a project's card shows its current conversation, while the watch stays with the project it is on.

**How full the conversation is.** A project's card shows how much of the context the conversation uses. From 70% the watch says so when you ask for the status, and the reply list offers to compact it.

**Documents.** Under Code, "Look around" in the watch's list are the project's Markdown and text files. One can be read on the watch, or read out from a heading you pick. Files that git ignores are not listed. What is read out goes to the voice service like an answer does.

**When Claude is too busy** or cannot be reached, walkie carries on by itself after 45 seconds, and once more after three minutes. Saying stop, or anything else, ends that.

## Your own words

**Quick phrases.** One to a line under Settings. A line that begins with a project's name and a colon, such as `site: run the preview`, is there in that project only.

**Phrases with a blank.** In `Rename ___ to ___` the watch asks for each blank and puts in what you say next. On the page the first blank is selected for typing.

**Phrases in steps.** A quick phrase such as `run the tests >> commit >> push` does one step after another. Each step waits for the answer to the one before and asks for its approvals as usual.

**Your own sayings.** A saying counts only when it is all you say, and it stands for the long sentence: work for Claude or one of the things in the table above. They can be edited in the page's settings. Anything it leads to that needs a yes still asks for one.

**Several steps in one saying.** A saying or phrase written with `>>` between its parts, such as `wrap up = run the tests >> commit the changes`, is done one step after another. Each step waits until the one before it has an answer, and still asks for approval.

**My words.** Names you often say, one to a line, so that speech recognition listens for them. `heard => meant` puts a word right that is always heard wrong.

**How a word is read.** In the list of your words on the page, "SQL is read sequel" changes what you hear and nothing else.

## What you hear

**A voice for each project.** Give a project a voice of its own on the page, and you hear which one is talking.

**The spoken language.** For each project, the line that is read out can follow the language you speak, or always be Chinese or English.

**Progress lines.** During long work Claude may say one short sentence on the watch, at most once a minute. It only speaks: it cannot ask or allow anything. Switch it off in the page's settings.

**The computer's own voice** reads an answer when no online voice can, or always, if you choose it in the page's settings. It needs no key and no network, but the system must have a voice for the language. In Windows add one in Settings, Time & language, Speech.

**A speech server of your own.** `openaiUrl` in `bridge/config.json` can name any server that takes OpenAI's calls, such as one on this PC. It must be `https://`, or `http://` on this PC.

## The watch itself

**Name a row.** With a list open, hold the front key and say "the third one", "the last one" or the row's own words.. A page that asks you to confirm something still wants a key.

**Pick instead of talk.** When an answer ends with a question, its choices stand at the top of the reply list and above the message box on the page: the lines of a numbered list, the two sides of "A or B?", or a yes and a no. Picking one sends it as a message. A request for approval still takes its own yes.

**Long answers.** An answer too long for the watch comes in parts, marked (1/3). A short press of the front key opens the replies, where Read on shows the next part.

**Large answers.** In the watch's settings, "Large answers" shows four lines to a page instead of six, in larger letters.

**A shortcut.** Holding the side key on the clock does one thing, which you choose on the page: how it is going, CI, what is on today, what is waiting for you, what next, what changed, the check-up, back to the last project, or one of your phrases.

**The watch's settings.** The timer, the stopwatch, the volume and the brightness come first. "Screen", "Sound" and "Clock" each open a short page, and holding the side key goes back. The key lock and the language are at the end.

**Clock faces.** Figures with the date, hands, large figures, or figures with today's next reminder under them, in the watch's settings under "Clock". The reminder is hidden while the watch is locked.

**On the other wrist.** "Other wrist" in the watch's settings, under "Screen", turns the picture round, so that the keys are on the side you want. "12-hour clock" is under "Clock".

**Softer at night.** With "Softer at night" in the watch's settings, or on the page, the screen is lit least and the voice and the sounds are quieter from 22:00 to 7:00. A request still makes a sound.

**The colour of the letters.** White, warm or green, in the watch's settings under "Screen", "Letters", or on the page. Warm is easier on the eyes in the dark. A request that could do damage stays red in all three.

**The parts of a file.** `@` and a name in Ctrl+K finds where a function or class is defined; "where is total defined" does it on the watch. A file that is open on the page has a list of its functions, classes or headings to jump to.

**On the bedside table.** With "Clock on charge" in the watch's settings, under "Clock", the clock stays on faintly while it charges.

**Face down.** Laying the watch on its face ends what is being said and a ringing timer. It never answers an approval. It can be switched off in the watch's settings under "Sound".

**Key lock.** Off to begin with. In the watch's settings pick Key lock and press six keys, front or side, short or held, then the same again. The watch locks a minute after its screen goes dark, and when it starts. While it is locked it takes no words, shows no answers and allows nothing, and a waiting approval shows only that there is one. Answers are still spoken when the voice is on. After five wrong patterns it makes you wait. `walkie unlock` on the paired PC opens it.

**When the battery is nearly empty.** At 15% and below, away from the charger, the watch goes dark after 15 seconds at most and lights up less, whatever its settings say.

## Every day

**Reminders inside a longer request.** "Deploy it, and remind me in half an hour to look at the logs" works too, and so does "tomorrow at nine": Claude has a tool that sets a reminder, and your PC reads the time, not Claude. You hear at once that it was set, it only tells you the text, and at most ten can be waiting.

**A diary.** Name a folder in the page's settings, such as an Obsidian vault, and each day that is over becomes one Markdown file there: what you said, and what Claude answered in a sentence. A file that exists is never written over, and days on which walkie was closed are caught up with, up to a week back.

**A report.** `walkie report`, or the button on the page, writes the last days as Markdown: the commits of each project and what was done.

**A sum for the day.** Set one in the page's settings and walkie says so once when today's cost, as Claude Code reports it, goes over. Nothing is stopped.

## On the PC

**Status in a terminal.** `walkie status --live` keeps itself up to date, `walkie status --json` is for a script, and `walkie status --short` is one line for a prompt or for tmux.

**From a terminal.** `npm test 2>&1 | walkie send "what is wrong here?"` gives Claude a task with what was piped in, in the active project or the one after `--project`. With `--wait` the answer is printed too. Requests are answered on the watch as always.

**Tab in the terminal.** `walkie completion powershell`, `bash` or `zsh` prints a script for your profile that completes walkie's commands.

**Your own programs.** `run` in `bridge/config.json` names a program for each `reply`, `failure`, `request` or `question`, for example `"run": {"request": ["python", "C:/lamp.py"]}`. It gets what happened as one line of JSON on stdin. It cannot answer a request.

**An icon in the taskbar.** On Windows, switch it on in the page's settings. It shows whether the watch is connected and whether something waits for you, and its menu opens the page, changes the project, gives you an hour of quiet, turns reading aloud on or off, and quits walkie.

**As a plugin of Claude Code.** `/plugin marketplace add LewisSwan24/walkie`, then `/plugin install walkie-wrist@walkie`. Every Claude Code session on this PC then tells the wrist when it is done or waits for you, and can ask you something there. It needs a walkie that runs. `walkie hooks install` does the first half without a plugin, and with `--approvals` the wrist can answer requests too, which the plugin leaves out.

**Updating.** `walkie update` shows the new commits of the branch you follow, asks, and brings them in, with the packages when they changed. It stops when you have changes or commits of your own. It never flashes the watch; it tells you when there is newer firmware.

**When something does not work.** "Check everything" in the page's settings runs the checks of `walkie doctor` while walkie runs, and shows what it printed last. "Copy the result" leaves out what was said and answered.

## Commands

All are `node bridge/bin/walkie.js …`. To write only `walkie …`, run `npm link` once in the `bridge` folder; `npm rm -g walkie-bridge` takes that back.

### Getting started

| Command | |
|---|---|
| `demo` | try it with a simulated watch, without hardware or keys |
| `setup`, `doctor` | the first start, step by step; what is missing and what to do |
| `pair`, `wifi`, `relay` | the sealed link, and using it without the cable |
| `autostart on` | open walkie when you log in, on Windows, a Mac or a Linux desktop |
| `update` | what is new in this checkout's branch, brought in after your yes |

### Every day

| Command | |
|---|---|
| `open` | the page of the walkie that runs, in your browser |
| `status` | what the running bridge is doing, project by project |
| `send "text" [--project x] [--file shot.png] [--wait]` | give Claude a task from a terminal, with what is piped in and up to four files: pictures or text |
| `here` | turn the watch to the project of the folder you are in |
| `checkpoint [name]` | keep how all files of this project are now, to go back to from the watch or the page |
| `sentences [words]` | what you can say to the watch, or only what has to do with those words, such as `walkie sentences port` |
| `help [command]` | the help of one command, or all of it; `walkie log --help` does the same |

### Looking at a project

| Command | |
|---|---|
| `checkup [--staged] [--json]` | the check-up of the folder you are in; `--staged` looks only at what is about to be committed. Ends with 1 when something has to be put right |
| `branch [--files] [--json]` | what this branch has over the main one, which files would clash, a merge left half done, and stashes. Ends with 1 when there are clashes |
| `standup` | what you committed since the last working day, and what is still open |
| `report [--days 7]` | the last days as Markdown: commits, answers, time |

### What was said

| Command | |
|---|---|
| `history [words]` | search what was said; `--save file.md` writes it down, `--follow` goes on showing it as it is said |
| `find <words>` | search the conversations Claude Code keeps for your projects |
| `export <project> [file]` | walkie's conversation in a project as Markdown; the page has a button for it too; with `--html` as one web page |

### From other programs

| Command | |
|---|---|
| `run [--ask] <command>` | runs a command as usual and tells the watch when it is over; with `--ask`, a failure can be handed to Claude from the watch, with the end of what it printed |
| `notify "text"` | say a text on the wrist, from a script |
| `ask "Deploy now?" yes no` | for a script: asks on the wrist, prints the answer, and exits 1 when nobody answers |
| `hooks install [--approvals]` | hear from Claude Code sessions at this PC once you have left it |
| `mcp` | gives another agent the wrist: it can say something there and ask you a question. `claude mcp add wrist -- node <folder>/bridge/bin/walkie.js mcp` |

### Settings, and when something is wrong

| Command | |
|---|---|
| `projects add <folder>` | another project; a running walkie finds it in a few seconds. Its name comes from the folder, in any language |
| `projects new <folder>` | makes the folder, with a README and git, and adds it |
| `rules` | standing answers to requests |
| `rules suggest` | rules worth writing, from what you keep allowing |
| `config` | the settings with no switch on the page: `config --all` lists them, `config set claude.maxSessions 4` changes one, `config unset` takes it back |
| `backup <file>`, `restore <file>` | projects, rules, phrases, reminders and choices; no keys and nothing that was said |
| `restore` | without a file: the backups walkie made by itself, one a day for the last seven days with changes. `restore 2026-12-24` brings one back |
| `log [--last 40] [--follow]` | what connected, what failed and why walkie ended; what was said and answered is not in it |
| `unlock` | opens the key lock when the pattern is forgotten |
| `lost` | the watch is gone: erases it if it can be reached, and revokes its key on this PC in any case |
| `completion powershell` | a script for your profile that has Tab complete these commands; `bash` and `zsh` too |

## Where things are kept

In `%APPDATA%\walkie` on Windows, `~/Library/Application Support/walkie` on a Mac and `~/.config/walkie` on Linux: the speech keys, the pairing key, the history (30 days, plain text), answers not heard yet, missed requests, undecided notes, rules, reminders and phrases. With `history.keepDays` at 0 the history, the unheard answers, the missed requests and the notes stay in memory only. macOS and Linux have not been tried. `autostart` and noticing that you have left the PC are written for them too.
