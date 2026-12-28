// By hand, after an update of Claude Code: does the real program treat these settings as the stand-in does?
//   node bridge/test/claude/real-cli.mjs [part of a name]
// It needs no login and costs nothing: the model is a few lines on 127.0.0.1 that make the call they are told to make, the token is made
// up, and CLAUDE_CONFIG_DIR is a folder of its own, so their settings are neither read nor changed. The permission tool says no to all.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { claudeArgs } from '../../src/claude/process.js';
import { theirSettings } from '../../src/claude/their-settings.js';
import { userLine } from '../../src/claude/stream.js';
import { createGate } from '../../src/perm/gate.js';
import { riskOf } from '../../src/perm/risk.js';
import { createPermServer } from '../../src/perm/server.js';
import { madeUp, writtenModel } from '../helpers/written-model.js';
import { CASES, filesOf } from './permission-cases.js';

const say = ([tool, input]) => `CALL ${tool} ${JSON.stringify(input)}`;

// Makes the one call it is told to, and then ends the turn.
const obey = (text) => {
  const [, name, input] = /CALL (\w+) (\{.*\})\s*$/m.exec(text) ?? [];
  const [, file] = /^SKILL (.*)$/m.exec(text) ?? [];
  return [...(file ? [['Read', { file_path: file }], ['Skill', { skill: 'helper' }]] : []), ...(name ? [[name, JSON.parse(input)]] : [])];
};

async function run(c) {
  // The long name of the temp folder: Claude Code asks about any path with a short Windows name (RUNNER~1), which would hide what a case is to show.
  const root = mkdtempSync(path.join(realpathSync.native(tmpdir()), 'walkie-real-cli-'));
  const [home, dir] = [path.join(root, 'home'), path.join(root, 'proj', c.sub ?? '.')];
  const model = await writtenModel(obey);
  const asked = [];
  const server = createPermServer({ decide: async (r) => (r.tool === 'Skill' ? { behavior: 'allow' } : (asked.push(r.tool), { behavior: 'deny', message: 'no' })), gate: createGate({ riskOf: (r) => riskOf({ ...r, folder: dir }) }) });
  try {
    for (const [at, files] of Object.entries(filesOf(c, dir)))
      for (const [name, text] of Object.entries(files)) {
        const file = path.join(at === 'home' ? home : path.join(root, 'proj'), name);
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, typeof text === 'string' ? text : JSON.stringify(text));
      }
    for (const d of [home, dir]) mkdirSync(d, { recursive: true });
    if (c.sub || c.skill) execFileSync('git', ['init', '-q'], { cwd: path.join(root, 'proj'), windowsHide: true });
    const { url, token } = await server.start();
    const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(?:CLAUDE|ANTHROPIC)/i.test(k)));
    const env = { ...clean, CLAUDE_CONFIG_DIR: home, ...madeUp(model.url) };
    const child = spawn('claude', claudeArgs({ model: 'claude-opus-5-5', plan: c.plan, mcpUrl: url, mcpToken: token, ...theirSettings(dir, env) }), { cwd: dir, env, windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
    child.stdin.end(userLine(c.agent ? say(['Task', { description: 'x', prompt: say(c.call), subagent_type: 'helper', run_in_background: false }]) : `${c.skill ? `SKILL ${path.join(root, 'proj', c.skill, 'b.txt')}\n` : ''}${say(c.call)}`));
    const late = setTimeout(() => child.kill(), 90_000);
    await new Promise((resolve) => child.on('close', resolve));
    clearTimeout(late);
    return { asked: asked.length > 0, ran: existsSync(path.join(dir, 'made.txt')) };
  } finally {
    await server.close();
    model.close();
    rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
}

let wrong = 0;
for (const c of CASES.filter((x) => x.name.includes(process.argv[2] ?? ''))) {
  const r = await run(c);
  const good = r.asked === c.asked && r.ran === !c.asked;
  if (!good) wrong++;
  console.log(`${good ? 'ok   ' : 'WRONG'} ${c.name}: ${r.asked ? 'asked' : 'not asked'}, ${r.ran ? 'done' : 'not done'}`);
}
console.log(wrong ? `${wrong} not as expected` : 'all as expected');
process.exitCode = wrong ? 1 : 0;
