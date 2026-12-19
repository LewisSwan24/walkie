// The bridge, wired (spec 4 and 6): the S3 over USB serial on one side, Claude Code on the other, and the speech providers
// between them. This file only joins the parts; what each does is in its own module.
//
//   Link ── ui ──┐
//    │           ├── turn ── speech (OpenAI, Gemini)
//    │           ├── manager ── claude -p ──(MCP)── permission server ── approvals
//    │           │                web ── the live page and the handoff transcript (127.0.0.1)
//    └ console   └──────────────────────────────────────────────────────────┘
import { homedir } from 'node:os';
import path from 'node:path';
import { createManager } from './claude/manager.js';
import { createStateStore } from './config/state.js';
import { createConsole } from './console.js';
import { latestDesktopSession, projectDir } from './handoff/find.js';
import { readTranscript } from './handoff/transcript.js';
import { Link } from './link/link.js';
import { watchRelayMatch } from './link/relay-match.js';
import { createApprovals } from './perm/approvals.js';
import { createPermServer } from './perm/server.js';
import { createSpeech } from './speech/speech.js';
import { createTurn } from './turn/turn.js';
import { createUi } from './ui/ui.js';
import { createWebServer } from './web/server.js';

// config: the settings (loadConfig). projects: bridge/projects.json, validated. adapters: the speech providers that have a key
// (createAdapters). openPort: opens the S3's serial port, or throws while there is none; the link tries again every second.
// The rest are for tests and the dev commands: `start` is the program that stands in for claude, `turn` overrides the turn's
// timings, `makeNonce` the link's HELLO nonce. `master` is the pairing key, `adpcm` asks for ADPCM audio (see Link).
// `home` is where `~/.claude` is looked for.
// `relayHost()` is this PC's relay host; with a key, each link that comes up compares it with walkie's (relay-match.js).
export async function startBridge({ config, projects, adapters, openPort, store, console: con = createConsole(), start, env, makeNonce, master, adpcm, retry = {}, turn: turnOptions = {}, home = homedir(), relayHost = null }) {
  const link = new Link({ openPort, makeNonce, master, adpcm, ...retry });
  if (master && relayHost) watchRelayMatch({ link, relayHost, log: con.log });
  const approvals = createApprovals({ timeoutMs: config.claude.approvalTimeoutSec * 1000 });
  const server = createPermServer({ decide: (request) => approvals.request(request), log: con.log });
  let manager = null;
  let speech = null;
  let ui = null;
  let turn = null;
  let web = null;
  let page = null;
  let closing = null;

  // Deny what waits first, so that Claude is not left holding a request while it is ended; the link goes last, so that the
  // last frames still reach the device.
  async function close() {
    closing ??= (async () => {
      await turn?.close();
      approvals.denyAll();
      await manager?.close();
      await web?.close();
      await server.close();
      link.close();
    })();
    return closing;
  }

  try {
    const mcp = await server.start();
    const state = store ?? createStateStore({ report: con.log });
    manager = createManager({ config: config.claude, projects, store: state, mcp, start, env, log: con.log, findDesktop: (folder, exclude) => latestDesktopSession(projectDir(folder, home), { exclude }) });
    speech = createSpeech({ adapters, config, projects, log: con.log });
    ui = createUi({ link, log: con.log });
    turn = createTurn({ link, speech, manager, approvals, ui, log: con.log, ...turnOptions });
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
    // The page only reads: a bridge without it still serves the watch, so its failure is printed and nothing more.
    try {
      page = await web.start();
      con.log(`[web] the conversation page is at ${page.url}`);
    } catch (err) {
      con.log(`[web] no conversation page: ${err.message}`);
    }
    con.attach({ manager, approvals, link });
    turn.on('heard', con.heard);
    await link.start();
    manager.start();
  } catch (err) {
    await close();
    throw err;
  }
  return { link, manager, approvals, speech, ui, turn, web: page, console: con, close };
}
