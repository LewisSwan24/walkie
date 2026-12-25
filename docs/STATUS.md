# Status

What has been checked, where, and what has not. Written on 19 Dec 2026 from the design spec's §10
(`docs/superpowers/specs/2026-09-29-walkie-design.md`), the plans and the history of the working repo this public
copy comes from. A line here says only what those record; nothing was re-run on the device to write it.

## Checked on every pull request (CI)

`.github/workflows/test.yml` runs on Windows with Node 24:

| Suite | What it covers |
|---|---|
| bridge (`node --test`) | the USB link and its framing, the sealed link and pairing, speech and intent with a stubbed `fetch`, the session manager against a stand-in for `claude`, the turn, the approvals queue, the PC handoff and the conversation page |
| tools | the flashing helpers (partitions, otadata, write-flash arguments), the relay's certificate roots, gate L's logic with a local relay, `guard.py` with PlatformIO's own Python |
| relay | the relay server and its command, and the bytes a device sends it |
| firmware host tests | `firmware/lib/proto` and `firmware/lib/ui` built with g++ on the PC: frames, COBS, CRC, ADPCM, HKDF and seal vectors, key gestures, paging, the state machine |
| firmware build | `pio run -e sticks3`, no upload |

None of these touch an S3, a microphone, a speech provider or a deployed relay.

## Checked on the real S3 (recorded in the spec, 1 to 2 Oct 2026)

- **A whole turn.** A recorded utterance fed to the S3 as its mic went through OpenAI and the real `claude`; the reply was spoken on the S3, 13 s after the key came up. With OpenAI refused and a stand-in for `claude`, the Gemini fallback gave the transcript and the reply was spoken.
- **The screens and keys** (`tools/gate-h.mjs`, gate H): 11 scenes, all held, with nobody touching the device. It found two faults, both fixed.
- **Speech at wrist distance.** 11 of 12 takes came back as what was said; the miss returned nothing from OpenAI and was heard right by Gemini.
- **Loudness.** The makeup gain and the speaker setting were judged by ear on the S3; the speaker's output was not measured.
- **Approvals, stop, resume and `/compact`** against the real `claude` (through `walkie-dev claude`, 1 Oct 2026).

## Written but not recorded as run

[docs/hardware-acceptance.zh-CN.md](hardware-acceptance.zh-CN.md) is what is left for a person at the S3, in Simplified Chinese. Its first part is one script, `tools/hw-usb.mjs`: it builds `main` and a branch, asks before each flash, runs the USB checks on both, saves the evidence and can put the previous firmware back. The script has run only against a stand-in S3.

- **Gate P5** (`tools/gate-p5.mjs`): pairing, the sealed link and ADPCM on the S3. Committed as "written, not run" on 3 Oct 2026; no result is recorded since.
- **Gate L** (`tools/gate-l.mjs`): a stand-in S3 and a PC through a relay. Every scene held against a relay on localhost, with the full 75 s of silence (22 Dec 2026); it has not run against a deployed one, so the certificate check has not either.
- **Gates M and N** (README of the working repo): a whole turn over Wi-Fi, moving between USB and Wi-Fi mid-session, another network, and the standby battery cost. They need the S3, a network and a relay; no result is recorded. The PC's half of the move, USB to a localhost relay and back in one conversation, is tested with stand-ins (`bridge/test/move.test.js`).
- **The PC handoff on the watch** (「接上电脑」) and **the conversation page** in a browser: tested on the PC with stand-ins only. The page is also drawn in headless Chrome (`bridge/test/web/page-browser.test.js`); its copy button is not clicked there.
- **An empty transcript from OpenAI now gets one try on Gemini** (spec §10), the case of the one speech miss above. Tested with stand-ins only; neither provider has been called with it.
- **The classifier prompt as worded now.** Stage 0 measured it when it called the person "he"; the wording that says "they" has not been run against OpenAI or Gemini.

- **Everything under "Unreleased" in [the changelog](../CHANGELOG.md).** Written on 24 and 25 Dec 2026. The automated tests pass (25 Dec 2026), but most of these additions have no test of their own, and none has run on the S3. The answers to Claude's questions, the hooks, `--effort` and plan mode follow Claude Code's documentation and have not been tried with it.

## Known problems

- **Frames lost on the link.** About one frame in a thousand of about 1 KB arrives damaged from the S3 to the PC, cause not found. Key presses, approvals and their answers, screens, commands and the end of a reply are now numbered and sent again until they are confirmed (protocol/frames.md, "Messages that must arrive"): with one frame in fifty lost, 500 of them arrived exactly once and the slowest took about 0.2 s, against a stand-in S3. **This needs the new firmware, which has not run on the S3**; with older firmware a lost key or approval answer still leaves the bridge waiting until the 55 s deny. A take whose last frame is lost still ends, and a lost CREDIT is made up for by the next one. Not covered: a reply frame lost on the way to the S3, which is a 20 ms gap and makes the playback window smaller until the next HELLO. PC to S3, a burst lost frames until the recording was paced (four frames, then 5 ms).
- **The USB TX interrupt can drop the tail of a frame** just after the PC opens the port. A fix (a copy of the core's `HWCDC.cpp` that keeps what the FIFO had no room for) exists in the working repo and has not run on the S3, so it is not here yet.
- **Traditional Chinese** replies show as boxes on the S3: the font holds simplified characters only. A fix that falls back to a traditional font exists in the working repo and has not run on the S3.
- **Tests that fail now and then**, not fixed yet:
  - `bridge/test/claude/manager-real.test.js`, "stop kills the process in the middle of a long tool…": failed once in CI (Windows runner) with the session id `null`. Making the first `claude` exit at once fails it the same way, so the first process most likely died before it answered; locally it has not failed in 8 rounds of two full suites at once. The test now checks that the first turn was answered and, when it was not, says the failure and notice events and the exit code.
  - `bridge/test/main.test.js`, "a denial with a spoken reason gives the reason to the approvals…": timed out once (20 s) locally, with two full suites running at once. Under load again it timed out 1 run in 30, waiting for the approval to reach the S3, then not in 80 runs. A claude that exits before asking gives the same timeout, so this is likely the same first-process failure as above. The wait now says what the S3 showed and what the bridge printed.

## Limits by design

From `docs/superpowers/specs/2026-10-03-walkie-stage3-outside-design.md` §7:

- The relay is on `fly.dev`; networks that block it cannot reach it.
- A device in the wrong hands exposes the pairing key and the saved Wi-Fi passwords to somebody who can read its flash. The key lock keeps others from using it, `walkie lost` erases it when it can be reached, and re-pairing or `walkie lost` revokes the key either way.
- Moving between USB and Wi-Fi abandons the turn in progress, and one PC pairs with one device.
