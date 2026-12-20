# Walkie PC Handoff Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The watch picks up the conversation the user was having in the Claude desktop app's Code tab (a fork, by voice), and a page on the PC shows the watch's conversation live, with a button that copies a handoff transcript to paste back into the Code tab.

**Architecture:** A new `pick_up` intent reaches the session manager, which finds the newest settled Code tab session for the active project (`handoff/find.js`) and starts claude with `--resume <id> --fork-session`; the fork's id from `init` becomes the project's session and a `handoff` record goes into the state file. `handoff/transcript.js` turns the fork's `.jsonl` after the pickup into plain text. `web/server.js` (Node `http`, `127.0.0.1` only) tails the active session file and streams it to `page.html` as server-sent events, and serves the transcript.

**Tech Stack:** Node 22+ ESM, `node:test`, `node:http`, `node:fs`. No new dependency.

**Spec:** `docs/superpowers/specs/2026-10-04-walkie-pc-handoff-design.md`

## Global Constraints

- Bridge only: no firmware change, no re-flash, nothing on COM8.
- No new npm dependency; `node:http`, `node:fs` and the existing modules only.
- The page server listens on `127.0.0.1` only. A request whose `Host` header is not `127.0.0.1:<port>` or `localhost:<port>` gets 403.
- Never write to, rename or delete any file under `~/.claude/projects`. The page has no control that sends anything to Claude.
- The watch says: 「接上了电脑上的对话。」, 「电脑上没有这个项目的对话。」, 「电脑那边还在忙，等它说完再接。」 (the spec's words, with the full stop every other line in `SAY` has).
- Fixed phrases: 接上电脑, 接上电脑的对话, 接着电脑上的, 接着电脑上的对话, 接电脑上的对话. Only a whole utterance counts; 「帮我接上电脑的数据库」 stays `to_claude`.
- Transcript format, verbatim: first line `在手表上接着聊了 <n> 轮（<HH:MM> 起）：`, a blank line, then `你：…` and `Claude：…` lines (the `<voice>…</voice>` part removed), then, when there are any, a blank line, `改过的文件：` and `- <path>` lines. Nothing truncated.
- The page's button reads 「复制交接记录」; when the event stream drops the page shows 「walkie 没在运行」.
- `config.web.port` defaults to 8787; a taken port falls back to any free one, and the console prints the real address.
- Commits: by explicit path only, message from a file (`git commit -F <file>`), no amend, no push, never a `-n` token anywhere in the command (a hook blocks it). End every message with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Live checks (Task 0 and Task 8) run only after the user's fresh yes through AskUserQuestion. The real `claude` runs only from an environment without `CLAUDE*`/`ANTHROPIC*` variables. Never start the walkie bridge for a check; never read `%APPDATA%\walkie\pair.key` or touch `keys.env`.
- Tests: from `bridge/`, `npm test` for the suite, `node --test <file>` for one file. Comments follow the surrounding code: English, saying why.

## Review Focus

1. **A Code tab session that ends in a local command or an interrupt.** They ran `/model` or pressed Esc and walked away; picking up should work, not say 「电脑那边还在忙」 forever. Local-command echoes are not turns; an interrupt marker counts as settled (tests in Task 2).
2. **A line half-written when the page reads it.** Claude Code appends a line in pieces; the page must wait for the rest, not drop or garble it (test in Task 6).
3. **Two pages open at once, or a page that reconnects.** Each gets the whole conversation once, nothing twice (test in Task 6).
4. **A project folder with non-ASCII characters** (a Chinese folder name). The directory rule replaces each such character with `-` like Claude Code does (test in Task 2).
5. **The bridge stops while the page is open.** The stream must end, so the page can say 「walkie 没在运行」, and closing must not hang on the open stream (test in Task 6).

---

## File Structure

| File | Responsibility |
|---|---|
| `bridge/src/intent/intent.js` (modify) | `pick_up` joins `INTENTS` |
| `bridge/src/intent/phrases.js` (modify) | the fixed phrasings of `pick_up` |
| `bridge/src/intent/prompts.js` (modify) | the intent list comes from `INTENTS`; a `pick_up` example |
| `bridge/src/handoff/entries.js` (create) | parsing a session `.jsonl`: entries, text, tool calls, which entries are turns |
| `bridge/src/handoff/find.js` (create) | the Claude Code project directory of a folder; the newest Code tab session and whether it is settled |
| `bridge/src/claude/process.js` (modify) | `claudeArgs` takes `fork` |
| `bridge/src/config/state.js` (modify) | the per-project `handoff` record |
| `bridge/src/claude/manager.js` (modify) | `pickUp`, the pending fork, fork failure, `new_session` clearing the handoff |
| `bridge/src/turn/turn.js` (modify) | a result may carry its own `screen` text |
| `bridge/src/handoff/transcript.js` (create) | the handoff transcript |
| `bridge/src/web/events.js` (create) | one session entry → the page's events |
| `bridge/src/web/server.js` (create) | the HTTP server: page, `/events`, `/handoff`, Host check, tailing |
| `bridge/src/web/page.html` (create) | the live page |
| `bridge/src/config/config.js` (modify) | `web.port` |
| `bridge/src/main.js` (modify) | wiring the server to the manager and the store |
| `README.md` (modify) | how to use it |

---

### Task 0: Live check 1 — what `--fork-session` does to the files

The transcript (Task 5) keeps the fork's entries whose `timestamp` is at or after the pickup. That only works if the entries the fork copies keep their original timestamps. This task finds out before that code is written. It also records whether copied entries keep `"entrypoint":"claude-desktop"`, which `find.js` (Task 2) is built to survive either way.

**Files:** none in the repo. Results go into the ledger.

- [ ] **Step 1: Ask the user**

AskUserQuestion, in Chinese: this check runs the real `claude` once (about US$0.3 of their quota), needs them to open a throwaway Code tab session in the walkie folder, and never starts the bridge. Options: 「现在测」 / 「先不测」. On 「先不测」, stop the plan here: Task 5 depends on the answer.

- [ ] **Step 2: The user makes a Code tab session**

Ask them to open a new Code tab session in `C:\Users\you\Documents\walkie`, send 「记住暗号：橙色。只回答“记住了”。」 and wait for the reply. Then find it: the newest `.jsonl` in `~/.claude/projects/C--Users-you-Documents-walkie/` whose last line has `"entrypoint":"claude-desktop"` and which is not this session's own file.

```bash
cd ~/.claude/projects/C--Users-you-Documents-walkie && ls -t *.jsonl | head -5
```

Record its id as `ID`, then:

```bash
cd ~/.claude/projects/C--Users-you-Documents-walkie && sha256sum "$ID.jsonl" && wc -l "$ID.jsonl"
```

- [ ] **Step 3: Fork it once from a clean environment**

```bash
cd /c/Users/you/Documents/walkie && U=$(env | cut -d= -f1 | grep -E '^(CLAUDE|ANTHROPIC)' | sed 's/^/-u /' | tr '\n' ' '); env $U claude -p --model claude-opus-5-5 --resume "$ID" --fork-session --output-format json "暗号是什么？只回答暗号。" < /dev/null > "$SCRATCH/fork-out.json"
```

(`$SCRATCH` is the session's scratchpad directory.) Expected: JSON with `"result"` containing 橙色 and a `"session_id"` different from `ID`.

- [ ] **Step 4: Compare the two files**

Write `$SCRATCH/check-fork.mjs`:

```js
// node check-fork.mjs <original.jsonl> <fork.jsonl>: which entries the fork copied, and what it kept of them.
import { readFileSync } from 'node:fs';
const read = (f) => readFileSync(f, 'utf8').split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
const [a, b] = process.argv.slice(2).map(read);
const byUuid = new Map(a.filter((e) => e.uuid).map((e) => [e.uuid, e]));
let sameTime = 0, newTime = 0, notInOriginal = 0;
const entrypoints = new Set(), sessionIds = new Set();
for (const e of b) {
  const o = e.uuid && byUuid.get(e.uuid);
  if (!o) { notInOriginal++; continue; }
  if (o.timestamp === e.timestamp) sameTime++; else newTime++;
  entrypoints.add(e.entrypoint); sessionIds.add(e.sessionId);
}
console.log({ original: a.length, fork: b.length, sameTime, newTime, notInOriginal, entrypoints: [...entrypoints], sessionIds: [...sessionIds] });
console.log('first timestamps, original:', a.slice(0, 4).map((e) => e.timestamp), 'fork:', b.slice(0, 4).map((e) => e.timestamp));
```

Run it with the original file and `<fork id>.jsonl`, and run `sha256sum "$ID.jsonl"` again.

Expected, for the plan to go on as written: the hash is unchanged; the fork id differs; copied entries keep their timestamps (`sameTime > 0` and `newTime` 0, or, if the uuids were rewritten so that `notInOriginal` is everything, the first timestamps of both files match).

- [ ] **Step 5: Ledger the result, and rule if it failed**

Write one ledger line with the numbers, the copied entries' `entrypoints` and `sessionIds`, and the verdict.

If the original changed or the fork kept the same id: stop and tell the user; the spec's §3 decision does not hold.

If only the timestamps were rewritten: record `Ruling: pickup point by count` and change the later tasks this way. The handoff record gains `copied`, the number of `conversation()` entries in the desktop file at the pickup (Task 4's `pickUp` reads it through `find.js`, which returns it as `turns`). `buildTranscript(entries, since)` becomes `buildTranscript(entries, { skip })`, which drops the first `skip` conversation entries instead of comparing times, and the header's time comes from the handoff's `since`. Each task's tests change to match.

---

### Task 1: The `pick_up` intent

**Files:**
- Modify: `bridge/src/intent/intent.js:5`
- Modify: `bridge/src/intent/phrases.js:6-12`
- Modify: `bridge/src/intent/prompts.js`
- Test: `bridge/test/intent/intent.test.js`, `bridge/test/intent/prompts.test.js`

**Interfaces:**
- Produces: `INTENTS` ending in `'pick_up'`; `fixedPhrase(text, projects)` → `{ intent: 'pick_up', project: null, text: '' }` for the phrasings; `validateAnswer` accepts `pick_up`.

- [ ] **Step 1: Write the failing tests**

In `test/intent/intent.test.js`, change line 13 to:

```js
  assert.deepEqual(INTENTS, ['to_claude', 'stop', 'continue', 'compact', 'new_session', 'switch_project', 'status', 'pick_up']);
```

and add at the end:

```js
test('picking up the PC conversation is a fixed phrase, and a request that mentions the PC is not', () => {
  for (const say of ['接上电脑', '接上电脑的对话', '接着电脑上的', '接着电脑上的对话', '接电脑上的对话', '接上电脑吧。', ' 接上电脑的对话！']) {
    assert.deepEqual(fixedPhrase(say, projects), { intent: 'pick_up', project: null, text: '' }, say);
  }
  for (const say of ['帮我接上电脑的数据库', '电脑上的对话导出一下', '接上显示器', '接着做']) {
    assert.notEqual(fixedPhrase(say, projects)?.intent, 'pick_up', say);
  }
});

test('a model may answer pick_up, and it carries no project and no text', () => {
  assert.deepEqual(validateAnswer({ intent: 'pick_up', project: 'walkie', text: '接上电脑' }, { projects, transcript: '接上电脑' }), { intent: 'pick_up', project: null, text: '' });
});
```

In `test/intent/prompts.test.js`, change the line asserting the intent list to:

```js
  assert.ok(p.includes('intent is one of: to_claude, stop, continue, compact, new_session, switch_project, status, pick_up.'));
```

and add:

```js
test('both prompts list every intent and say what pick_up is', () => {
  const classify = classifyPrompt({ projects });
  const hear = hearPrompt({ projects });
  for (const p of [classify, hear]) assert.ok(p.includes('switch_project, status, pick_up'), p);
  assert.ok(classify.includes('pick_up: carry on the conversation they were having with Claude on the PC'));
  assert.ok(hear.includes('接上电脑 -> pick_up'));
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd bridge && node --test test/intent/intent.test.js test/intent/prompts.test.js`
Expected: FAIL — the INTENTS list, the fixed phrases (got `null`), `validateAnswer` (got `null`), and both prompt tests.

- [ ] **Step 3: Implement**

`src/intent/intent.js` line 5:

```js
export const INTENTS = ['to_claude', 'stop', 'continue', 'compact', 'new_session', 'switch_project', 'status', 'pick_up'];
```

`src/intent/phrases.js`, add to `PHRASES` after `status`:

```js
  pick_up: ['接上电脑', '接上电脑的对话', '接着电脑上的', '接着电脑上的对话', '接电脑上的对话', '接上电脑上的对话'],
```

`src/intent/prompts.js`: add `import { INTENTS } from './intent.js';` under the existing import, then in `classifyPrompt` replace the line `intent is one of: to_claude, stop, continue, compact, new_session, switch_project, status.` with:

```js
intent is one of: ${INTENTS.join(', ')}.
pick_up: carry on the conversation they were having with Claude on the PC (接上电脑, 接着电脑上的对话).
```

and in `hearPrompt` replace `intent is one of: to_claude, stop, continue, compact, new_session, switch_project, status.` with `intent is one of: ${INTENTS.join(', ')}.`, and append ` 接上电脑 -> pick_up.` to the end of its `Examples:` line (after `继续 -> continue.`).

- [ ] **Step 4: Check nothing else lists the intents by hand**

Run: `cd bridge && git grep -n "switch_project', 'status'\|switch_project, status" -- src`
Expected: only `src/intent/intent.js`. Any other hit gets `pick_up` too, with a ledger ruling.

- [ ] **Step 5: Run the tests**

Run: `cd bridge && node --test test/intent/intent.test.js test/intent/prompts.test.js`
Expected: PASS. Then `npm test`: 0 failures. (The classification-set test keeps passing: none of its utterances is a `pick_up` phrasing.)

- [ ] **Step 6: Mutation check**

Delete `'接着电脑上的'` from `PHRASES.pick_up`; the fixed-phrase test must fail. Restore it.

- [ ] **Step 7: Commit**

```bash
cd /c/Users/you/Documents/walkie && git add bridge/src/intent/intent.js bridge/src/intent/phrases.js bridge/src/intent/prompts.js bridge/test/intent/intent.test.js bridge/test/intent/prompts.test.js && git commit -F "$SCRATCH/msg.txt"
```

with `msg.txt`: `PC handoff task 1: the pick_up intent, its fixed phrases, and prompts that list the intents from INTENTS` plus the trailer.

---

### Task 2: Finding the Code tab session (`entries.js`, `find.js`)

**Files:**
- Create: `bridge/src/handoff/entries.js`
- Create: `bridge/src/handoff/find.js`
- Test: `bridge/test/handoff/find.test.js`

**Interfaces:**
- Produces (`entries.js`): `parseEntries(text) → object[]`; `textOf(content) → string`; `toolUses(content) → {type:'tool_use', id, name, input}[]`; `isTurn(entry) → boolean`; `conversation(entries) → entries.filter(isTurn)`.
- Produces (`find.js`): `DESKTOP = 'claude-desktop'`; `projectDir(folder, home = os.homedir()) → string`; `latestDesktopSession(dir, { exclude = [] }) → { id, file, settled, lastReply } | null`.

One deliberate refinement of spec §4.1: a session counts as the Code tab's when its **last** turn carries `entrypoint: "claude-desktop"`, not when any entry does. A fork made by the watch may copy the desktop entries with their entrypoint (Task 0 records whether it does), and a desktop session the CLI resumed has the CLI's turns last; neither is a conversation to pick up.

- [ ] **Step 1: Write the failing tests**

`test/handoff/find.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { conversation, parseEntries, textOf } from '../../src/handoff/entries.js';
import { latestDesktopSession, projectDir } from '../../src/handoff/find.js';

const A = '11111111-2222-4333-8444-555555555555';
const B = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const C = '99999999-8888-4777-8666-555555555555';

const user = (content, extra = {}) => ({ type: 'user', entrypoint: 'claude-desktop', timestamp: '2026-10-04T08:00:00.000Z', message: { role: 'user', content }, ...extra });
const claude = (content, extra = {}) => ({ type: 'assistant', entrypoint: 'claude-desktop', timestamp: '2026-10-04T08:00:05.000Z', message: { role: 'assistant', content }, ...extra });
const text = (t) => [{ type: 'text', text: t }];
const toolUse = (name, input) => [{ type: 'tool_use', id: 'toolu_1', name, input }];

function folder(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'walkie-find-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  let age = 0;
  // Writes a session file; each later call is newer.
  const write = (id, entries, raw = '') => {
    const file = path.join(dir, `${id}.jsonl`);
    writeFileSync(file, entries.map((e) => JSON.stringify(e)).join('\n') + '\n' + raw);
    const at = new Date(Date.UTC(2026, 9, 4, 8, 0, age++));
    utimesSync(file, at, at);
    return file;
  };
  return { dir, write };
}

test('the project directory is the folder with every character that is not an ASCII letter or digit made a dash', () => {
  assert.equal(projectDir('C:\\Users\\you\\Documents\\walkie', 'C:\\home'), path.join('C:\\home', '.claude', 'projects', 'C--Users-you-Documents-walkie'));
  assert.equal(projectDir('D:\\代码\\my_app.v2', 'C:\\home'), path.join('C:\\home', '.claude', 'projects', 'D-----my-app-v2'));
});

test('the newest session the Code tab wrote last is the one, and a finished reply makes it settled', (t) => {
  const { dir, write } = folder(t);
  write(A, [user('旧的'), claude(text('旧回复'))]);
  const file = write(B, [user('跑一下测试'), claude(text('测试都过了。\n\n<voice>测试都过了。</voice>'))]);
  write(C, [user('手表说的', { entrypoint: 'sdk-cli' }), claude(text('好'), { entrypoint: 'sdk-cli' })]); // newest, but the CLI's
  assert.deepEqual(latestDesktopSession(dir), { id: B, file, settled: true, lastReply: '测试都过了。' });
});

test('a session whose last turn is not a finished reply is not settled', (t) => {
  for (const last of [user('还在问'), claude(toolUse('Bash', { command: 'npm test' })), user([{ type: 'tool_result', tool_use_id: 'toolu_1', content: 'ok' }]), claude([{ type: 'thinking', thinking: '…' }])]) {
    const { dir, write } = folder(t);
    write(A, [user('跑一下'), claude(text('好的')), last]);
    const found = latestDesktopSession(dir);
    assert.equal(found.settled, false, JSON.stringify(last));
    assert.equal(found.lastReply, '好的');
  }
});

test('a local command or an interrupt after the reply does not make the session busy', (t) => {
  const { dir, write } = folder(t);
  write(A, [
    user('跑一下'),
    claude(text('跑完了。')),
    user('<command-name>/model</command-name>\n<command-message>model</command-message>'),
    user('<local-command-stdout>Set model to opus</local-command-stdout>'),
  ]);
  assert.equal(latestDesktopSession(dir).settled, true);
  const { dir: other, write: writeOther } = folder(t);
  writeOther(B, [user('跑一下'), claude(toolUse('Bash', { command: 'npm test' })), user(text('[Request interrupted by user for tool use]'))]);
  assert.deepEqual([latestDesktopSession(other).settled, latestDesktopSession(other).lastReply], [true, '']);
});

test('subagent, meta and system entries are not turns, and a line that is not JSON is skipped', (t) => {
  const { dir, write } = folder(t);
  write(A, [user('跑一下'), claude(text('完成。')), claude(toolUse('Bash', {}), { isSidechain: true }), user('caveat', { isMeta: true }), { type: 'system', subtype: 'x' }], '{"type":"assistant", cut off');
  assert.equal(latestDesktopSession(dir).settled, true);
  assert.deepEqual(parseEntries('{"a":1}\nnot json\n[1]\n\n{"b":2}'), [{ a: 1 }, { b: 2 }]);
  assert.equal(textOf([{ type: 'text', text: 'a' }, { type: 'tool_use' }, { type: 'text', text: 'b' }]), 'a\nb');
  assert.equal(conversation([user('x'), { type: 'summary' }]).length, 1);
});

test('the watch\'s own sessions can be left out, and a file not named like a session id is never taken', (t) => {
  const { dir, write } = folder(t);
  write(A, [user('电脑上'), claude(text('电脑上的回复'))]);
  write(B, [user('复制来的'), claude(text('复制来的回复'))]); // a fork that copied desktop entries
  write('--resume', [user('x'), claude(text('y'))]);
  assert.equal(latestDesktopSession(dir, { exclude: [B] }).id, A);
});

test('no directory, or no Code tab session in it, finds nothing', (t) => {
  const { dir, write } = folder(t);
  assert.equal(latestDesktopSession(path.join(dir, 'missing')), null);
  write(A, [user('x', { entrypoint: 'sdk-cli' }), claude(text('y'), { entrypoint: 'sdk-cli' })]);
  write(B, []);
  assert.equal(latestDesktopSession(dir), null);
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd bridge && node --test test/handoff/find.test.js`
Expected: FAIL with `Cannot find module '…/src/handoff/entries.js'`.

- [ ] **Step 3: Implement `entries.js`**

```js
// The lines of a Claude Code session file (~/.claude/projects/<dir>/<id>.jsonl), as far as walkie needs them: what was said,
// what Claude answered, and what it did. Read only: nothing here writes a session file.

// Every line that is a JSON object. A line that is not (a last line still being written, a blank) is skipped.
export function parseEntries(text) {
  const out = [];
  for (const line of String(text).split('\n')) {
    if (!line.trim()) continue;
    try {
      const value = JSON.parse(line);
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) out.push(value);
    } catch {
      // skipped
    }
  }
  return out;
}

// The text parts of a message's content (a string, or a list of parts), joined by line breaks; '' when there are none.
export function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((p) => p?.type === 'text' && typeof p.text === 'string').map((p) => p.text).join('\n');
}

export function toolUses(content) {
  return Array.isArray(content) ? content.filter((p) => p?.type === 'tool_use' && typeof p.name === 'string') : [];
}

// What Claude Code writes around a local command such as /model: neither something said to Claude nor a reply.
const LOCAL_COMMAND = /^\s*<(?:command-name|command-message|command-args|local-command-stdout|local-command-stderr|local-command-caveat)>/;

// A user or assistant entry of the main conversation: not a subagent's (sidechain), not one Claude Code adds for itself
// (meta), not the echo of a local command.
export function isTurn(entry) {
  if (entry?.type !== 'user' && entry?.type !== 'assistant') return false;
  if (entry.isSidechain || entry.isMeta) return false;
  return !(entry.type === 'user' && LOCAL_COMMAND.test(textOf(entry.message?.content)));
}

export const conversation = (entries) => entries.filter(isTurn);
```

- [ ] **Step 4: Implement `find.js`**

```js
// Which Code tab conversation the watch picks up (spec 4.1 of 2026-10-04-walkie-pc-handoff-design.md): the newest session file
// in the project's Claude Code directory whose last turn the desktop app wrote. Read only.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { extractVoice } from '../claude/voice.js';
import { SESSION_ID } from '../config/state.js';
import { conversation, parseEntries, textOf, toolUses } from './entries.js';

export const DESKTOP = 'claude-desktop';
const LAST_REPLY_CHARS = 120; // the screen shows the start of it, so that they see which conversation was taken
const INTERRUPTED = /^\[Request interrupted by user/;

// Claude Code keeps a folder's sessions in ~/.claude/projects/<the path with every non-alphanumeric character made '-'>.
export function projectDir(folder, home = homedir()) {
  return path.join(home, '.claude', 'projects', folder.replace(/[^A-Za-z0-9]/g, '-'));
}

// A turn is over when Claude's last entry is text with no tool call, or when they interrupted it.
function settled(last) {
  const content = last.message?.content;
  if (last.type === 'user') return INTERRUPTED.test(textOf(content));
  return toolUses(content).length === 0 && textOf(content).trim() !== '';
}

function lastReply(turns) {
  for (let i = turns.length - 1; i >= 0; i--) {
    if (turns[i].type !== 'assistant') continue;
    const text = extractVoice(textOf(turns[i].message?.content)).screen.replace(/\s+/g, ' ').trim();
    if (text) return text.length > LAST_REPLY_CHARS ? `${text.slice(0, LAST_REPLY_CHARS)}…` : text;
  }
  return '';
}

// {id, file, settled, lastReply} of the newest session in `dir` whose last turn the Code tab wrote, or null. `exclude` are
// session ids not to take: the watch's own, whose copied entries can look like the desktop's.
export function latestDesktopSession(dir, { exclude = [], fs = { readdirSync, readFileSync, statSync } } = {}) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return null;
  }
  const files = [];
  for (const name of names) {
    if (!name.endsWith('.jsonl')) continue;
    const id = name.slice(0, -'.jsonl'.length);
    if (!SESSION_ID.test(id) || exclude.includes(id)) continue;
    const file = path.join(dir, name);
    try {
      files.push({ id, file, mtime: fs.statSync(file).mtimeMs });
    } catch {
      // gone since the listing
    }
  }
  files.sort((a, b) => b.mtime - a.mtime);
  for (const { id, file } of files) {
    let text;
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch {
      continue;
    }
    const turns = conversation(parseEntries(text));
    const last = turns.at(-1);
    if (last?.entrypoint !== DESKTOP) continue;
    return { id, file, settled: settled(last), lastReply: lastReply(turns) };
  }
  return null;
}
```

- [ ] **Step 5: Run the tests**

Run: `cd bridge && node --test test/handoff/find.test.js`
Expected: PASS, 7 tests. Then `npm test`: 0 failures.

- [ ] **Step 6: Mutation checks**

(a) In `isTurn`, drop the `LOCAL_COMMAND` line: the local-command test must fail. (b) In `settled`, return `true` for any assistant entry: the not-settled test must fail. Restore both.

- [ ] **Step 7: Commit**

```bash
cd /c/Users/you/Documents/walkie && git add bridge/src/handoff/entries.js bridge/src/handoff/find.js bridge/test/handoff/find.test.js && git commit -F "$SCRATCH/msg.txt"
```

Message: `PC handoff task 2: find the newest settled Code tab session of a project, reading its .jsonl only` plus the trailer.

---

### Task 3: `claudeArgs` forks, the state file keeps the handoff

**Files:**
- Modify: `bridge/src/claude/process.js:11-25`
- Modify: `bridge/src/config/state.js`
- Test: `bridge/test/claude/process.test.js`, `bridge/test/config/state.test.js`

**Interfaces:**
- Produces: `claudeArgs({ model, mcpUrl, mcpToken, resume = null, fork = false })`, which appends `--fork-session` after `--resume <id>` when both are given.
- Produces: store `handoff(name) → { from, session, since } | null`, `setHandoff(name, { from, session, since })`, `clearHandoff(name)`. Saved as `handoffs` in `state.json`, only when there are any.

- [ ] **Step 1: Write the failing tests**

`test/claude/process.test.js`, after the resume test:

```js
test('a fork resumes the session as a copy: --fork-session comes after --resume, and without a session there is nothing to fork', () => {
  const plain = claudeArgs(ARGS);
  assert.deepEqual(claudeArgs({ ...ARGS, resume: 'abc-123', fork: true }), [...plain, '--resume', 'abc-123', '--fork-session']);
  assert.deepEqual(claudeArgs({ ...ARGS, fork: true }), plain);
  assert.deepEqual(claudeArgs({ ...ARGS, resume: 'abc-123', fork: false }), [...plain, '--resume', 'abc-123']);
});
```

`test/config/state.test.js`, at the end:

```js
const SINCE = '2026-10-04T08:00:00.000Z';

test('a handoff survives a restart, a new one replaces it, and clearing it is saved', (t) => {
  const { file } = sandbox(t);
  const first = createStateStore({ file });
  assert.equal(first.handoff('walkie'), null);
  first.setHandoff('walkie', { from: ID_A, session: ID_B, since: SINCE });
  assert.deepEqual(createStateStore({ file }).handoff('walkie'), { from: ID_A, session: ID_B, since: SINCE });
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).handoffs, { walkie: { from: ID_A, session: ID_B, since: SINCE } });
  first.setHandoff('walkie', { from: ID_B, session: ID_A, since: SINCE });
  assert.equal(createStateStore({ file }).handoff('walkie').from, ID_B);
  first.clearHandoff('walkie');
  assert.equal(createStateStore({ file }).handoff('walkie'), null);
  assert.equal('handoffs' in JSON.parse(readFileSync(file, 'utf8')), false, 'a file with no handoff looks as it did before handoffs');
});

test('a handoff with an id that is not one, or a time that is not one, is neither kept nor loaded', (t) => {
  const { file } = sandbox(t);
  const store = createStateStore({ file });
  store.setHandoff('walkie', { from: '--x', session: ID_B, since: SINCE });
  store.setHandoff('walkie', { from: ID_A, session: ID_B, since: 'yesterday' });
  assert.equal(store.handoff('walkie'), null);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ project: 'walkie', sessions: {}, handoffs: { walkie: { from: ID_A, session: 7, since: SINCE }, beta: { from: ID_A, session: ID_B, since: SINCE }, gamma: null } }));
  const loaded = createStateStore({ file });
  assert.equal(loaded.handoff('walkie'), null);
  assert.equal(loaded.handoff('gamma'), null);
  assert.deepEqual(loaded.handoff('beta'), { from: ID_A, session: ID_B, since: SINCE });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd bridge && node --test test/claude/process.test.js test/config/state.test.js`
Expected: FAIL — `--fork-session` missing; `store.handoff is not a function`.

- [ ] **Step 3: Implement**

`src/claude/process.js`: the signature becomes `export function claudeArgs({ model, mcpUrl, mcpToken, resume = null, fork = false })`, and after the `--resume` line add:

```js
    ...(resume && fork ? ['--fork-session'] : []), // a copy of the session with its own id: the one resumed is never written to
```

`src/config/state.js`:
- Update the header comment's first sentence to say the file also holds each project's last pickup from the PC.
- Below `SESSION_ID`, add:

```js
// A pickup from the PC (the PC handoff spec, 4.1): the Code tab session it forked, the fork, and when.
function validHandoff(h) {
  return h !== null && typeof h === 'object' && typeof h.from === 'string' && SESSION_ID.test(h.from) && typeof h.session === 'string' && SESSION_ID.test(h.session) && typeof h.since === 'string' && !Number.isNaN(Date.parse(h.since));
}
```

- After `const sessions = new Map();` add `const handoffs = new Map();`.
- In the loading block, after the sessions loop:

```js
        if (data?.handoffs !== null && typeof data?.handoffs === 'object' && !Array.isArray(data.handoffs)) {
          for (const [name, h] of Object.entries(data.handoffs)) if (validHandoff(h)) handoffs.set(name, { from: h.from, session: h.session, since: h.since });
        }
```

- In `save()`, the written object becomes:

```js
      const data = { project, sessions: Object.fromEntries(sessions), ...(handoffs.size ? { handoffs: Object.fromEntries(handoffs) } : {}) };
      write(temp, `${JSON.stringify(data, null, 2)}\n`);
```

- In the returned object, after `forgetSession`:

```js
    handoff: (name) => handoffs.get(name) ?? null,
    setHandoff(name, h) {
      if (!validHandoff(h)) return;
      handoffs.set(name, { from: h.from, session: h.session, since: h.since });
      save();
    },
    clearHandoff(name) {
      if (handoffs.delete(name)) save();
    },
```

- [ ] **Step 4: Run the tests**

Run: `cd bridge && node --test test/claude/process.test.js test/config/state.test.js`
Expected: PASS, including the old test that asserts the file is exactly `{ project, sessions }`. Then `npm test`: 0 failures.

- [ ] **Step 5: Mutation check**

Make `validHandoff` skip the `since` check: the second state test must fail. Restore it.

- [ ] **Step 6: Commit**

```bash
cd /c/Users/you/Documents/walkie && git add bridge/src/claude/process.js bridge/src/config/state.js bridge/test/claude/process.test.js bridge/test/config/state.test.js && git commit -F "$SCRATCH/msg.txt"
```

Message: `PC handoff task 3: claudeArgs can fork a resumed session, and the state file keeps each project's last pickup` plus the trailer.

---

### Task 4: The manager picks up; the screen shows which conversation

**Files:**
- Modify: `bridge/src/claude/manager.js`
- Modify: `bridge/src/turn/turn.js:93-96` and line 209
- Test: `bridge/test/claude/manager.test.js`, `bridge/test/turn/turn.test.js`

**Interfaces:**
- Consumes: `latestDesktopSession`, `projectDir` (Task 2); `claudeArgs({…, fork})`, store `handoff/setHandoff/clearHandoff` (Task 3); intent `pick_up` (Task 1).
- Produces: `createManager({ …, findDesktop = (folder, exclude) => latestDesktopSession(projectDir(folder), { exclude }) })`. `handle({ intent: 'pick_up' })` resolves `{ speak, screen? }`. `SAY.pickedUp`, `SAY.noDesktop`, `SAY.desktopBusy`, `NOTICE.forkFailed`; a notice of kind `'fork-failed'`.
- Produces (turn): a `handle` result may carry `screen`; the REPLY screen shows it and `speak` is spoken.

How it works:
- `pickUp()` asks `findDesktop(folder of the active project, [the project's session id, its handoff's fork id])`. Nothing found means 「电脑上没有这个项目的对话。」 and not settled means 「电脑那边还在忙，等它说完再接。」. Either way nothing changes and no process is touched.
- Otherwise it ends the current process (as a switch does, which stops a running turn), records a **pending fork** `{ from, since }` for the project, forgets the turn count, starts a process now if prewarm is on, and answers 「接上了电脑上的对话。」 with the start of the last reply for the screen.
- `spawn()` resumes the pending fork's `from` with `fork: true` instead of the stored session.
- The fork's first `init` clears the pending fork, saves the handoff `{ from, session: <fork id>, since }`, and stores the fork id as the session, as every `init` does.
- A fork that claude cannot resume (`no conversation found`) goes through `replay`. For a fork, replay drops the pending fork instead of forgetting the stored session. It emits `fork-failed`, and resumes the watch's previous session with the unanswered words.
- A fork process that exits on its own before its `init` drops the pending fork too, so the next message goes to the watch's own session.
- `new_session` drops the pending fork and clears the handoff.
- The pending fork lives in memory: a bridge restart before the first word after a pickup forgets it, and the watch stays in its own session.

- [ ] **Step 1: Write the failing manager tests**

In `test/claude/manager.test.js`, change `setup` so that it takes and passes a `findDesktop` that finds nothing by default:

```js
function setup(t, { config = {}, store = createStateStore({ file: null }), isDir = () => true, start, findDesktop = () => null } = {}) {
```

and add `findDesktop,` to the `createManager({ … })` call in it. Then add at the end:

```js
const DESKTOP = '33333333-4444-4555-8666-777777777777';
const FORK = '44444444-5555-4666-8777-888888888888';
const desk = (over = {}) => () => ({ id: DESKTOP, file: 'C:\\x.jsonl', settled: true, lastReply: '测试都过了。', ...over });
const missing = (id) => ev.result({ ok: false, subtype: 'error_during_execution', errors: [`No conversation found with session ID: ${id}`], turns: 0, ms: 0 });

test('picking up ends the watch\'s process and starts one that forks the newest PC conversation; the screen shows its last reply', async (t) => {
  const { manager, procs } = setup(t, { findDesktop: desk() });
  manager.start();
  const first = procs.last();
  const said = await manager.handle({ intent: 'pick_up' });
  assert.deepEqual(said, { speak: SAY.pickedUp, screen: `${SAY.pickedUp}\n\n测试都过了。` });
  assert.ok(first.killed);
  assert.equal(procs.procs.length, 2);
  assert.deepEqual(procs.last().spec.args, claudeArgs({ ...ARGS, resume: DESKTOP, fork: true }));
});

test('the PC is asked about the active project\'s folder, leaving out the watch\'s own sessions', async (t) => {
  const store = createStateStore({ file: null });
  store.setSession('alpha', OTHER);
  const asked = [];
  const { manager } = setup(t, { store, findDesktop: (folder, exclude) => (asked.push([folder, exclude]), null) });
  manager.start();
  await manager.handle({ intent: 'pick_up' });
  assert.deepEqual(asked, [['C:\\work\\alpha', [OTHER]]]);
});

test('the fork\'s id becomes the project\'s session, the handoff is kept with the time of the pickup, and later processes resume the fork', async (t) => {
  const { manager, procs, store, say } = setup(t, { findDesktop: desk() });
  manager.start();
  const since = new Date(Date.now()).toISOString();
  await manager.handle({ intent: 'pick_up' });
  await say('接着做');
  answer(procs.last(), { sessionId: FORK });
  assert.equal(store.sessionId('alpha'), FORK);
  assert.deepEqual(store.handoff('alpha'), { from: DESKTOP, session: FORK, since });
  procs.last().exit({ code: 0 });
  await say('再来一句');
  assert.deepEqual(procs.last().spec.args, claudeArgs({ ...ARGS, resume: FORK }));
});

test('with no PC conversation, or one still answering, the watch says so and nothing changes', async (t) => {
  for (const [findDesktop, speech] of [[() => null, SAY.noDesktop], [desk({ settled: false }), SAY.desktopBusy]]) {
    const store = createStateStore({ file: null });
    store.setSession('alpha', OTHER);
    const { manager, procs } = setup(t, { store, findDesktop });
    manager.start();
    assert.deepEqual(await manager.handle({ intent: 'pick_up' }), { speak: speech });
    assert.equal(procs.procs.length, 1);
    assert.equal(procs.last().killed, false);
    assert.equal(store.sessionId('alpha'), OTHER);
    assert.equal(store.handoff('alpha'), null);
  }
});

test('picking up while Claude is working stops that turn first', async (t) => {
  const { manager, procs, names, say } = setup(t, { findDesktop: desk() });
  manager.start();
  const first = procs.last();
  await say('做点事');
  await manager.handle({ intent: 'pick_up' });
  assert.ok(first.killed);
  assert.deepEqual(names(), ['working', 'idle']);
});

test('a fork claude cannot make is said, and the watch goes on in its own session with what was said', async (t) => {
  const store = createStateStore({ file: null });
  store.setSession('alpha', OTHER);
  const { manager, procs, seen, say } = setup(t, { store, findDesktop: desk() });
  manager.start();
  await manager.handle({ intent: 'pick_up' });
  await say('接着做');
  procs.last().print(missing(DESKTOP));
  assert.deepEqual(seen.filter(([n]) => n === 'notice').map(([, p]) => p), [{ kind: 'fork-failed', text: NOTICE.forkFailed }]);
  assert.equal(store.sessionId('alpha'), OTHER, 'the watch\'s session is not forgotten');
  assert.equal(store.handoff('alpha'), null);
  assert.deepEqual(procs.last().spec.args, claudeArgs({ ...ARGS, resume: OTHER }));
  assert.deepEqual(procs.last().sent, ['接着做']);
});

test('a fork process that dies before it starts leaves the next message to the watch\'s own session', async (t) => {
  const store = createStateStore({ file: null });
  store.setSession('alpha', OTHER);
  const { manager, procs, say } = setup(t, { store, findDesktop: desk() });
  manager.start();
  await manager.handle({ intent: 'pick_up' });
  procs.last().exit({ code: 1 });
  await say('你好');
  assert.deepEqual(procs.last().spec.args, claudeArgs({ ...ARGS, resume: OTHER }));
});

test('a new session drops a pickup not yet made and the handoff already made', async (t) => {
  const { manager, procs, store, say } = setup(t, { findDesktop: desk() });
  manager.start();
  await manager.handle({ intent: 'pick_up' });
  await manager.handle({ intent: 'new_session' });
  assert.deepEqual(procs.last().spec.args, claudeArgs(ARGS), 'the pending fork is gone');
  await manager.handle({ intent: 'pick_up' });
  await say('接着做');
  answer(procs.last(), { sessionId: FORK });
  assert.ok(store.handoff('alpha'));
  await manager.handle({ intent: 'new_session' });
  assert.equal(store.handoff('alpha'), null);
  assert.deepEqual(procs.last().spec.args, claudeArgs(ARGS));
});
```

- [ ] **Step 2: Write the failing turn test**

In `test/turn/turn.test.js`, after the test `what they say is passed on as classified…`:

```js
test('a result with its own screen text shows that, and speaks only the short line', async () => {
  const t = setup();
  t.manager.result = { speak: '接上了电脑上的对话。', screen: '接上了电脑上的对话。\n\n测试都过了。' };
  t.take();
  await settle();
  t.speech.hears[0].ok('接上电脑', { intent: 'pick_up', project: null, text: '' });
  await settle();
  t.waits.at(-1).resolve();
  await settle();
  assert.deepEqual(t.manager.handled, [{ intent: 'pick_up', project: null, text: '' }]);
  assert.deepEqual([t.screen().state, t.screen().text], [UI_STATE.REPLY, '接上了电脑上的对话。\n\n测试都过了。']);
  assert.equal(t.speech.says[0].text, '接上了电脑上的对话。');
  await t.turn.close();
});
```

- [ ] **Step 3: Run them to see them fail**

Run: `cd bridge && node --test test/claude/manager.test.js test/turn/turn.test.js`
Expected: FAIL — the new manager tests (`pick_up` resolves `{}`; `SAY.pickedUp` undefined), and the turn test (the screen shows the spoken line). The old tests still pass.

- [ ] **Step 4: Implement in `manager.js`**

- Imports: add `import { latestDesktopSession, projectDir } from '../handoff/find.js';`.
- `SAY` gains:

```js
  pickedUp: '接上了电脑上的对话。',
  noDesktop: '电脑上没有这个项目的对话。',
  desktopBusy: '电脑那边还在忙，等它说完再接。',
```

- `NOTICE` gains `forkFailed: '没接上电脑上的对话，还在手表原来的对话里。',`.
- The `createManager` parameters gain `findDesktop = (folder, exclude) => latestDesktopSession(projectDir(folder), { exclude })`, and the comment above it gains: `findDesktop(folder, exclude)` is how a pickup finds the PC's conversation (handoff/find.js).
- After `const lastMs = new Map();` add:

```js
  const pending = new Map(); // project -> {from, since}: a pickup whose fork claude has not started yet
```

- In `spawn`, after the folder check, before `const session = …`:

```js
    const fork = pending.get(project) ?? null;
    if (fork) resume = fork.from; // the PC's conversation, copied into a session of the watch's own
```

  Then add `fork,` to the session object. Make the log line `log(`claude: starting ${project}${fork ? ` and forking ${resume.slice(0, 8)} from the PC` : resume ? ` and resuming ${resume.slice(0, 8)}` : ''}`);` and the arguments `claudeArgs({ model: config.model, mcpUrl: mcp.url, mcpToken: mcp.token, resume, fork: Boolean(fork) })`.
- `onInit` begins with:

```js
    if (session.fork && pending.get(session.project) === session.fork) {
      pending.delete(session.project); // the fork exists now: its id is the session from here on
      store.setHandoff(session.project, { from: session.fork.from, session: ev.sessionId, since: session.fork.since });
    }
```

- `replay` becomes:

```js
  // The session claude was asked to resume is gone. After a pickup that is the PC's conversation: say so and go on in the
  // watch's own session. Otherwise forget it, say so, and go on in a new one. Either way with what was said and not answered.
  function replay(session) {
    const { project } = session;
    const unanswered = session.sent;
    if (session.fork) pending.delete(project);
    else store.forgetSession(project);
    release(session);
    void session.proc.kill(); // it is ending by itself
    emit('notice', session.fork ? { kind: 'fork-failed', text: NOTICE.forkFailed } : { kind: 'no-session', text: MESSAGES['no-session'] });
    const fresh = spawn(project); // the watch's own session after a failed fork; after a lost one, nothing
```

  The rest of `replay` is unchanged.
- In `onExit`, after `if (session.gone) return;`:

```js
    if (session.fork && pending.get(session.project) === session.fork) pending.delete(session.project); // the next message goes to the watch's own session
```

- `newSession` gains, after `store.forgetSession(active);`:

```js
    pending.delete(active);
    store.clearHandoff(active);
```

- After `switchProject`, add:

```js
  // Carries on the PC's newest conversation of this project in a fork (the PC handoff spec, 4.1). Only a settled one: forking a
  // conversation that is still answering would copy half a turn.
  async function pickUp() {
    const project = active;
    const folder = projects.find((p) => p.name === project).path;
    const found = findDesktop(folder, [store.sessionId(project), store.handoff(project)?.session].filter(Boolean));
    if (!found) return { speak: SAY.noDesktop };
    if (!found.settled) return { speak: SAY.desktopBusy };
    const ended = current ? end(current) : null;
    pending.set(project, { from: found.id, since: new Date(now()).toISOString() });
    turns.delete(project);
    if (config.prewarm) spawn(project);
    await ended;
    return { speak: SAY.pickedUp, screen: found.lastReply ? `${SAY.pickedUp}\n\n${found.lastReply}` : SAY.pickedUp };
  }
```

- In `handle`, before `case 'status':` add:

```js
        case 'pick_up':
          return pickUp();
```

- In the comment above `handle`, `Resolves {speak?}` becomes `Resolves {speak?, screen?}`.

- [ ] **Step 5: Implement in `turn.js`**

```js
  // A line for them to read, and the same line spoken; `screen`, when given, is read instead of it.
  function announce(text, screen = text) {
    show('reply', UI_STATE.REPLY, { text: screen });
    speak(text);
  }
```

and at the dispatch: `if (done?.speak) announce(done.speak, done.screen);`.

- [ ] **Step 6: Run the tests**

Run: `cd bridge && node --test test/claude/manager.test.js test/turn/turn.test.js`
Expected: PASS. Then `npm test`: 0 failures.

- [ ] **Step 7: Mutation checks**

(a) In `replay`, call `store.forgetSession(project)` for a fork too: the fork-failure test must fail. (b) Remove `pending.delete(active)` from `newSession`: the new-session test must fail. Restore both.

- [ ] **Step 8: Commit**

```bash
cd /c/Users/you/Documents/walkie && git add bridge/src/claude/manager.js bridge/src/turn/turn.js bridge/test/claude/manager.test.js bridge/test/turn/turn.test.js && git commit -F "$SCRATCH/msg.txt"
```

Message: `PC handoff task 4: 接上电脑 forks the PC's newest settled conversation, keeps the handoff, and falls back to the watch's own session` plus the trailer.

---

### Task 5: The handoff transcript

Do this task only once Task 0 has passed, or with its ruling applied.

**Files:**
- Create: `bridge/src/handoff/transcript.js`
- Test: `bridge/test/handoff/transcript.test.js`

**Interfaces:**
- Consumes: `parseEntries`, `conversation`, `textOf`, `toolUses` (Task 2); `extractVoice` (`src/claude/voice.js`).
- Produces: `buildTranscript(entries, since) → { ok: true, text, turns } | { ok: false, reason }` and `readTranscript(file, since, { read }) → the same`. `NO_TURNS = '接过来之后还没在手表上说过话'`, `NO_FILE = '找不到手表上的这段对话'`.

- [ ] **Step 1: Write the failing tests**

`test/handoff/transcript.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTranscript, NO_FILE, NO_TURNS, readTranscript } from '../../src/handoff/transcript.js';

const SINCE = '2026-10-04T08:00:00.000Z';
const at = (s) => new Date(Date.parse(SINCE) + s * 1000).toISOString();
const user = (s, content) => ({ type: 'user', timestamp: at(s), message: { role: 'user', content } });
const claude = (s, content) => ({ type: 'assistant', timestamp: at(s), message: { role: 'assistant', content } });
const text = (t) => [{ type: 'text', text: t }];
const use = (name, input) => ({ type: 'tool_use', id: `toolu_${name}`, name, input });
const hhmm = (iso) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

test('only what came at or after the pickup is in it, in the agreed form, with the voice line taken out', () => {
  const entries = [
    user(-60, '电脑上问的'),
    claude(-55, text('电脑上答的')),
    user(0, [{ type: 'text', text: '把 README 改一下' }]),
    claude(3, [{ type: 'text', text: '改好了。\n\n<voice>改好了。</voice>' }, use('Edit', { file_path: 'C:\\w\\README.md' })]),
    user(4, [{ type: 'tool_result', tool_use_id: 'toolu_Edit', content: 'ok' }]),
    user(10, '再跑一下测试'),
    claude(12, text('都过了。<voice>都过了。</voice>')),
  ];
  assert.deepEqual(buildTranscript(entries, SINCE), {
    ok: true,
    turns: 2,
    text: [`在手表上接着聊了 2 轮（${hhmm(SINCE)} 起）：`, '', '你：把 README 改一下', 'Claude：改好了。', '你：再跑一下测试', 'Claude：都过了。', '', '改过的文件：', '- C:\\w\\README.md', ''].join('\n'),
  });
});

test('changed files are the paths of Edit, Write, MultiEdit and NotebookEdit, each once, and other tools are not listed', () => {
  const entries = [
    user(1, '改吧'),
    claude(2, [use('Write', { file_path: 'a.js' }), use('Edit', { file_path: 'b.js' }), use('MultiEdit', { file_path: 'a.js' }), use('NotebookEdit', { notebook_path: 'n.ipynb' }), use('Read', { file_path: 'r.js' }), use('Bash', { command: 'rm x' })]),
  ];
  assert.ok(buildTranscript(entries, SINCE).text.endsWith('改过的文件：\n- a.js\n- b.js\n- n.ipynb\n'));
});

test('a long reply is not cut, and a reply that was only tool calls adds no Claude line', () => {
  const long = '很长'.repeat(3000);
  const { text: out } = buildTranscript([user(1, '说'), claude(2, [use('Bash', { command: 'ls' })]), claude(3, text(long))], SINCE);
  assert.ok(out.includes(`Claude：${long}\n`));
  assert.equal(out.split('Claude：').length, 2);
});

test('nothing said after the pickup is not a transcript, and says why', () => {
  assert.deepEqual(buildTranscript([user(-5, '之前的'), claude(-1, text('之前的回复'))], SINCE), { ok: false, reason: NO_TURNS });
  assert.deepEqual(buildTranscript([], SINCE), { ok: false, reason: NO_TURNS });
});

test('the file is read whole with bad lines skipped, and a file that is not there says so', () => {
  const lines = [JSON.stringify(user(1, '你好')), 'not json', JSON.stringify(claude(2, text('你好。')))].join('\n');
  assert.equal(readTranscript('x.jsonl', SINCE, { read: () => lines }).turns, 1);
  const gone = () => { throw Object.assign(new Error('no'), { code: 'ENOENT' }); };
  assert.deepEqual(readTranscript('x.jsonl', SINCE, { read: gone }), { ok: false, reason: NO_FILE });
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd bridge && node --test test/handoff/transcript.test.js`
Expected: FAIL with `Cannot find module '…/src/handoff/transcript.js'`.

- [ ] **Step 3: Implement**

```js
// The handoff transcript (spec 4.2 of 2026-10-04-walkie-pc-handoff-design.md): what was said on the watch after a pickup and
// what Claude answered, verbatim, and the files it changed, as plain text to paste into the Code tab session.
import { readFileSync } from 'node:fs';
import { extractVoice } from '../claude/voice.js';
import { conversation, parseEntries, textOf, toolUses } from './entries.js';

export const NO_TURNS = '接过来之后还没在手表上说过话';
export const NO_FILE = '找不到手表上的这段对话';
const EDITS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
const pad = (n) => String(n).padStart(2, '0');

// entries: the fork's parsed lines. since: the ISO time of the pickup; the fork's copied entries keep their older times
// (measured, plan Task 0), so the time alone tells them apart.
export function buildTranscript(entries, since) {
  const from = Date.parse(since);
  const lines = [];
  const files = [];
  let turns = 0;
  for (const entry of conversation(entries)) {
    if (!(Date.parse(entry.timestamp) >= from)) continue;
    const content = entry.message?.content;
    if (entry.type === 'user') {
      const said = textOf(content).trim();
      if (!said) continue; // a tool's result, not something they said
      turns += 1;
      lines.push(`你：${said}`);
      continue;
    }
    const reply = extractVoice(textOf(content)).screen;
    if (reply) lines.push(`Claude：${reply}`);
    for (const use of toolUses(content)) {
      const file = use.input?.file_path ?? use.input?.notebook_path;
      if (EDITS.has(use.name) && typeof file === 'string' && file && !files.includes(file)) files.push(file);
    }
  }
  if (turns === 0) return { ok: false, reason: NO_TURNS };
  const d = new Date(from);
  const head = `在手表上接着聊了 ${turns} 轮（${pad(d.getHours())}:${pad(d.getMinutes())} 起）：`;
  const changed = files.length ? ['', '改过的文件：', ...files.map((f) => `- ${f}`)] : [];
  return { ok: true, turns, text: `${[head, '', ...lines, ...changed].join('\n')}\n` };
}

export function readTranscript(file, since, { read = readFileSync } = {}) {
  let text;
  try {
    text = read(file, 'utf8');
  } catch {
    return { ok: false, reason: NO_FILE };
  }
  return buildTranscript(parseEntries(text), since);
}
```

`NotebookEdit` names its file `notebook_path`, not `file_path` as the spec says; reading both is what makes the spec's list true. Ledger it as a ruling.

- [ ] **Step 4: Run the tests**

Run: `cd bridge && node --test test/handoff/transcript.test.js`
Expected: PASS, 5 tests. Then `npm test`: 0 failures.

- [ ] **Step 5: Mutation check**

Change `>= from` to `> from`: the first test must fail (the entry at exactly the pickup time drops out). Restore it.

- [ ] **Step 6: Commit**

```bash
cd /c/Users/you/Documents/walkie && git add bridge/src/handoff/transcript.js bridge/test/handoff/transcript.test.js && git commit -F "$SCRATCH/msg.txt"
```

Message: `PC handoff task 5: the handoff transcript, verbatim turns after the pickup and the files Claude changed` plus the trailer.

---

### Task 6: The live page server

**Files:**
- Create: `bridge/src/web/events.js`
- Create: `bridge/src/web/server.js`
- Create: `bridge/src/web/page.html`
- Test: `bridge/test/web/server.test.js`

**Interfaces:**
- Consumes: `parseEntries`, `isTurn`, `textOf`, `toolUses` (Task 2); `extractVoice`.
- Produces: `toEvents(entry) → { event, data }[]` with events `said {text, at}`, `reply {text, at}`, `tool {id, name, detail, at}`, `done {id, at}`. `createTail(file) → { file, read() → string[] | null }` (null: no file). `createWebServer({ port, current, transcript, pollMs = 1000, log })` → `{ start() → Promise<{port, url}>, close() → Promise }`. Here `current()` returns `{ project, session, file }` (`file` null when the project has no session yet), and `transcript()` returns `{ ok, text } | { ok: false, reason }`. The server also emits `session {project, session}` and `waiting {project}`.

- [ ] **Step 1: Write the failing tests**

`test/web/server.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createWebServer } from '../../src/web/server.js';
import { toEvents } from '../../src/web/events.js';

const line = (o) => `${JSON.stringify(o)}\n`;
const user = (content) => ({ type: 'user', timestamp: '2026-10-04T08:00:00.000Z', message: { role: 'user', content } });
const claude = (content) => ({ type: 'assistant', timestamp: '2026-10-04T08:00:01.000Z', message: { role: 'assistant', content } });

const until = async (ok, what, ms = 3000) => {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
};

function get(port, route, host = `127.0.0.1:${port}`) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: route, headers: { host } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => (body += c));
      res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'], body }));
    }).on('error', reject);
  });
}

// An open /events stream: `got` is every event so far, `ended` turns true when the server ends it.
function listen(port) {
  const stream = { got: [], ended: false };
  let buf = '';
  const req = http.get({ host: '127.0.0.1', port, path: '/events', headers: { host: `127.0.0.1:${port}` } }, (res) => {
    res.setEncoding('utf8');
    res.on('data', (chunk) => {
      buf += chunk;
      for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) {
        const block = buf.slice(0, i);
        const event = /^event: (.*)$/m.exec(block)?.[1];
        if (event) stream.got.push({ event, data: JSON.parse(/^data: (.*)$/m.exec(block)[1]) });
      }
    });
    res.on('end', () => (stream.ended = true));
  });
  req.on('error', () => (stream.ended = true));
  stream.close = () => req.destroy();
  stream.names = () => stream.got.map((g) => g.event);
  return stream;
}

// A temp folder for session files, and the servers started in the test. One cleanup does both, the servers first: on Windows
// a watched file keeps its folder busy, and closing a server also ends its streams.
function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'walkie-web-'));
  const servers = [];
  t.after(async () => {
    for (const web of servers) await web.close();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
  });
  return {
    file: (name = 'a.jsonl') => path.join(dir, name),
    async serve({ current, transcript = () => ({ ok: false, reason: '没有' }), port = 0 }) {
      const web = createWebServer({ port, current, transcript, pollMs: 20 });
      servers.push(web);
      return { web, ...(await web.start()) };
    },
  };
}
const nothing = () => ({ project: 'p', session: null, file: null });

test('an entry becomes what the page shows: said, reply without its voice line, tool with its main input, done', () => {
  assert.deepEqual(toEvents(user('跑一下测试')), [{ event: 'said', data: { text: '跑一下测试', at: '2026-10-04T08:00:00.000Z' } }]);
  assert.deepEqual(toEvents(claude([{ type: 'text', text: '好。<voice>好。</voice>' }, { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm test', description: 'run' } }])).map((e) => e.data), [
    { text: '好。', at: '2026-10-04T08:00:01.000Z' },
    { id: 't1', name: 'Bash', detail: 'npm test', at: '2026-10-04T08:00:01.000Z' },
  ]);
  assert.deepEqual(toEvents(user([{ type: 'tool_result', tool_use_id: 't1', content: 'ok' }])), [{ event: 'done', data: { id: 't1', at: '2026-10-04T08:00:00.000Z' } }]);
  assert.deepEqual(toEvents({ ...claude([{ type: 'text', text: 'x' }]), isSidechain: true }), []);
  assert.deepEqual(toEvents({ type: 'system' }), []);
});

test('the page is served on 127.0.0.1 and localhost, and any other Host gets 403', async (t) => {
  const { port, url } = await fixture(t).serve({ current: nothing });
  assert.equal(url, `http://127.0.0.1:${port}/`);
  for (const host of [`127.0.0.1:${port}`, `localhost:${port}`]) {
    const page = await get(port, '/', host);
    assert.equal(page.status, 200, host);
    assert.match(page.type, /^text\/html/);
    assert.ok(page.body.includes('复制交接记录'));
  }
  for (const host of ['evil.example', `evil.example:${port}`, `127.0.0.1:${port + 1}`, '127.0.0.1']) {
    assert.equal((await get(port, '/', host)).status, 403, host);
    assert.equal((await get(port, '/handoff', host)).status, 403, host);
  }
  assert.equal((await get(port, '/nothing')).status, 404);
});

test('/handoff is the transcript as text, or 404 with the reason', async (t) => {
  let answer = { ok: true, text: '在手表上接着聊了 1 轮（16:00 起）：\n' };
  const { port } = await fixture(t).serve({ current: nothing, transcript: () => answer });
  const ok = await get(port, '/handoff');
  assert.deepEqual([ok.status, ok.body], [200, answer.text]);
  assert.match(ok.type, /^text\/plain; charset=utf-8/);
  answer = { ok: false, reason: '接过来之后还没在手表上说过话' };
  const no = await get(port, '/handoff');
  assert.deepEqual([no.status, no.body], [404, '接过来之后还没在手表上说过话']);
});

test('the stream sends the file from its start, then what is added, and a line half written waits for its end', async (t) => {
  const f = fixture(t);
  const file = f.file();
  writeFileSync(file, line(user('第一句')));
  const { port } = await f.serve({ current: () => ({ project: 'p', session: 'a', file }) });
  const s = listen(port);
  await until(() => s.names().includes('said'), 'the first line');
  assert.deepEqual(s.got[0], { event: 'session', data: { project: 'p', session: 'a' } });
  const half = line(claude([{ type: 'text', text: '回复到了' }]));
  appendFileSync(file, half.slice(0, 20));
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(s.names(), ['session', 'said'], 'nothing for half a line');
  appendFileSync(file, half.slice(20));
  await until(() => s.names().includes('reply'), 'the rest of the line');
  assert.equal(s.got.at(-1).data.text, '回复到了');
});

test('two pages each get the conversation once', async (t) => {
  const f = fixture(t);
  const file = f.file();
  writeFileSync(file, line(user('一')) + line(claude([{ type: 'text', text: '二' }])));
  const { port } = await f.serve({ current: () => ({ project: 'p', session: 'a', file }) });
  const a = listen(port);
  const b = listen(port);
  await until(() => a.names().includes('reply') && b.names().includes('reply'), 'both pages');
  await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(a.names(), ['session', 'said', 'reply']);
  assert.deepEqual(b.names(), ['session', 'said', 'reply']);
});

test('no file yet is waiting; a session that changes is announced and the new file followed from its start', async (t) => {
  const f = fixture(t);
  const first = f.file('a.jsonl');
  const second = f.file('b.jsonl');
  let now = nothing();
  const { port } = await f.serve({ current: () => now });
  const s = listen(port);
  await until(() => s.names().includes('waiting'), 'waiting');
  now = { project: 'p', session: 'a', file: first };
  await until(() => s.names().filter((n) => n === 'waiting').length === 2, 'waiting again, for the new session\'s file');
  assert.equal(s.names().filter((n) => n === 'session').length, 2);
  writeFileSync(first, line(user('在 a 里')));
  await until(() => s.got.some((g) => g.data.text === '在 a 里'), 'a');
  writeFileSync(second, line(user('在 b 里')));
  now = { project: 'q', session: 'b', file: second };
  await until(() => s.got.some((g) => g.data.text === '在 b 里'), 'b');
  assert.deepEqual(s.got.filter((g) => g.event === 'session').at(-1).data, { project: 'q', session: 'b' });
});

test('a taken port gives way to a free one', async (t) => {
  const blocker = http.createServer();
  await new Promise((r) => blocker.listen(0, '127.0.0.1', r));
  t.after(() => blocker.close());
  const taken = blocker.address().port;
  const { port } = await fixture(t).serve({ current: nothing, port: taken });
  assert.notEqual(port, taken);
  assert.equal((await get(port, '/')).status, 200);
});

test('closing the server ends the open streams, so the page can say walkie is not running', async (t) => {
  const { web, port } = await fixture(t).serve({ current: nothing });
  const s = listen(port);
  await until(() => s.names().includes('waiting'), 'the stream to open');
  await web.close();
  await until(() => s.ended, 'the stream to end');
});
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd bridge && node --test test/web/server.test.js`
Expected: FAIL with `Cannot find module '…/src/web/server.js'`.

- [ ] **Step 3: Implement `events.js`**

```js
// One line of a session file as what the live page shows (the PC handoff spec, 4.3): what they said, what Claude answered, the
// tool it is using and when that tool is done.
import { extractVoice } from '../claude/voice.js';
import { isTurn, textOf, toolUses } from '../handoff/entries.js';

const DETAIL_KEYS = ['file_path', 'notebook_path', 'command', 'path', 'pattern', 'url', 'description'];
const MAX_DETAIL = 200;

function detail(input) {
  for (const key of DETAIL_KEYS) if (typeof input?.[key] === 'string' && input[key]) return input[key].slice(0, MAX_DETAIL);
  return '';
}

export function toEvents(entry) {
  if (!isTurn(entry)) return [];
  const at = typeof entry.timestamp === 'string' ? entry.timestamp : null;
  const content = entry.message?.content;
  const out = [];
  if (entry.type === 'user') {
    for (const part of Array.isArray(content) ? content : []) if (part?.type === 'tool_result') out.push({ event: 'done', data: { id: part.tool_use_id, at } });
    const said = textOf(content).trim();
    if (said) out.push({ event: 'said', data: { text: said, at } });
    return out;
  }
  const reply = extractVoice(textOf(content)).screen;
  if (reply) out.push({ event: 'reply', data: { text: reply, at } });
  for (const use of toolUses(content)) out.push({ event: 'tool', data: { id: use.id, name: use.name, detail: detail(use.input), at } });
  return out;
}
```

- [ ] **Step 4: Implement `server.js`**

```js
// The live page (the PC handoff spec, 4.3): the watch's conversation as it happens, and the handoff transcript. It listens on
// 127.0.0.1 only and only reads; a request that names any other host is refused, so that a web page cannot reach it through
// DNS rebinding.
import { closeSync, openSync, readFileSync, readSync, statSync, watch } from 'node:fs';
import { createServer } from 'node:http';
import { parseEntries } from '../handoff/entries.js';
import { toEvents } from './events.js';

const PAGE = new URL('./page.html', import.meta.url);
const TEXT = 'text/plain; charset=utf-8';

// A file read from its start and then as it grows, whole lines at a time: a line still being written waits for its end.
// read() gives the complete lines added since the last call, or null while there is no file.
export function createTail(file) {
  let offset = 0;
  let rest = Buffer.alloc(0);
  return {
    file,
    read() {
      let size;
      try {
        size = statSync(file).size;
      } catch {
        return null;
      }
      if (size <= offset) return [];
      const chunk = Buffer.alloc(size - offset);
      const fd = openSync(file, 'r');
      try {
        readSync(fd, chunk, 0, chunk.length, offset);
      } finally {
        closeSync(fd);
      }
      offset = size;
      const all = Buffer.concat([rest, chunk]);
      const end = all.lastIndexOf(0x0a);
      if (end < 0) {
        rest = all;
        return [];
      }
      rest = all.subarray(end + 1);
      return all.subarray(0, end).toString('utf8').split('\n');
    },
  };
}

// current() is {project, session, file} of the active project; transcript() is {ok, text} or {ok: false, reason}.
// A taken port gives way to any free one; start() resolves the real address.
export function createWebServer({ port = 8787, current, transcript, pollMs = 1000, log = () => {} }) {
  const streams = new Set();
  let server = null;
  let bound = 0;

  // One page's stream: the active session's file from its start, then as it grows; a new session starts over.
  function follow(res) {
    let following; // undefined until the first tick, so that the first one always says which session this is
    let tail = null;
    let waiting = false;
    let watcher = null;
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const unwatch = () => {
      watcher?.close();
      watcher = null;
    };
    function tick() {
      const now = current();
      if (now.file !== following) {
        following = now.file;
        unwatch();
        tail = now.file ? createTail(now.file) : null;
        waiting = false;
        send('session', { project: now.project, session: now.session });
      }
      const lines = tail ? tail.read() : null;
      if (lines === null) {
        if (!waiting) send('waiting', { project: now.project });
        waiting = true;
        return;
      }
      waiting = false;
      if (!watcher) {
        try {
          watcher = watch(tail.file, () => tick()); // quicker than the poll where it works; the poll is what Windows needs
          watcher.on('error', unwatch);
        } catch {
          // the poll covers it
        }
      }
      for (const entry of parseEntries(lines.join('\n'))) for (const { event, data } of toEvents(entry)) send(event, data);
    }
    const timer = setInterval(tick, pollMs);
    const stream = {
      end() {
        clearInterval(timer);
        unwatch();
        res.end();
      },
    };
    streams.add(stream);
    res.on('close', () => {
      clearInterval(timer);
      unwatch();
      streams.delete(stream);
    });
    tick();
  }

  function handle(req, res) {
    const host = req.headers.host;
    if (host !== `127.0.0.1:${bound}` && host !== `localhost:${bound}`) {
      res.writeHead(403, { 'content-type': TEXT });
      return res.end('forbidden\n');
    }
    const route = (req.url ?? '/').split('?')[0];
    if (req.method !== 'GET') {
      res.writeHead(405, { 'content-type': TEXT, allow: 'GET' });
      return res.end();
    }
    if (route === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(readFileSync(PAGE));
    }
    if (route === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
      return follow(res);
    }
    if (route === '/handoff') {
      const t = transcript();
      res.writeHead(t.ok ? 200 : 404, { 'content-type': TEXT, 'cache-control': 'no-store' });
      return res.end(t.ok ? t.text : t.reason);
    }
    res.writeHead(404, { 'content-type': TEXT });
    return res.end('not found\n');
  }

  function listenOn(p) {
    return new Promise((resolve, reject) => {
      const s = createServer(handle);
      s.once('error', reject);
      s.listen(p, '127.0.0.1', () => {
        s.off('error', reject);
        resolve(s);
      });
    });
  }

  return {
    async start() {
      try {
        server = await listenOn(port);
      } catch (err) {
        if (err.code !== 'EADDRINUSE') throw err;
        log(`web: port ${port} is taken, using a free one`);
        server = await listenOn(0);
      }
      bound = server.address().port;
      return { port: bound, url: `http://127.0.0.1:${bound}/` };
    },
    async close() {
      for (const stream of [...streams]) stream.end();
      if (!server) return;
      const s = server;
      server = null;
      await new Promise((resolve) => {
        s.close(() => resolve());
        s.closeAllConnections();
      });
    },
  };
}
```

- [ ] **Step 5: Implement `page.html`**

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>walkie 对话</title>
<style>
:root { --bg: #f6f5f2; --fg: #1d1d1b; --muted: #6b6a66; --me: #dbe8ff; --card: #ffffff; --line: #e3e1db; --warn: #b03a2e; }
@media (prefers-color-scheme: dark) {
  :root { --bg: #161615; --fg: #ecebe7; --muted: #9b9a95; --me: #23344f; --card: #22221f; --line: #33322e; --warn: #f08a7e; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.6 system-ui, "Microsoft YaHei", sans-serif; }
header { position: sticky; top: 0; display: flex; gap: 12px; align-items: center; padding: 10px 16px; background: var(--bg); border-bottom: 1px solid var(--line); }
h1 { flex: 1; margin: 0; font-size: 15px; }
#state { color: var(--muted); font-size: 13px; }
#state.down { color: var(--warn); }
button { font: inherit; padding: 6px 12px; border-radius: 8px; border: 1px solid var(--line); background: var(--card); color: var(--fg); cursor: pointer; }
button:disabled { cursor: default; color: var(--muted); }
main { max-width: 860px; margin: 0 auto; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.msg { max-width: 92%; padding: 8px 12px; border-radius: 10px; white-space: pre-wrap; overflow-wrap: anywhere; }
.said { align-self: flex-end; background: var(--me); }
.reply { align-self: flex-start; background: var(--card); border: 1px solid var(--line); }
.tool, .note { align-self: flex-start; padding: 0 4px; color: var(--muted); font-size: 13px; }
.tool.running::before { content: "… "; }
.tool.done::before { content: "✓ "; }
time { display: block; color: var(--muted); font-size: 11px; }
</style>
</head>
<body>
<header>
  <h1 id="title">walkie</h1>
  <span id="state">连接中…</span>
  <button id="copy" disabled>复制交接记录</button>
</header>
<main id="log"></main>
<script>
const $ = (id) => document.getElementById(id);
const log = $('log');
const tools = new Map();
const LABEL = '复制交接记录';

function add(kind, text, at) {
  const near = innerHeight + scrollY >= document.body.scrollHeight - 80;
  const div = document.createElement('div');
  div.className = kind;
  div.textContent = text;
  if (at) {
    const time = document.createElement('time');
    time.textContent = new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    div.prepend(time);
  }
  log.append(div);
  if (near) scrollTo(0, document.body.scrollHeight);
  return div;
}

// The button says why it cannot copy, or that it can.
async function refresh() {
  try {
    const res = await fetch('/handoff');
    const text = await res.text();
    $('copy').disabled = !res.ok;
    $('copy').textContent = res.ok ? LABEL : text.trim();
  } catch {
    $('copy').disabled = true;
  }
}
let soon = null;
const refreshSoon = () => { clearTimeout(soon); soon = setTimeout(refresh, 500); };

$('copy').addEventListener('click', async () => {
  const res = await fetch('/handoff');
  const text = await res.text();
  if (!res.ok) return refresh();
  await navigator.clipboard.writeText(text);
  $('copy').textContent = '已复制';
  setTimeout(() => ($('copy').textContent = LABEL), 2000);
});

const source = new EventSource('/events');
const on = (name, fn) => source.addEventListener(name, (e) => fn(JSON.parse(e.data)));
source.addEventListener('open', () => { $('state').textContent = '已连接'; $('state').className = ''; });
source.addEventListener('error', () => { $('state').textContent = 'walkie 没在运行'; $('state').className = 'down'; });
on('session', (d) => {
  log.replaceChildren();
  tools.clear();
  $('title').textContent = `walkie · ${d.project}`;
  refresh();
});
on('waiting', () => add('note', '这个项目在手表上还没有对话，说第一句后就会出现在这里。'));
on('said', (d) => { add('msg said', d.text, d.at); refreshSoon(); });
on('reply', (d) => { add('msg reply', d.text, d.at); refreshSoon(); });
on('tool', (d) => tools.set(d.id, add('tool running', d.detail ? `${d.name}：${d.detail}` : d.name)));
on('done', (d) => tools.get(d.id)?.classList.replace('running', 'done'));
</script>
</body>
</html>
```

- [ ] **Step 6: Run the tests**

Run: `cd bridge && node --test test/web/server.test.js`
Expected: PASS, 8 tests, and the process exits by itself (no open handle left). Then `npm test`: 0 failures.

- [ ] **Step 7: Mutation checks**

(a) In `createTail`, return `all.toString('utf8').split('\n')` and set `rest` empty, so a partial line is passed on: the half-line test must fail. (b) In `handle`, accept a Host with any port: the 403 test must fail. Restore both.

- [ ] **Step 8: Look at the page**

Write a scratch script `$SCRATCH/page-demo.mjs` that starts `createWebServer({ port: 0, current, transcript })`. Its `current` points at a copy of a small fixture `.jsonl` (three or four turns and a tool call), and its `transcript` returns `{ ok: true, text: '在手表上接着聊了 1 轮（16:00 起）：\n\n你：x\nClaude：y\n' }`. Open its URL in the built-in browser (`preview_start` with the url). Read it with `get_page_text`, and take one screenshot at reduced scale to check the bubbles and the button. Then stop the script. Expected: the turns in order, the tool line marked done, the button enabled. Then point `current` at a missing file: the page shows the waiting note. Then kill the script: the header says 「walkie 没在运行」.

- [ ] **Step 9: Commit**

```bash
cd /c/Users/you/Documents/walkie && git add bridge/src/web/events.js bridge/src/web/server.js bridge/src/web/page.html bridge/test/web/server.test.js && git commit -F "$SCRATCH/msg.txt"
```

Message: `PC handoff task 6: a page on 127.0.0.1 that follows the watch's session file live and copies the handoff transcript` plus the trailer.

---

### Task 7: Wiring: config, the bridge, the README

**Files:**
- Modify: `bridge/src/config/config.js`
- Modify: `bridge/src/main.js`
- Modify: `bridge/test/helpers/world.js:47`
- Modify: `README.md`
- Test: `bridge/test/config/config.test.js`, `bridge/test/main.test.js`

**Interfaces:**
- Consumes: `createWebServer` (Task 6), `readTranscript` (Task 5), `projectDir` (Task 2), store `handoff` (Task 3), `manager.project()`.
- Produces: `DEFAULT_CONFIG.web = { port: 8787 }`. `startBridge({ …, home = os.homedir() })` returns `web: { port, url }` too, and closes the server in `close()`.

- [ ] **Step 1: Write the failing tests**

`test/config/config.test.js`, at the end:

```js
test('the live page is on port 8787 unless set; 0 means any free port, and a port that is not one is refused', () => {
  assert.deepEqual(DEFAULT_CONFIG.web, { port: 8787 });
  const withPort = (port) => loadConfig({ read: () => JSON.stringify({ web: { port } }) });
  assert.equal(withPort(0).web.port, 0);
  assert.equal(withPort(9000).web.port, 9000);
  for (const bad of [-1, 65536, 80.5]) assert.throws(() => withPort(bad), /web\.port must be a port number/, String(bad));
});
```

`test/helpers/world.js` line 47 becomes:

```js
    config: { ...DEFAULT_CONFIG, web: { port: 0 }, claude: { ...DEFAULT_CONFIG.claude, command, prewarm: false, approvalTimeoutSec } },
```

`test/main.test.js`, at the end:

```js
test('the bridge serves the conversation page on 127.0.0.1, prints where, and has no handoff to copy before a pickup', async (t) => {
  const w = await world(t, { said: [] });
  const { url } = w.bridge.web;
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
  assert.ok(w.lines.some((l) => l.endsWith(`[web] the conversation page is at ${url}`)));
  const page = await fetch(url);
  assert.equal(page.status, 200);
  assert.ok((await page.text()).includes('复制交接记录'));
  const handoff = await fetch(`${url}handoff`);
  assert.deepEqual([handoff.status, await handoff.text()], [404, '这个项目还没有从电脑接过对话']);
});
```

(`fetch` from the test sends `Host: 127.0.0.1:<port>`, which the server accepts. If the run hits the Node fetch exit crash this machine has seen on Windows (memory: shell pitfalls), use the `get` helper pattern of Task 6 instead and ledger it.)

- [ ] **Step 2: Run them to see them fail**

Run: `cd bridge && node --test test/config/config.test.js test/main.test.js`
Expected: FAIL — `unknown setting web` from the world helper, `DEFAULT_CONFIG.web` undefined, and no `bridge.web`.

- [ ] **Step 3: Implement `config.js`**

After the `claude: { … },` block in `DEFAULT_CONFIG`:

```js
  web: {
    port: 8787, // the live page, on 127.0.0.1; 0, or a port that is taken, means any free one
  },
```

and in `RULES`:

```js
  ['web.port', (v) => Number.isInteger(v) && v >= 0 && v <= 65535, 'must be a port number (0 to 65535)'],
```

- [ ] **Step 4: Implement `main.js`**

- Header diagram: add a line `//                web ── the live page and the handoff transcript (127.0.0.1)` under the manager line.
- Imports: `import { homedir } from 'node:os';`, `import path from 'node:path';`, `import { projectDir } from './handoff/find.js';`, `import { readTranscript } from './handoff/transcript.js';`, `import { createWebServer } from './web/server.js';`.
- The parameter list gains `home = homedir()`, and the comment above it gains: `home` is where `~/.claude` is looked for.
- Add `let web = null;` beside `let turn = null;`.
- In `close()`, after `await manager?.close();`: `await web?.close();`.
- After `turn = createTurn(…)`:

```js
    const folderOf = (name) => projects.find((p) => p.name === name).path;
    const sessionFile = (name, id) => path.join(projectDir(folderOf(name), home), `${id}.jsonl`);
    web = createWebServer({
      port: config.web.port,
      log: con.log,
      // The page follows the active project's current session, whichever it is now.
      current: () => {
        const project = manager.project();
        const session = state.sessionId(project);
        return { project, session, file: session ? sessionFile(project, session) : null };
      },
      transcript: () => {
        const project = manager.project();
        const handoff = state.handoff(project);
        if (!handoff) return { ok: false, reason: '这个项目还没有从电脑接过对话' };
        return readTranscript(sessionFile(project, handoff.session), handoff.since);
      },
    });
    page = await web.start();
    con.log(`[web] the conversation page is at ${page.url}`);
```

  Declare `let page = null;` beside `web`, and return `web: page` in the result object.

- [ ] **Step 5: README**

In `README.md`, after the "Away from the cable (plan 6)" section, add:

```markdown
## Picking up a PC conversation

Say 「接上电脑」 (or 接着电脑上的对话) on the watch to carry on the newest conversation of the active project from the Claude
desktop app's Code tab. The watch works in a copy (`--fork-session`), so the Code tab's own session is never written to. It
refuses while that conversation is still answering, and does not find Code tab sessions that run in a git worktree.

While the bridge runs, `http://127.0.0.1:8787/` (the console prints the real address) shows the watch's conversation live.
Back at the PC, press 「复制交接记录」 there and paste it into the Code tab session: it holds what was said on the watch since
the pickup and the files Claude changed. `config.json` can move the page with `"web": { "port": 9000 }`.
```

- [ ] **Step 6: Run the tests**

Run: `cd bridge && node --test test/config/config.test.js test/main.test.js`
Expected: PASS. Then `npm test`: 0 failures, and the run ends by itself.

- [ ] **Step 7: Commit**

```bash
cd /c/Users/you/Documents/walkie && git add bridge/src/config/config.js bridge/src/main.js bridge/test/helpers/world.js bridge/test/config/config.test.js bridge/test/main.test.js README.md && git commit -F "$SCRATCH/msg.txt"
```

Message: `PC handoff task 7: the bridge starts the conversation page with config.web.port and prints its address; README` plus the trailer.

---

### Task 8: Live check 2 — the whole loop

**Files:** none; the result goes into the ledger.

- [ ] **Step 1: Ask the user**

AskUserQuestion, in Chinese: this check needs them to start walkie themselves (`walkie.cmd`, or however they run it), have a few turns in a Code tab session in the walkie folder, then use the watch. It costs Claude quota and OpenAI speech, about US$1–2 together. Options: 「现在测」 / 「先不测」. I never start the bridge for it.

- [ ] **Step 2: Walk it with them, one step at a time**

1. Code tab: two short turns (for example, 「记住暗号：蓝鲸」 and one small question), and wait for the reply to finish.
2. Watch: 「接上电脑」. Expected: it says 「接上了电脑上的对话。」 and the screen shows the start of the last reply.
3. Watch: 「暗号是什么」. Expected: 蓝鲸. Meanwhile the page at the printed address shows the turn live.
4. Watch: ask for one small file change in a scratch file (it goes through the watch's approval). Expected: the page shows the tool running, then done.
5. Page: 「复制交接记录」, paste into the Code tab session, then ask there 「手表上做了什么？」. Expected: a correct answer naming the change.
6. Check that the Code tab's session file is byte-identical to before step 2 (hash it at step 1 and now).

- [ ] **Step 3: Ledger the result**

One line per expectation: met or not, with what was seen. Anything not met is a finding for the final review, never a quiet note.

---

## Self-review notes

- Spec coverage: §4.1 → Tasks 1, 2, 3, 4. §4.2 → Task 5. §4.3 → Tasks 6, 7. §5 → Tasks 4 (no session, busy, fork failure, again, while running), 5 (empty), 6 (port, waiting, bridge stops), 7 (handoff 404). §6 tests and live checks → Tasks 0–8. §7 limits → README.
- Deliberate departures from the spec's letter, each to be ledgered as a ruling when its task runs: the last turn's entrypoint decides what counts as a Code tab session (Task 2); `NotebookEdit`'s `notebook_path` (Task 5); a pending fork is kept in memory only (Task 4).
