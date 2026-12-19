# Walkie: handing a conversation between the PC and the watch (design)

- Date: 2026-10-04
- Status: design approved in conversation, section by section; awaiting written review
- Builds on: `2026-09-29-walkie-design.md` (§6.3 state, the Claude session manager, intents). Bridge only: no firmware change, no re-flash.
- Scope: two features the user asked for together. (A) The watch picks up the conversation the user was having in the Claude desktop app's Code tab, and hands it back. (B) A page on the PC shows the watch's conversation live.

## 1. Goal

The user works with Claude in the Code tab of the Claude desktop app, gets up, and carries on the same piece of work from the watch by voice; back at the desk, they carry on in the Code tab with Claude knowing what was said and done on the watch. While the watch is in use, the PC can show that conversation as it happens.

Success: after a round trip (Code tab, then watch, then Code tab), asking the Code tab session "what did we do on the watch?" gets a correct answer, and nothing the user said on either side is silently lost.

## 2. What was measured before designing

Three experiments on 4 Oct 2026, with throwaway Code tab sessions in the walkie folder and `claude -p --resume <id>` from an environment without `CLAUDE*`/`ANTHROPIC*` variables standing in for the watch (it is what walkie runs):

| Experiment | Result |
|---|---|
| `--resume` a Code tab session from the CLI | Same session id, entries appended to the same `.jsonl` file; the resumed Claude knows the earlier turns |
| Code tab after that, app left running | It **displays** the added turn, but its live process does not know it: the next desktop turn's `parentUuid` is the last desktop entry, so the conversation forks silently (sessions cb2c6aa1 and 122dc792) |
| Code tab after a full app restart | Reloads from the file: shows the added turn and knows it |
| Code tab after switching to another session and back | Does **not** reload; forks again |
| A session created by the CLI (`claude -p`, no resume) | Does **not** appear in the Code tab's sidebar (session 3fa13fe5) |

So writing into a Code tab session that the app holds open loses the watch's turns from the model's view unless the user fully restarts the app, and a separate CLI session cannot be opened from the Code tab.

## 3. Decisions made in design

| Decision | Choice | Reason |
|---|---|---|
| How the watch continues a Code tab conversation | `claude --resume <desktop id> --fork-session`: a copy with a new id; the Code tab's file is never written | Never forks the Code tab session, needs no app restart (§2) |
| Same session, user restarts the app on return | Rejected | A forgotten restart forks silently; walkie could only warn afterwards |
| How the Code tab learns what happened on the watch | A handoff transcript the user copies from the page and pastes into the Code tab session | Works with the app as it is; the user decides when |
| Transcript content | Verbatim turns (what was said, Claude's replies) and the files Claude changed | No extra API cost, nothing left out; an LLM summary was offered and declined |
| Trigger for picking up | Voice command only (「接上电脑」 and similar) | Matches 「切换到…」 and 「新对话」; an automatic prompt on the watch was offered and declined |
| Where the live view is | A page served by the bridge on `127.0.0.1` | Readable formatting, and the copy button lives there; printing into the bridge's terminal was offered and declined |
| Source of the live view | The watch's current session `.jsonl`, tailed | The fullest record, independent of the manager's internals, survives a bridge restart |

## 4. Design

### 4.1 Picking up (`pick_up`)

1. A new intent `pick_up` joins `INTENTS` (`bridge/src/intent/intent.js`), the classifier prompt (`intent/prompts.js`) and the fixed phrase table (`intent/phrases.js`), so the common phrasings need no OpenAI call: 接上电脑, 接上电脑的对话, 接着电脑上的, 接着电脑上的对话, 接电脑上的对话. As with the other commands, only an utterance that is wholly the command is `pick_up`; 「帮我接上电脑的数据库」 is work for Claude (`to_claude`).
2. `bridge/src/handoff/find.js` maps the active project's folder to its Claude Code project directory, `~/.claude/projects/<name>`, where `<name>` is the absolute path with every character that is not an ASCII letter or digit replaced by `-` (`C:\Users\you\Documents\walkie` → `C--Users-you-Documents-walkie`). It returns the newest `.jsonl` there (by modification time) whose entries carry `"entrypoint":"claude-desktop"`, with whether that session is **settled**: its last `user` or `assistant` entry is an assistant message whose content has no `tool_use` (a finished reply).
3. The manager gains `pickUp(project)`. It ends the watch's current process for that project, as switching projects does, and spawns one with `--resume <desktop id> --fork-session` added to the usual arguments (`claudeArgs` takes a `fork` flag). The new id arrives in the `init` event and is stored as the project's session as today, so later turns resume the fork.
4. The state file (`%APPDATA%\walkie\state.json`, `config/state.js`) keeps, per project, `handoff: { from: <desktop id>, session: <fork id>, since: <ISO time of the pickup> }`. A new pickup replaces it; `new_session` on that project clears it.
5. The watch says 「接上了电脑上的对话」 and its screen shows the start of the last reply in that conversation, so the user sees which one it took.

Not supported: a Code tab session that runs in a git worktree (its records live under the worktree's path, not the project's).

### 4.2 Handing back: the transcript

`bridge/src/handoff/transcript.js` reads the fork's `.jsonl` (the project's current session file) and keeps the `user` and `assistant` entries whose `timestamp` is at or after `handoff.since`. Output, plain text:

```
在手表上接着聊了 <n> 轮（<since, local time> 起）：

你：<what was said>
Claude：<reply text, with its <voice>…</voice> line removed>
…

改过的文件：
- <path>
```

User entries are the text sent to Claude; tool results and attachments are left out. Changed files are the distinct `file_path` inputs of `Edit`, `Write`, `MultiEdit` and `NotebookEdit` tool calls in that range. A line that is not JSON is skipped. Nothing is truncated.

### 4.3 The live page

`bridge/src/web/server.js`, Node's `http` module, no new dependency, listening on `127.0.0.1` only. It starts with the bridge and stops with it. The port is `config.web.port` (default 8787) and, if that is taken, any free port; the bridge prints the address.

| Route | Returns |
|---|---|
| `GET /` | The page: one static HTML file (`bridge/src/web/page.html`), no build step |
| `GET /events` | Server-sent events, one per record: `said` (user text), `reply` (assistant text), `tool` (tool name and its main input: a path, a command), `done` (that tool call's result arrived), `session` (the file being followed changed), `waiting` (no file yet) |
| `GET /handoff` | The transcript of §4.2 as `text/plain`, or 404 with the reason when there is none |

The server follows the active project's current session file: it reads it from the start, then appends what is added (`fs.watch`, with a 1 s poll as the fallback Windows needs). When the active project or its session changes (switch, `new_session`, `pick_up`), it emits `session` and follows the new file. A reconnecting page gets the whole file again, so nothing is missed or shown twice.

The page shows the conversation as chat bubbles and the tool call still running, and a 「复制交接记录」 button that fetches `/handoff` and puts it on the clipboard. The button is disabled, with the reason as its label, when there is no pickup for this project or nothing was said after it.

Security: any request whose `Host` header is not `127.0.0.1:<port>` or `localhost:<port>` gets 403, so a web page in the user's browser cannot read the conversation through DNS rebinding. The server only reads files.

## 5. Errors and edge cases

| Case | Behaviour |
|---|---|
| No Code tab session for the project | The watch says 「电脑上没有这个项目的对话」; the watch's session is unchanged |
| The newest one is not settled (Claude still answering there) | The watch says 「电脑那边还在忙，等它说完再接」; nothing changes |
| The fork fails (file gone, `--fork-session` error) | The existing "session cannot be resumed" path: say so, and keep the watch's previous session; never a silent empty session |
| Picking up the same desktop session again | Forks again; `handoff` points at the new fork; old forks stay where they are |
| `pick_up` while a turn is running | As a project switch: the running turn is stopped first |
| Transcript with no pickup, or nothing after it | `/handoff` 404 with the reason; the button shows it |
| Port taken | Next free port; the printed address is the real one |
| Session file not there yet | `waiting` until it appears |
| The bridge stops | The page shows 「walkie 没在运行」 when its event stream drops |

Never: writing to, renaming or deleting any Code tab session file; a control on the page that sends anything to Claude.

A tool call waiting for the watch's approval looks, in the session file, like any call without a result yet (approvals go through walkie's permission tool, which writes nothing there), so the page shows it as running; telling the two apart is left out.

## 6. Tests

Failing test first for each behaviour, then the code; a mutation check per module.

- `handoff/find.js` (temp directories with fixture `.jsonl` files): the path-to-directory rule; only `claude-desktop` sessions; the newest wins; settled versus not (a trailing user entry, a trailing `tool_use`).
- Intents: each fixed phrasing gives `pick_up`; a request for work containing 接上 or 电脑 stays `to_claude`.
- Manager `pickUp` (the existing fake process): the spawn arguments contain `--resume <id> --fork-session`; the fork id from `init` is stored; `handoff` is saved; the three failures of §5 each leave the session unchanged and say the right thing.
- `handoff/transcript.js`: only entries at or after `since`; `<voice>` removed; changed files listed once each; a bad line skipped; the empty cases.
- `web/server.js` (random port): 403 on a foreign `Host`; `/handoff` content and its 404; a line appended to the file arrives on `/events`; a session change emits `session` and follows the new file.

Live checks, each only with the user's yes:

1. Before the transcript code is written: fork a throwaway Code tab session once with `--fork-session` and confirm that the original file is unchanged, the fork has a new id, and the copied entries keep their original `timestamp` values (§4.2 depends on it). If any of these fails, the pickup point is marked another way (for example the fork's line count at pickup) before going on.
2. The whole loop: a few turns in the Code tab; 「接上电脑」 on the watch; one or two turns on the watch while the page shows them live; copy the transcript and paste it into the Code tab session; ask there what happened on the watch.

Both cost Claude quota and the second also OpenAI speech; about one or two US dollars together.

## 7. Limits

- The Code tab session itself never shows the watch's turns; the transcript stands in for them.
- Worktree sessions are not found (§4.1).
- The fork copies the whole conversation; a very long Code tab session makes a long first watch turn and costs accordingly.
- The page is read-only and local to this PC.
