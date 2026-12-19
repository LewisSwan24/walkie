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
