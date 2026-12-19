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
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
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
