import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { TYPE } from '../../src/link/frame.js';
import { NET_OP } from '../../src/link/messages.js';
import { watchRelayMatch } from '../../src/link/relay-match.js';

// The S3's answer to WIFI_LIST: no networks, and the relay host it holds (null for none).
const listReply = (host) => {
  const h = host ? Buffer.from(host, 'latin1') : Buffer.alloc(0);
  return Buffer.concat([Buffer.from([NET_OP.LIST, 0, h.length]), h]);
};

// A link that answers each NET request with what `s3Host()` says, or not at all when it says undefined.
function fakeLink(s3Host) {
  const link = new EventEmitter();
  link.sent = [];
  link.send = (type, payload) => {
    link.sent.push({ type, payload });
    const host = s3Host();
    if (type === TYPE.NET && host !== undefined) setImmediate(() => link.emit('frame', { type: TYPE.NET, payload: listReply(host) }));
  };
  return link;
}

async function connect(link) {
  link.emit('hello', {});
  await new Promise((r) => setTimeout(r, 20));
}

function setup({ s3 = null, pc = null } = {}) {
  const hosts = { s3, pc };
  const lines = [];
  const link = fakeLink(() => hosts.s3);
  watchRelayMatch({ link, relayHost: () => hosts.pc, log: (l) => lines.push(l), answerMs: 200 });
  return { hosts, lines, link };
}

test('each connect asks walkie which relay it holds, with WIFI_LIST', async () => {
  const { link } = setup();
  await connect(link);
  assert.deepEqual(link.sent.map((s) => [s.type, [...s.payload]]), [[TYPE.NET, [NET_OP.WIFI_LIST]]]);
});

test('the same relay on both, or none on both, says nothing', async () => {
  for (const [s3, pc] of [['r.fly.dev', 'r.fly.dev'], [null, null]]) {
    const { lines, link } = setup({ s3, pc });
    await connect(link);
    assert.deepEqual(lines, [], `${s3} / ${pc}`);
  }
});

test('walkie with a relay and this PC without one names the command that sets it on this PC alone', async () => {
  const { lines, link } = setup({ s3: 'r.fly.dev', pc: null });
  await connect(link);
  assert.deepEqual(lines, ['[transport] walkie holds the relay r.fly.dev but this PC has none, so away from the cable they cannot meet: node bridge/bin/walkie.js relay r.fly.dev --pc-only']);
});

test('this PC with a relay and walkie without one, or another, names the command that sets both', async () => {
  let { lines, link } = setup({ s3: null, pc: 'r.fly.dev' });
  await connect(link);
  assert.deepEqual(lines, ['[transport] this PC uses the relay r.fly.dev but walkie holds none, so away from the cable they cannot meet: stop walkie, then node bridge/bin/walkie.js relay r.fly.dev']);
  ({ lines, link } = setup({ s3: 'old.fly.dev', pc: 'r.fly.dev' }));
  await connect(link);
  assert.deepEqual(lines, ['[transport] walkie holds the relay old.fly.dev but this PC uses r.fly.dev, so away from the cable they cannot meet: stop walkie, then node bridge/bin/walkie.js relay r.fly.dev']);
});

test('the same mismatch is said once, said again after it was mended and came back, and no answer says nothing', async () => {
  const { hosts, lines, link } = setup({ s3: 'r.fly.dev', pc: null });
  await connect(link);
  await connect(link);
  assert.equal(lines.length, 1);
  hosts.pc = 'r.fly.dev';
  await connect(link);
  hosts.pc = null;
  await connect(link);
  assert.equal(lines.length, 2);
  hosts.s3 = undefined;
  hosts.pc = 'other.fly.dev';
  await connect(link);
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(lines.length, 2);
});
