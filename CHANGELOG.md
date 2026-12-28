# Changelog

## Unreleased (new)

Written on 24 and 25 Dec 2026. The automated tests of the bridge, the relay, the tools and the parts of the firmware that run on a PC pass, and the firmware compiles. Nothing has been tried on an S3 or against the real services, and most of what is new has no test of its own yet.

### On the wrist

- A list from the side key, sorted by subject: projects, phrases, answers, this conversation, code, today, and the watch and the PC. What waits for you is on top, and after a look the side key opens the list where you left it. A list that is too long for one page ends with a row that opens the rest.
- Any row can be named, also when its list is not open: "the third one", "last tests", "open code".
- "What can I say" lists every sentence in twelve short groups. The page, the guide and `walkie sentences` use the same ones.
- Four clock faces, a timer, a stopwatch, reminders that ring without the PC, a 12-hour clock, and a clock that stays on while it charges.
- Three sets of sounds, large letters, three colours for the letters, the other wrist, and softer at night. These settings are in short pages, and can be changed by voice or on the page too.
- Raising the wrist wakes the screen, laying the watch on its face hushes it, and holding the side key does one thing you choose.
- With no PC there it keeps the last five answers and records what you say for later. Below 15% it saves its battery.
- A waveform while you speak, a line for how far Claude's list is, and a new watch that shows what its keys do.

### Requests

- Claude always starts in the mode that asks. Before, it started in the mode of the Claude Code settings, and newer versions of Claude Code start in auto mode, where files were changed and commands run without a question on the watch.
- A change to a file and a command shown in red always come to the watch. Before, an allow list, a hook or a helper agent in the Claude Code settings could let them through without a question.
- Settings that a project brings are left out until you have trusted its folder in a terminal. Before, a hook in a repository you had just cloned could approve commands. The same goes for its skills and commands, wherever in the repository they lie: those can allow commands too.
- "What did I miss" gathers what waits for you in all projects: requests you did not answer, new answers, unsent notes and messages from outside.
- Risky calls are red and take two presses. Long requests come in pages, an edit shows only the lines that change, and usual commands have a line in plain words.
- Before a commit or a push walkie looks for keys and unsolved conflicts in it. A find turns the request red, even where a rule allows commits. The request names the files or the commits that go with it.
- "Why?" tells what Claude said and leaves the request open; "stop, do this instead" does both. "I pressed the wrong key" has Claude ask again after a no, and stops it after a yes.
- A line shows how long a request still waits. It sounds once more after half its time, and one that nobody answered can be asked again.
- Rules with standing answers, `walkie rules suggest` for those worth writing, and "what did I allow today".
- "What is open" lists what reaches in and out, and "lock everything down" closes phones and allow rules.
- A key lock, a number to compare when pairing, and `walkie lost`, which erases and revokes a watch that is gone.

### When something goes wrong

- New answers, missed requests and undecided notes are still there after walkie restarts.
- Work that was cut off because the PC restarted is named after the next start, and Claude goes on with it when you say so.
- An answer that comes while the watch is out of reach is read out when it is back, and not to nobody before that.
- A mistake in `projects.json` or `rules.json`, and a file of walkie's that cannot be read, are told on the watch and not only in the console. With a mistake in the rules every call is asked about, as before.
- When reminders, notes, the history or settings cannot be saved, because the disk is full for one, the watch says so once and the page's checks list it.
- A second walkie shows the page of the one that runs and ends. `pair`, `wifi`, `lost` and `unlock` say when walkie has to be closed first.
- What does not work says so and why: a row of a list, an answer of walkie's own, a missing or refused speech key. Before, it was "I did not catch that" or nothing.
- When the link goes down while you are talking, the watch keeps the whole recording as a note.
- What you say while speech recognition cannot be reached is kept, in memory only, and heard once it can be. You then choose whether it goes to Claude.
- When the folder of a project is gone, everything that looks into it says so and where walkie looked.

### Work for Claude

- Claude's questions as a list to pick from, and choices when it ends with a question of its own.
- Several projects at work at once, with an inbox for the answers of those in the background. Work can be given to another project, to every project, or be made to wait for one.
- Work lined up for later, in steps, that is still there after a restart. Another try when Claude is too busy, and carrying on after a limit resets.
- The model, the thinking, plan first, how much is said, the voice, the spoken language and a colour, for each project.
- After a change the answer offers what comes next: test, fix, commit or push. "Test after every change" does the first by itself. Each still asks for its yes.
- How the tests went, read from the test program's own output, with a warning when some failed and Claude's words do not say so.
- When one command runs for five minutes, the watch offers to wait, stop it or have it run in the background.
- Conversations can be named, branched, compacted and gone back to. A second model can be asked the same, and a copy of the project is there to try something in.
- Claude can be shown the PC's screen or clipboard, after a yes on the watch.

### The project, without asking Claude

- "Did the tests pass" lists the failing ones, to have all or one of them fixed, and "what was done today" lists the projects and their answers.
- "What next" puts what is left into one list, the first step on top: conflicts, failing tests, work to commit or push, what a plan still has, and your notes. `walkie checkup` ends with the first step, too.
- "Project check-up" looks a project over, the most serious first: keys and conflicts, tests, variables, packages, licences, branches, stashes and TODOs.
- "Which branch", "what changed", "what was committed" and "what is not committed" are lists that lead on: to a file, a commit, the comparison with the main branch, or a push by Claude, which still needs your yes.
- "What does this branch change" names the files that would clash. "Which files are in conflict" also finds a merge left half done, "any stashes" what was put away, and "which branches can go" what is merged.
- "Is my env complete", "is my Node version right", "are my packages up to date", "what licences do they have", "what changed since the last release", "how big is this project", "any TODOs".
- Any of these can name the project: "what changed in blog". From another project walkie asks whether to go there first.
- "Find login in the code" and "where is total defined".
- Checkpoints keep how all files are, and one brings them back together. What the last answer changed can be taken back.
- Issues, pull requests and checks on GitHub: read one, hand it to Claude, or have a failure looked into. A word when the checks are done.
- The project's scripts, commands and documents, to run, to read or to have read out.

### This PC

- "What is on port 3000", "which servers are running", "call me when port 3000 is up", and "open port 3000 on my phone", which shows a QR code.
- "Open GitHub", "open the PR", "open the changed files" and "lock the PC".
- "Continue on the PC" opens a terminal that goes on from the watch's conversation, and the watch can pick up one from the desktop app.
- The PC stays awake while Claude works, and walkie says once when a laptop runs low meanwhile.
- News and requests from Claude Code sessions at the PC, through its hooks or the `walkie-wrist` plugin. `walkie mcp` lets another agent say or ask something on the wrist, and nothing more.
- An icon in the Windows taskbar, with the projects and an hour of quiet in its menu, and autostart on Windows, macOS and Linux.

### The day

- "Keep this answer" stars it. "What is lined up", "my notes" and "my starred answers" open those lists by voice, and all that is lined up can be dropped at once.
- "Thanks" is answered by walkie, and no longer starts a turn of Claude.
- "Call me when they are all done": one call for every project that is at work.
- "Who changed login.js": the last change of one file, and its commits.
- An answer with numbered points: "read the second point", or list them on the watch and have Claude do the one you press.
- About 240 more everyday ways to say what walkie can do are understood at once, without a model: "which project am I in", "I didn't catch that", "when does my limit reset", "let me know when it is finished", "my notes". "Which model are you using" is answered too.
- "Also call shop the store" gives a project another name by voice.
- The demo keeps its own list of projects. Before, a project added or renamed on the demo's page was written to your own `projects.json`.
- Claude's own name is put right when speech recognition writes "cloud" or 克劳德, and only where someone is asked to do something.
- Work for later can name another project: "have blog run the tests tomorrow at 9 am".
- Reminders for a day: "next Monday at nine", "January 5", "the 3rd", "tonight at midnight". Before, the day was not understood and the reminder was set for today or tomorrow.
- "What did I teach you" lists your own sayings and words, to use one or to forget it.
- "Did I commit any secrets" looks for keys in what is not committed and in the commits that are not pushed.
- "What is allowed automatically" names the allow rules in use, and "pause the rules" stops them. "Keep the PC awake" does that by voice and from the watch's list.
- "Do not disturb", "the screen goes off too soon", "how do I pair the watch" and "can I use it outside" are answered or done by walkie.
- "Put the changes back" undoes an undo by voice; before, that was only in the menu and on the page.
- "Never mind" is no longer a message to Claude. When Claude is at work, walkie asks whether to stop it.
- "Copy the command" and "copy the code" put only that part of the last answer on the PC's clipboard, and "the code in the answer" shows it on the watch.
- "How do I run this" and "how do I run the tests" name the command of the project. Rust, Go and Python projects have scripts to pick from now, so running the tests after every change works for them, too.
- "Line 40 of login.js" shows the line that an error names, with those around it, and opens the file there on the PC.
- "What did I refuse" names only what was refused, and "what was the last request" says that one. "Is there anything to approve", "which file are you editing" and "how long has it been" are answered at once.
- Sentences written in Traditional characters, as speech recognition sometimes does, are understood like those in Simplified.
- "Um, stop", "Claude, what changed" and "can you tell me what time it is" are understood as what they are, at a request and at a question too.
- Newcomers can ask where their data is, what is uploaded, and what to do when the watch is lost.
- "I am going out" tells whether walkie will work out there: the watch's charge, the relay, and whether the PC may go to sleep. "I am back" puts that right again and says what waits for you.
- Eight answers of walkie's that only the watch showed ("say that again", "the previous answer", "read the README", a new voice) now show on the page when it asked.
- "How is the PC doing" also tells how long the PC has been on.
- "What's the plan" tells how far Claude is with its list, and shows it.
- "What commands did you run", "which files did you read" and "did you delete anything" are answered from the record of Claude's latest turn.
- "Five more minutes" adds to the running timer, and "what's on tomorrow" reads that day's reminders.
- "What is not committed" no longer calls a project committed that it could not look at, and says when a branch follows none on the remote.
- "The watch is too dark" and "my watch is upside down" change the setting.
- "No sound" finds out why walkie is silent and puts it right. "How many days until Christmas" is counted without Claude.
- "How many commits this week" and "what did we commit last month". The last commit is told with how long ago it was, and whether all of it is pushed.
- An issue or a pull request can be opened by its number, and there are lists of the reviews asked of you and the issues assigned to you.
- "What version is it" and "which packages do we use" are answered from the project's own files.
- With a list open you can say "go back", "never mind", or part of a row's name.
- "What time is it" or "louder" while a request is up no longer refuses it.
- "Say that again" repeats an open question, or reads out what a request wants to do; it no longer counts as an answer.
- Claude's questions understand "the last one", "the one you recommend", "B", "the first two" and part of a name; an answer with more in it, or with a "not", goes to Claude as it was said.
- "That's wrong" stops Claude while it works and asks what is wrong. "Wait" at a request is no refusal: it says how long there is left. A spoken "yes" neither allows nor refuses: it points to the key.
- Walkie answers what a newcomer asks: whether it hears you, how to add a project, set up Wi-Fi or approve, what is recorded and what it costs. "Switch walkie to English" changes its language.
- Quiet hours, the time of the morning brief and the voice that reads can be set by voice.
- "Show me login.js" opens a card for one file: its text, commits, an explanation, and opening it on the PC. "Take a note" asks what to note.
- "Snooze" brings the reminder that just rang once more, and "is walkie OK" runs the checks of `walkie doctor` from the watch.
- "Set an alarm for seven": an alarm rings until you press a key, in quiet hours too. "Stop reading" is for this answer only.
- "What is this project" answers from its README.
- "How do the keys work" lists what the two keys do on each screen.
- "Always allow this" is told where such a rule is made, on the PC only; said at a request it is neither a yes nor a no.
- "Good night" keeps walkie quiet until the morning and tells what is still open.
- "Mute, then run the tests": several things in one sentence.
- "Switch to site and run the tests" does both, the second in the new project. English questions with a project in the middle ("what did site change") are understood.
- "Is it safe?" at a request is a question and no refusal, and "why?" also says what a known command does.
- "What can I say about reminders" lists only the sentences about reminders.
- "Remember the word Kubernetes" teaches walkie a word by voice.
- "Note that down" keeps the gist of the last answer as a note, and a reminder about "this" says what this was.
- "Take a 5 minute break" sets a timer.
- "Is there anything new on the remote" fetches and lists the commits that others pushed, on the watch and on the page.
- The project overview says since when and by how many people it was written, and "which tests failed", "node version" and "what scripts are there" are understood.
- "How is the signal" tells how the watch is connected, in words and not only in dBm, and "connect my phone" shows the code.
- "Walkie version" tells the firmware and the running time.
- "What did you hear" reads your last sentence back.
- "Why did it stop" tells an error, a stop and an unanswered request apart, and offers to go on. The lists of projects on the watch and the page show it too.
- "How full is the context" says the figure that the page shows, and offers to compact it from 60% on.
- Ports can be said in Chinese numerals (三千端口), and "is anyone on port 8080" is understood.
- "What changed in login.js" shows the open changes of one file.
- "Did we talk about login before" looks in the history first, and goes to Claude when nothing is there. "My old conversations" opens the list.
- "Volume to 3", "volume to max" and "what is the volume" work, and "do not disturb me today" keeps it quiet until midnight.
- A request that is refused with "stop" ends the work too. Before, only that one step was refused.
- "Take the docs out of the queue" drops one thing that is lined up, and it can be put back.
- "How long is left on the timer" is answered, and "switch to the store" finds the project called store.
- "Have blog start a new conversation" offers to go there and do it, since Claude there cannot. "Switch project" opens the list of them.
- "Stop blog" and "stop everything" stop work in other projects. Before, the word "stop" was handed to them as a new task.
- "Your answers are too long" and "switch to English" change how it speaks from then on.
- "When is the standup reminder" answers with that one, and "is the watch connected" opens its status.
- "Delete the note about milk" throws a note away. Before, that went to Claude, which looked for files to delete.
- A reminder that was dropped by voice can be put back with one press, or by saying "put it back".
- A reminder can move: "move the reminder to send the report to next Tuesday", "postpone the reminder by half an hour", or from the list on the watch and the page. The reminders of one day can be asked for.
- Reminders that come back every day, week, month or few hours, notes, and quiet hours, also by "I am in a meeting".
- Two lists of what is still to come: "For Claude" has the work that waits and the work with a time of its own, "For me" has reminders and notes.
- "What is on today", by itself at a set time if you like, "what do I say at standup", "what did we do yesterday", "what did we do last month", "how much did last week cost", "how many lines today", and the week as a report.
- A sum for the day, and when the subscription's limits would run out at the pace of late.
- "Why did that take so long" says where the time of the last answer went.
- A diary: one Markdown file a day in a folder of yours.
- Sums, hexadecimal, Unix times, without Claude.

### Listening and speaking

- The fixed sentences, also in polite forms, need no model. "No, I said ..." puts right what was misheard, and the page learns the word.
- Your own words, how a word is read, short sayings for longer sentences, phrases with a blank, and a sentence saved as a phrase.
- Long answers in parts, with "keep reading", "skip this part" and "back one part". The watch shows the part that is being read.
- Reading faster or slower at the same pitch, the computer's own voice when no online one can speak, and a speech server of your own.
- The last answer to the phone, to a note, to the clipboard, or its link as a QR code. "Dictate: ..." puts your words on the PC's clipboard.

### The page

- The tabs have the names of the watch's list: Talk, Projects, Code, Today, with Past and Settings. Long ones begin with links to their parts.
- Walkie's own sentences are buttons in Code and Today, are found with Ctrl+K, which takes a whole sentence too and searches what was said before, and are offered when you type one. Their lists can be gone through there as well.
- Typing with files, pictures, `@` for a file and `/` for a command, a draft for each project, and "edit and send again".
- Answers with tables, code in colour, nested lists and diffs, and the files they name one click away, in the page or in VS Code.
- Changes with comments on their lines, sent to Claude together; pictures before and after; each commit's diff; the history of a file and who changed a line.
- What Claude does, step by step, with the time of each; a plan as it was written; the day as a line of time; the last 14 days as columns.
- Search in what was said and in old conversations, answers to keep, and a conversation as Markdown or one web page.
- A board for a second screen, with missed requests and unsent notes on it, a picture of the watch's screen, and keys for all of it on "?".
- A phone in the same network, through a link with a secret. It never answers a request, types only when you allow it, and has no buttons and no sentences for what belongs to the PC.

### In a terminal

- `walkie help` lists the commands by what they are for, and `walkie help <command>` has the details. A mistyped one is answered with the nearest.
- `setup`, `doctor`, `projects`, `config`, `autostart`, `update`, `backup` and `restore`, with a backup every day.
- `send`, `status`, `open`, `here`, `checkpoint`, `sentences`, `history`, `find`, `export` and `report`.
- `checkup`, with `--staged` for a Git pre-commit hook that keeps keys out, `branch` and `standup`.
- `run`, `notify` and `ask`, for scripts, and your own programs started when something happens.
- `walkie log` shows what connected and what failed, also when walkie has no window. `completion` completes all of these.
- The name of a project can be in any language, and comes from its folder: "切到我的网站".
- The help of every command, and what `rules`, `pair`, `wifi`, `relay`, `lost` and `unlock` say, in Chinese too.
- The demo runs right after the download, with nothing to install. walkie itself says when `npm install` was forgotten or Node is too old.
- `walkie.cmd` also opens on a PC without PowerShell 7 or Windows Terminal.

### Around it

- A demo with a simulated watch and the real page, also in a browser alone (`site/`). Its clock faces, letters, sounds and light follow the settings as on the real one. It can be spoken to, says what to press, and "Show me" walks through an approval.
- A VS Code extension (`editors/vscode`): ask about a selection, have a file's problems fixed, and see when something waits on your wrist.
- A relay of your own can be told which rooms to serve, limits what one connection may send, and logs its counters.
- The guide sorted by subject, [recipes](docs/recipes.md), [when something does not work](docs/troubleshooting.md), and [how it is built](docs/architecture.md).
- Chinese and English everywhere, and folders for macOS and Linux.
