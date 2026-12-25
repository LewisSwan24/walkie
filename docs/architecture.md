# How Walkie is built

For somebody who wants to read the code or add to it. What it does is in [the guide](guide.md); the bytes on the wire are in
[`protocol/frames.md`](../protocol/frames.md); how a relay is run is in [relay.md](relay.md).

## One turn

```text
front key down   S3 records 16 kHz audio and sends it in frames       firmware/src/audio.cpp, usblink.cpp
key up           the take is whole: words are made of it              bridge/src/turn/turn.js, speech/speech.js
                 OpenAI first, Gemini when that fails or hears nothing
"confirm"        the words stand on the watch; the side key drops them
what is it?      a fixed sentence is known here without a model       intent/phrases.js, script.js
                 anything else is sorted by a small model             intent/prompts.js
for Walkie       done on the PC, Claude is not asked                  turn/turn.js (OWN)
for Claude       a line of stream-json to the project's process       claude/manager.js, claude/process.js
a tool call      Claude Code asks an MCP server that is the bridge    perm/server.js -> perm/decide.js
                 a commit or a push is looked through for keys        git/preflight.js
                 a rule of theirs answers, or the watch is asked      perm/rules.js, perm/approvals.js
the answer       its <voice> line is spoken, the rest can be read     claude/voice.js, turn/readout.js
```

## The parts

| Where | What it is responsible for |
|---|---|
| `firmware/lib/proto` | frames, checksums, audio codec, sealing, pairing, the relay's WebSocket. Portable C++, also built on the PC |
| `firmware/lib/ui` | everything the watch decides: gestures, which screen is on, lists, settings, clock, timers. Portable C++ too |
| `firmware/src` | what needs the hardware: display, codec chip, Wi-Fi, flash |
| `bridge/src/link` | the PC's end of the link: USB or relay, frames, resending, sealed sessions |
| `bridge/src/speech`, `audio` | speech to text and back, with a fallback for each step |
| `bridge/src/intent` | what a sentence is: the fixed sentences, the prompt for the others, and the list behind "what can I say" |
| `bridge/src/turn` | one file for each thing a sentence can start: reminders, queue, second opinion and so on. `turn.js` joins them |
| `bridge/src/claude` | one Claude Code process per project: start, resume, fork, stop, and the events it prints |
| `bridge/src/perm` | permission requests, from the MCP server to the verdict |
| `bridge/src/ui`, `device` | the lists on the watch, and its state as the PC knows it |
| `bridge/src/web` | the page at 127.0.0.1, and the second door for phones |
| `bridge/src/git`, `handoff`, `history` | changes and undo, the conversations Claude Code keeps, and what was said |
| `bridge/src/desktop` | what reaches into this PC: the screenshot, the clipboard, its ports, the tray |
| `bridge/src/commands`, `bin/walkie.js` | the words after `walkie` in a terminal. `commands/overview.js` sorts them for `walkie help` |
| `bridge/src/demo`, `site/` | the simulated watch, on the PC and in a browser alone |
| `editors/vscode/` | the extension for VS Code: it uses the same local door as `walkie send` and can answer nothing |
| `relay/` | a pipe between two WebSockets that cannot read what goes through |

The bridge has one dependency, `serialport`, and no build step. `main.js` is the only file that knows all the parts: each part is a
`create…()` function that is handed what it needs, so any of them can be run alone with stand-ins.

## Rules the code keeps

- **No answer is a no.** A request that nobody answers in 55 seconds is denied. So is one that is open when the bridge ends, or whose
  connection drops, or that the bridge cannot show.
- **Only a key on the watch says yes.** The page shows a request in full and has no way to answer it, on the PC and on a phone alike.
  Speaking is not a yes either: during a request the front key's hold gives a reason for a no, or asks why.
- **An allow rule never covers a risky call.** `perm/risk.js` only adds care: it can make a request take two presses, never fewer. Rules
  are written at the PC, not on the watch and not on the page.
- **The link trusts nothing it cannot open.** After pairing, every frame but the greeting is sealed with a key that only the watch and
  this PC hold, with a counter, so that an old frame is worth nothing. The relay sees sealed frames and the id of a room.
- **What leaves the PC is known.** What they say and what is read aloud goes to the speech provider, tasks go to Claude Code, and a line goes to the phone
  address if one is set. The page loads nothing from elsewhere.
- **A half-written file is never left behind.** Settings are written beside the old file and then put in its place.

## What is kept, and where

All of it is in one folder of the PC (`config/home.js`): `%APPDATA%\walkie` on Windows. The projects are the exception, in
`bridge/projects.json` or where `WALKIE_PROJECTS` points.

| File | What it holds | With `history.keepDays` 0 |
|---|---|---|
| `keys.env`, `pair.key`, `relay.txt` | the speech keys, the pairing key, the relay's host | kept |
| `config.json`, `state.json` | settings, and what was chosen while walkie ran: the project, its conversation, the switches | kept |
| `rules.json`, `phrases.json`, `sayings.json`, `words.json`, `talk-names.json` | what they wrote or taught it | kept |
| `reminders.json`, `memos.json`, `queue.json` | what they asked it to hold on to | kept |
| `history.jsonl` | what was said and answered | not written |
| `unread.json`, `missed.json`, `notes.json` | what waits for them: answers, requests, notes | in memory only |
| `at-work.json` | which projects Claude was at work in and since when, in case walkie is cut off; none of the words | kept |
| `copies.json`, `copies/` | copies of a project to try something in | kept |
| `backups/`, `bridge.log`, `run.json` | a backup a day, the log, and how the commands reach a walkie that runs | kept |

A file that cannot be read is copied to `<name>.damaged` before anything is written over it, and a save that fails is told on the watch
(`config/damaged.js`). `rules.json` is stricter: with a mistake in it no rule counts, and everything is asked.

## Adding a sentence

1. Give the intent a name in `INTENTS` in `intent/intent.js`.
2. Put the ways to say it in `intent/phrases.js`, in both languages. Those need no model. If it carries words of its own ("cancel the
   reminder to drink"), write a small function that reads them and returns null for anything else, as `turn/unremind.js` does.
3. Describe it in a line of `intent/prompts.js`, for the ways nobody thought of, and say what is *not* meant by it.
4. Do the work in `OWN` in `turn/turn.js`, best in a file of its own. `announce(voice, screen)` says and shows the result. Return true
   when the screen has been taken care of.
5. Add it to `NOT_AN_ANSWER` if it may be said while Claude's own question is open.
6. Put it in its group in `intent/examples.js`. The watch's "what can I say", the page's list and buttons, Ctrl+K and `walkie sentences`
   are all drawn from there, and the tables in the guide follow the same groups. A group holds eleven rows at most, because one key goes
   down it.

## One way to each thing

- **On the watch** a row belongs under its subject in `ui/pages.js`: Code, Today, or Walkie and PC. A row that says something runs the
  sentence of the same name with `say()`, so the two never differ. After a row that only shows something the side key brings the list back.
- **By voice** any row of a list that has just been open can be named, and any sentence can be said without the list.
- **On the page** the tabs have the names of the watch's rows. `asks()` draws a group's sentences as buttons, and the rows of a list that a
  sentence brought can be pressed there too, except where the watch alone may choose: a row with `wrist` is left out, and a phone can pick only from a
  list that a phone has asked for.
- **In a terminal** `walkie help` has the commands by what they are for.

## Adding something to the watch

A new list needs nothing from the firmware: a page is a function that returns rows (`ui/menu.js`), as many as there are: what does not fit is put behind a last row. A new setting of the watch itself goes on one of
the pages in `firmware/lib/ui/src/ui/settings.cpp`, gets a number there and in `SETTINGS` in `link/messages.js`, and its words in
`device/watch-settings.js`, which is where the voice and the simulated watch take them from. What the watch has to know by itself
takes a frame type or a command in `protocol/frames.md`, `firmware/lib/proto` and `bridge/src/link/messages.js`. An older watch ignores what
it does not know, so the PC asks which version answers before it offers the feature.

## Checking

The commands are in [`.github/workflows/test.yml`](../.github/workflows/test.yml), and [STATUS.md](STATUS.md) says what has been seen on
a real S3 and what has not. `walkie demo` runs the whole bridge with a simulated watch and needs no keys.
