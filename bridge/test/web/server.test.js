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
    assert.ok(page.body.includes('/page.js'));
    assert.ok((await get(port, '/words.js', host)).body.includes('复制交接记录'), 'its words come in a file of their own');
  }
  for (const host of ['evil.example', `evil.example:${port}`, `127.0.0.1:${port + 1}`, '127.0.0.1']) {
    assert.equal((await get(port, '/', host)).status, 403, host);
    assert.equal((await get(port, '/handoff', host)).status, 403, host);
    assert.equal((await get(port, '/words.js', host)).status, 403, host);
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

test('a port that fails for another reason than being taken gives way to a free one as well', async (t) => {
  // Windows refuses a port in a Hyper-V reserved range with EACCES; an out-of-range port is a refusal any machine gives.
  const { port } = await fixture(t).serve({ current: nothing, port: 65536 });
  assert.ok(port > 0 && port < 65536);
  assert.equal((await get(port, '/')).status, 200);
});

test('a tick that throws costs the page that tick, not the bridge, and the stream goes on', async (t) => {
  const f = fixture(t);
  writeFileSync(f.file(), line(user('之后的')));
  let fail = true;
  const current = () => {
    if (fail) throw new Error('state went away');
    return { project: 'p', session: 'a', file: f.file() };
  };
  const { port } = await f.serve({ current });
  const s = listen(port);
  await new Promise((r) => setTimeout(r, 60)); // several ticks, each throwing
  fail = false;
  await until(() => s.got.some((g) => g.data.text === '之后的'), 'the stream to go on once current() works again');
});

test('closing the server ends the open streams, so the page can say walkie is not running', async (t) => {
  const { web, port } = await fixture(t).serve({ current: nothing });
  const s = listen(port);
  await until(() => s.names().includes('waiting'), 'the stream to open');
  await web.close();
  await until(() => s.ended, 'the stream to end');
});
