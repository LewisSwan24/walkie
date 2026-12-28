import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { createGate } from '../../src/perm/gate.js';
import { createPermServer } from '../../src/perm/server.js';

test('the watch is asked about every file, every risky command, and everything in a mode that asks about little', () => {
  const gate = createGate({ riskOf: ({ input }) => (input.command?.startsWith('rm') ? { kind: 'remove' } : null) });
  const says = (tool, input, mode = 'default') => gate({ tool, input, mode });
  for (const tool of ['Write', 'Edit', 'MultiEdit', 'NotebookEdit']) assert.equal(says(tool, {}), true, tool);
  assert.equal(says('Bash', { command: 'rm -rf x' }), true);
  assert.equal(says('Bash', { command: 'npm test' }), false);
  assert.equal(says('Bash', { command: 'npm test' }, 'plan'), false);
  for (const mode of ['acceptEdits', 'auto', 'bypassPermissions', 'dontAsk', 'one that is new']) assert.equal(says('Bash', { command: 'npm test' }, mode), true, mode);
});

test('while it plans, Claude Code writes its plan without the watch; no other file, no other folder and no other mode', () => {
  const plans = path.resolve('home', '.claude', 'plans');
  const gate = createGate({ riskOf: () => ({ kind: 'startup' }), plans }); // as for every file under .claude
  const says = (file_path, mode = 'plan', tool = 'Write') => gate({ tool, input: { file_path }, mode });
  const plan = path.join(plans, 'a-quiet-otter.md');
  assert.equal(says(plan), false);
  assert.equal(says(plan, 'plan', 'Edit'), false);
  assert.equal(says(plan, 'default'), true);
  assert.equal(says(plan, undefined, 'Write') || gate({ tool: 'Write', input: { file_path: plan } }), true); // no mode told
  for (const other of [path.join(plans, 'x.js'), path.join(plans, 'deep', 'x.md'), `${plans}${path.sep}..${path.sep}settings.md`, path.resolve('home', '.claude', 'CLAUDE.md'), 'x.md', undefined]) assert.equal(says(other), true, other);
  assert.equal(createGate({ riskOf: () => null })({ tool: 'Write', input: { file_path: plan }, mode: 'plan' }), true);
});

test('the hook of a session gets "ask" or nothing, never "allow", and only with the token', async (t) => {
  const seen = [];
  let answer = () => true;
  const logs = [];
  const server = createPermServer({ decide: async () => ({ behavior: 'allow' }), gate: (r) => (seen.push(r), answer()), log: (line) => logs.push(line) });
  const { url, token } = await server.start();
  t.after(() => server.close());
  const post = async (path = '/gate', headers = { authorization: `Bearer ${token}` }, tool = 'Bash') => {
    const res = await fetch(new URL(path, url), { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { command: 'x' }, permission_mode: 'plan' }) });
    return { status: res.status, body: res.status === 200 ? await res.json() : null };
  };
  const decision = (r) => r.body.hookSpecificOutput?.permissionDecision;
  assert.equal(decision(await post('/gate/shop')), 'ask');
  assert.deepEqual(seen, [{ tool: 'Bash', input: { command: 'x' }, mode: 'plan', project: 'shop' }]);
  answer = () => false;
  assert.deepEqual((await post()).body, {});
  answer = () => undefined; // no clear no
  assert.equal(decision(await post()), 'ask');
  answer = () => {
    throw new Error('broken');
  };
  assert.equal(decision(await post()), 'ask');
  assert.match(logs.join('\n'), /broken/);
  seen.length = 0;
  assert.equal((await post('/gate', {})).status, 401);
  assert.equal((await post('/gate', { authorization: 'Bearer wrong' })).status, 401);
  assert.deepEqual(seen, []);
});

test('a server that was given no gate sends every call to the watch', async (t) => {
  const server = createPermServer({ decide: async () => ({ behavior: 'allow' }) });
  const { url, token } = await server.start();
  t.after(() => server.close());
  const res = await fetch(new URL('/gate', url), { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: '{"tool_name":"Bash"}' });
  assert.equal((await res.json()).hookSpecificOutput.permissionDecision, 'ask');
});
