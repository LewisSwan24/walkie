<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/hero-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/hero-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-dark.webp"><img src=".github/images/hero-light.webp" width="880" alt="Walkie. Talk to Claude Code on the PC from a watch on your wrist. Hold a key on an M5StickS3 and speak. The request runs in a real Claude Code session, a short answer is spoken back, and each tool Claude wants to use waits for a yes or no on the watch. Front key held: talk, then let go to send. Front key short: allow the tool. Side key short: deny it."></picture>

<a href="https://github.com/LewisSwan24/walkie/wiki"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/images/btn-wiki-dark.webp"><img src=".github/images/btn-wiki-light.webp" height="44" alt="Read the wiki"></picture></a> <a href="README.zh-CN.md"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/images/btn-lang-dark.webp"><img src=".github/images/btn-lang-light.webp" height="44" alt="中文"></picture></a>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/turn-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/turn-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/turn-dark.webp"><img src=".github/images/turn-light.webp" width="880" alt="One turn: hold the front key and speak; the words show on the watch for a second and the side key cancels them; Claude Code runs the request in the project you picked; a sentence or two is spoken on the watch and the full answer is on the PC. Speech goes to OpenAI first, and to Gemini when OpenAI fails."></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/commands-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/commands-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/commands-dark.webp"><img src=".github/images/commands-light.webp" width="880" alt="Said to Walkie, not to Claude. Every sentence is classified first, and six never reach Claude: stop, continue, compact, new session, switch project and status."></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/parts-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/parts-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/parts-dark.webp"><img src=".github/images/parts-light.webp" width="880" alt="Three parts. The firmware on the M5StickS3, in its second app slot, with On The Beat in the first. The bridge, a Node program on the PC that handles speech, runs one Claude Code process per project and queues approvals. The relay, a small Node server on Fly.io that passes sealed frames and keeps nothing."></picture>

<picture><source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset=".github/images/sealed-phone-dark.webp"><source media="(max-width: 767px)" srcset=".github/images/sealed-phone-light.webp"><source media="(prefers-color-scheme: dark)" srcset=".github/images/sealed-dark.webp"><img src=".github/images/sealed-light.webp" width="880" alt="The sealed link. After pairing, every frame but HELLO and PAIR is AES-256-GCM under a key only the watch and this PC hold. Pairing is accepted on the watch with the front key. The relay cannot open the frames. An unanswered approval is denied after 55 seconds."></picture>

## Run it

You need Node 24, Claude Code logged in on the PC, an M5StickS3, and keys for OpenAI and Gemini. List your projects in `bridge/projects.json` (copy `bridge/projects.example.json`; `WALKIE_PROJECTS` can name a file elsewhere), then:

```bash
npm --prefix bridge install
node tools/flash.mjs
node bridge/bin/walkie.js
```

`flash.mjs` builds the firmware, writes it to the S3's second app slot and boots it. `walkie.js` is the bridge: it starts Claude Code in the active project and waits for the S3 on USB. Hold the front key to talk and let go to send. On Windows, `walkie.cmd` opens the bridge in Windows Terminal and keeps the window after it stops.

The S3 also runs on-the-beat. on-the-beat keeps app0 and walkie lives in app1, so never run
`pio test` for this firmware against the S3. `pio run -t upload` is routed to `tools/flash.mjs`, and `-t erase` /
`-t uploadfs` are refused by `firmware/guard.py`; use `tools/flash.mjs` and `tools/boot.mjs` for everything that
touches the S3.

The wiki has everything else: [what you need](https://github.com/LewisSwan24/walkie/wiki/Setting-up), [the commands](https://github.com/LewisSwan24/walkie/wiki/Commands), [pairing](https://github.com/LewisSwan24/walkie/wiki/Pairing) and [using it away from the cable](https://github.com/LewisSwan24/walkie/wiki/Away-from-the-cable). What has been checked on the device and what has not is in [`docs/STATUS.md`](docs/STATUS.md); the design and the plans it was built from are in `docs/superpowers/`.

## Pick up a PC conversation

Say 「接上电脑」 (or 「接着电脑上的对话」) on the watch to carry on the newest conversation of the active project from the Claude desktop app's Code tab. The watch works in a copy (`--fork-session`), so the Code tab's own session is never written to. It refuses while that conversation is still answering, and it does not find Code tab sessions that run in a git worktree.

While the bridge runs, `http://127.0.0.1:8787/` shows the watch's conversation live (the console prints the real address; `"web": { "port": 9000 }` in `bridge/config.json` moves it). Back at the PC, press 「复制交接记录」 on that page and paste the result into the Code tab session: it holds what was said on the watch since the pickup and the files Claude changed.

## Where things are

| Folder | What it holds |
|---|---|
| `protocol/` | the USB wire format (`frames.md`), its Python reference and the shared test vectors |
| `firmware/` | the S3 firmware (PlatformIO). `lib/proto` (frames and payloads) and `lib/ui` (key gestures, key scripts, text paging, the state machine) are portable C++ that `host/run.mjs` also builds and tests on the PC; `src/` holds what needs the hardware: the USB link, audio, the screen |
| `bridge/` | the PC side (Node 24): `src/link` is the USB link; `src/speech` talks to OpenAI and Gemini; `src/intent` and `src/config` decide what was said and read the settings; `src/claude` runs Claude Code, one process per project, resumed, stopped and switched, and `src/perm` is the permission endpoint it asks and the queue of approvals waiting for the wrist; `src/turn` takes a recording through speech and Claude and back (approvals, replies, the take that is a reason for a deny), `src/handoff` finds the Code tab's newest conversation and writes the handoff transcript, `src/web` is the live page of the watch's conversation, `src/ui` decides what the S3 shows, `src/console.js` is the log and `src/main.js` wires it all together; `bin/walkie.js` is the bridge itself, `bin/walkie-dev.js` and `src/dev` are developer commands |
| `tools/` | writing walkie into app1, choosing which app the S3 boots, and `gate-h.mjs`, the check of the screens and keys on the S3, and `gate-p5.mjs`, the check of pairing, the sealed link and ADPCM on it; `hw-usb.mjs` compares two builds on the S3 over USB, asking before each flash; `link-check.mjs` holds the two checks of the link that it adds |

## License

MIT, see [`LICENSE`](LICENSE).

One file is not MIT: `firmware/src/HWCDC.cpp` is a changed copy of `cores/esp32/HWCDC.cpp` from Espressif's Arduino core for ESP32, version 2.0.17. It keeps Espressif's Apache 2.0 license, whose text is in [`LICENSES/Apache-2.0.txt`](LICENSES/Apache-2.0.txt), and its header says what was changed.
