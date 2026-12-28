// No settings of theirs, and nothing a repository brings, lets Claude change a file or delete anything without the watch being asked.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { claudeArgs, spawnClaude } from '../../src/claude/process.js';
import { theirSettings } from '../../src/claude/their-settings.js';
import { createGate } from '../../src/perm/gate.js';
import { riskOf } from '../../src/perm/risk.js';
import { createPermServer } from '../../src/perm/server.js';
import { CASES, filesOf } from './permission-cases.js';

const FAKE = fileURLToPath(new URL('./fake-claude.js', import.meta.url));

function put(at, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(at, name)), { recursive: true });
    writeFileSync(path.join(at, name), typeof text === 'string' ? text : JSON.stringify(text));
  }
}

// One call of Claude's in a project with these settings, and a watch that says no.
async function askedAbout(t, c) {
  const root = mkdtempSync(path.join(tmpdir(), 'walkie-settings-'));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const [home, dir] = [path.join(root, 'home'), path.join(root, 'proj', c.sub ?? '.')];
  mkdirSync(home);
  mkdirSync(dir, { recursive: true });
  if (c.sub) mkdirSync(path.join(root, 'proj', '.git'));
  const files = filesOf(c, dir);
  put(home, files.home);
  put(path.join(root, 'proj'), files.dir);
  const asked = [];
  const server = createPermServer({ decide: async (r) => (asked.push(r.tool), { behavior: 'deny', message: 'no' }), gate: createGate({ riskOf: (r) => riskOf({ ...r, folder: dir }) }) });
  const { url, token } = await server.start();
  const env = { ...process.env, CLAUDE_CONFIG_DIR: home, FAKE_CLAUDE: JSON.stringify({ rules: true, ...(c.agent ? { agentMode: c.agent } : {}) }) };
  let said = '';
  await new Promise((resolve) => {
    const proc = spawnClaude({ command: [process.execPath, FAKE], args: claudeArgs({ model: 'm', plan: c.plan, mcpUrl: url, mcpToken: token, ...theirSettings(dir, env) }), cwd: dir, env }, { onEvent: (ev) => ev?.type === 'result' && ((said = JSON.stringify(ev)), proc.closeInput()), onExit: resolve });
    proc.send(`!call ${c.call[0]} ${JSON.stringify(c.call[1])}`);
  });
  await server.close();
  return { said, came: { asked: asked.length > 0, ran: existsSync(path.join(dir, 'made.txt')) } };
}

for (const c of CASES.filter((x) => !x.skill))
  test(`${c.name}: ${c.asked ? 'the watch is asked' : 'as in a terminal'}`, async (t) => {
    const { came, said } = await askedAbout(t, c);
    assert.deepEqual(came, { asked: c.asked, ran: !c.asked }, said);
  });
