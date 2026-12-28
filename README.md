<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/hero-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/hero-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-dark.webp"><img src=".github/images/hero-light.webp" width="880" alt="Walkie. Talk to Claude Code on the PC from a watch on your wrist. Hold a key on an M5StickS3 and speak. The request runs in a real Claude Code session, a short answer is spoken back, and each tool Claude wants to use waits for a yes or no on the watch. Front key held: talk, then let go to send. Front key short: allow the tool. Side key short: deny it."></picture>

<a href="https://github.com/LewisSwan24/walkie/wiki"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/images/btn-wiki-dark.webp"><img src=".github/images/btn-wiki-light.webp" height="44" alt="Read the wiki"></picture></a> <a href="README.zh-CN.md"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/images/btn-lang-dark.webp"><img src=".github/images/btn-lang-light.webp" height="44" alt="中文"></picture></a>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/turn-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/turn-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/turn-dark.webp"><img src=".github/images/turn-light.webp" width="880" alt="One turn: hold the front key and speak; the words show on the watch for a second and the side key cancels them; Claude Code runs the request in the project you picked; a sentence or two is spoken on the watch and the full answer is on the PC. Speech goes to OpenAI first, and to Gemini when OpenAI fails."></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/commands-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/commands-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/commands-dark.webp"><img src=".github/images/commands-light.webp" width="880" alt="Said to Walkie, not to Claude. Every sentence is classified first, and six never reach Claude: stop, continue, compact, new session, switch project and status."></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/parts-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/parts-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/parts-dark.webp"><img src=".github/images/parts-light.webp" width="880" alt="Three parts. The firmware on the M5StickS3, in its second app slot, with On The Beat in the first. The bridge, a Node program on the PC that handles speech, runs one Claude Code process per project and queues approvals. The relay, a small Node server on Fly.io that passes sealed frames and keeps nothing."></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/sealed-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/sealed-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/sealed-dark.webp"><img src=".github/images/sealed-light.webp" width="880" alt="The sealed link. After pairing, every frame but HELLO and PAIR is AES-256-GCM under a key only the watch and this PC hold. Pairing is accepted on the watch with the front key. The relay cannot open the frames. An unanswered approval is denied after 55 seconds."></picture>

## Try it without the watch

```bash
node bridge/bin/walkie.js demo --lang en
```

A page opens with a simulated watch. The program on the PC is the real one, the watch is drawn in the browser, and its Claude is a few written scenes, so it needs Node 24 or newer and nothing else: no install, no S3, no keys and no Claude login. Ctrl+C ends it and deletes its temporary files.

## Run it

You need Node 24, Claude Code logged in on the PC, an M5StickS3, PlatformIO to build its firmware, and a key for OpenAI or Gemini (with both, one steps in for the other). Then:

```bash
npm --prefix bridge install
node tools/flash.mjs
node bridge/bin/walkie.js setup
node bridge/bin/walkie.js
```

`flash.mjs` builds the firmware, writes it to the S3's second app slot and boots it; an S3 straight from the shop needs [one step before that](docs/troubleshooting.md). `setup` asks for the keys and your projects and offers to pair, one thing at a time. `walkie.js` is the bridge: it starts Claude Code in the active project and waits for the S3 on USB. Hold the front key to talk and let go to send. `npm link` in `bridge` makes `walkie` a command of its own. On Windows, `walkie.cmd` opens the bridge in Windows Terminal and keeps the window after it stops.

The S3 also runs on-the-beat. on-the-beat keeps app0 and walkie lives in app1, so never run
`pio test` for this firmware against the S3. `pio run -t upload` is routed to `tools/flash.mjs`, and `-t erase` /
`-t uploadfs` are refused by `firmware/guard.py`; use `tools/flash.mjs` and `tools/boot.mjs` for everything that
touches the S3.

The wiki has everything else: [what you need](https://github.com/LewisSwan24/walkie/wiki/Setting-up), [the commands](https://github.com/LewisSwan24/walkie/wiki/Commands), [pairing](https://github.com/LewisSwan24/walkie/wiki/Pairing) and [using it away from the cable](https://github.com/LewisSwan24/walkie/wiki/Away-from-the-cable). What has been checked on the device and what has not is in [`docs/STATUS.md`](docs/STATUS.md); the design and the plans it was built from are in `docs/superpowers/`.

## Beyond one turn

Press the side key on the clock and a list opens: your projects, phrases you often use, the last answers, this conversation, the code, today, and the watch and PC themselves. The side key moves down, the front key picks, and holding the side key goes back.

- **Several projects at once.** Switching leaves the project you came from at work. Its answer waits for you with a sound and a line under the clock. `claude.maxSessions` in `bridge/config.json` says how many may run (3).
- **History.** What you said and what Claude answered is kept on the PC for 30 days, to search on the page or read again on the watch.
- **On your phone.** The page has a switch that opens it to phones in the same network, through a link that holds a secret. A phone never answers a request, and types only when you allow that too.
- **Approval rules.** `walkie rules` keeps standing answers, by tool, command and folder. Without one, everything is asked on the wrist, except an ordinary command on your own Claude Code allow list. Allow rules start switched off.
- **Claude Code at the PC.** After `walkie hooks install`, the watch tells you when a session in the desktop app or a terminal is done, once you have left the PC. With `--approvals` you can answer its requests from the wrist as well.
- **Taking it back.** See what the last answer changed, and undo it from the wrist. "Make a checkpoint" before a big change keeps every file as it is, to come back to.
- **A look before a commit.** When Claude asks to commit, walkie looks for keys and unsolved conflicts first. A find turns the request red, even where a rule allows commits.
- **What needs no Claude.** "Find login in the code", "any TODOs", "which branch", "how is my PR", "what is on port 3000", "did you delete anything" and "what do I say at standup" are answered by walkie itself, and "project check-up" looks a project over.
- **Beside your editor.** An extension for VS Code sends a selection or a problem to Claude and shows when something waits on your wrist. A file that an answer names opens on the page, and from there in the editor.
- **Tests and what comes next.** Hear whether the tests passed, have them run after every change, and commit or push from a short list. "What next" puts what is left in order, the first step on top. Each still needs your yes.
- **The rest of the day.** Reminders that come back, notes, what is on today, the checks on GitHub, and a report of the week in Markdown.
- **With the PC away.** "I am going out" says whether the watch will reach the PC from there, and can keep the PC awake until you are back. The watch still shows Claude's last answers, rings for your next reminders, counts down or up, and keeps a voice note for later. The bridge can send a line to your phone when something waits and the watch is out of reach.
- **What you say is kept.** When the link drops in the middle of a sentence, or speech recognition cannot be reached, your words wait and you decide later whether they go to Claude. Work that a restart cut off is named afterwards, and "what did I miss" lists all that waits.
- **No manual needed.** "What can I say" lists it all on the watch, any row of a list can be named aloud, and Ctrl+K finds everything on the page.
- **Show it something.** "Look at my screen, what is this error" sends one picture of the screen, after a yes on the watch.
- **Chinese or English.** Change it on the watch or on the page.

The keys, the things you can say, the page and the commands are in [the guide](docs/guide.md). [How it is built](docs/architecture.md) is for reading the code. [Recipes](docs/recipes.md) has small things to put together with its commands. [When something does not work](docs/troubleshooting.md) goes through what you may see. `walkie setup` asks for everything the first start needs, one thing at a time, and `walkie doctor` says what is missing.

## Pick up a PC conversation

Say 「接上电脑」 (or 「接着电脑上的对话」) on the watch to carry on the newest conversation of the active project from the Claude desktop app's Code tab. The watch works in a copy (`--fork-session`), so the Code tab's own session is never written to. It refuses while that conversation is still answering, and it does not find Code tab sessions that run in a git worktree.

While the bridge runs, `http://127.0.0.1:8787/` shows the watch's conversation live (the console prints the real address; `"web": { "port": 9000 }` in `bridge/config.json` moves it). Back at the PC, press 「复制交接记录」 on that page and paste the result into the Code tab session: it holds what was said on the watch since the pickup and the files Claude changed.

## Where things are

| Folder | What it holds |
|---|---|
| `protocol/` | the USB wire format (`frames.md`), its Python reference and the shared test vectors |
| `firmware/` | the S3 firmware (PlatformIO). `lib/proto` (frames and payloads) and `lib/ui` (key gestures, key scripts, text paging, the state machine) are portable C++ that `host/run.mjs` also builds and tests on the PC; `src/` holds what needs the hardware: the USB link, audio, the screen |
| `bridge/` | the PC side (Node 24): `src/link` is the USB link; `src/speech` talks to OpenAI and Gemini; `src/intent` and `src/config` decide what was said and read the settings; `src/claude` runs Claude Code, one process per project, resumed, stopped and switched, and `src/perm` is the permission endpoint it asks and the queue of approvals waiting for the wrist; `src/turn` takes a recording through speech and Claude and back (approvals, replies, the take that is a reason for a deny), `src/handoff` finds the Code tab's newest conversation and writes the handoff transcript, `src/web` is the live page of the watch's conversation, `src/ui` decides what the S3 shows, `src/console.js` is the log and `src/main.js` wires it all together; `bin/walkie.js` is the bridge itself, `bin/walkie-dev.js` and `src/dev` are developer commands |
| `editors/vscode/` | the extension for VS Code, plain JavaScript with nothing to build |
| `site/` | the demo that runs in a browser alone |
| `tools/` | writing walkie into app1, choosing which app the S3 boots, and `gate-h.mjs`, the check of the screens and keys on the S3, and `gate-p5.mjs`, the check of pairing, the sealed link and ADPCM on it; `hw-usb.mjs` compares two builds on the S3 over USB, asking before each flash |

## License

MIT, see [`LICENSE`](LICENSE).
