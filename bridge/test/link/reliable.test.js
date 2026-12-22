// Messages that must arrive (protocol/frames.md): the sender and the receiver by themselves, then the Link and the stand-in S3 over a
// cable that loses, damages, repeats and reorders frames (test/helpers/faults.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TakeCollector } from '../../src/audio/takes.js';
import { CreditGate } from '../../src/link/credits.js';
import { Link } from '../../src/link/link.js';
import { FrameDecoder } from '../../src/link/decoder.js';
import { FLAG, TYPE, encodeFrame } from '../../src/link/frame.js';
import { CMD, UI_STATE, approvalReqPayload, helloPayload, parseApprovalRes, uiPayload } from '../../src/link/messages.js';
import { GIVE_UP_MS, ReliableReceiver, ReliableSender } from '../../src/link/reliable.js';
import { FakeS3, until } from '../helpers/fake-s3.js';
import { faultyPort } from '../helpers/faults.js';
import { relayedS3 } from '../helpers/relay-s3.js';

const KEY = Buffer.alloc(32, 7);
const APPROVAL_DENY_MS = 55_000; // what the bridge does when no answer comes (config claude.approvalTimeoutSec)

// ---- the sender and the receiver

function sender(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const out = [];
  const lost = [];
  const s = new ReliableSender({ transmit: (m) => out.push([Date.now(), m.num, m.payload.toString()]), onGiveUp: (m) => lost.push(m.payload.toString()) });
  const push = (text, type = TYPE.BUTTON) => s.push(type, Buffer.from(text));
  return { s, out, lost, push, tick: (ms) => t.mock.timers.tick(ms) };
}

test('one message is on its way at a time, and the next goes out when it is confirmed', (t) => {
  const { s, out, push } = sender(t);
  push('a');
  push('b');
  assert.deepEqual(out, [[0, 1, 'a']]);
  s.ack(2); // not the one on its way
  assert.equal(out.length, 1);
  s.ack(1);
  assert.deepEqual(out.at(-1), [0, 2, 'b']);
  s.ack(1); // late, for one that is settled
  assert.equal(s.pending, 1);
  s.ack(2);
  assert.equal(s.pending, 0);
});

test('a message goes out again after 200, 400, 800 and then every 1000 ms, under the same number, until 5 s are over; then the next one has its turn', (t) => {
  const { out, lost, push, tick } = sender(t);
  push('a');
  push('b');
  for (let i = 0; i < GIVE_UP_MS / 100; i++) tick(100);
  assert.deepEqual(out.filter(([, , what]) => what === 'a').map(([at, num]) => [at, num]), [[0, 1], [200, 1], [600, 1], [1400, 1], [2400, 1], [3400, 1], [4400, 1]]);
  assert.deepEqual(lost, []);
  for (let i = 0; i < 4; i++) tick(100);
  assert.deepEqual(lost, ['a']);
  assert.deepEqual(out.at(-1), [5400, 2, 'b']);
});

test('drop() forgets what has not gone out yet, and with `sent` what has; reset() forgets everything and sends nothing more', (t) => {
  const { s, out, push, tick } = sender(t);
  for (const x of ['a', 'b', 'c']) push(x);
  s.drop((m) => ['a', 'b'].includes(m.payload.toString()));
  assert.equal(s.pending, 2, 'a is on its way and stays');
  s.drop((m) => m.payload.toString() === 'a', { sent: true });
  assert.deepEqual(out.map(([, num, what]) => [num, what]), [[1, 'a'], [3, 'c']]);
  s.reset();
  tick(1000);
  assert.equal(out.length, 2);
  push('d');
  assert.deepEqual(out.at(-1).slice(1), [4, 'd'], 'the numbers go on');
});

test('the receiver takes a number once, refuses an older one, goes on past the end of 16 bits, and takes any number first', () => {
  const r = new ReliableReceiver();
  assert.deepEqual([65534, 65534, 65535, 1, 0, 65535, 2].map((n) => r.take(n)), [true, false, true, true, false, false, true]);
  r.reset();
  assert.equal(r.take(1), true);
});

// ---- the Link and the stand-in S3

async function connect(t, { reliable = true, master = KEY, faults = {}, relay = false, clock = {} } = {}) {
  const s3 = new FakeS3({ proto: 2, master, reliable });
  const cable = Object.assign(faultyPort(s3, faults), clock);
  const relayed = relay ? await relayedS3(t, cable, { master }) : null;
  const link = new Link({ openPort: relayed?.openPort ?? (async () => cable), master });
  const got = [];
  const seen = { status: [], down: [], hello: 0 };
  link.on('frame', (f) => got.push({ type: f.type, payload: f.payload.toString('hex') }));
  link.on('status', (x) => seen.status.push(x));
  link.on('down', (x) => seen.down.push(x));
  link.on('hello', () => seen.hello++);
  t.after(() => {
    link.close();
    s3.close();
  });
  await link.start();
  await until(() => link.ready, 'the link to be ready');
  return { s3, cable, link, got, seen };
}

const answerHex = (id, allow) => Buffer.from([id & 0xff, id >> 8, allow ? 1 : 0, 0]).toString('hex');

// `n` key presses and approval answers in turn, each once the one before it has arrived; one that has not after `patienceMs` ends it.
// Resolves with what was pressed and how long the slowest took.
async function pressMany({ s3, got }, n, patienceMs = 6000) {
  const pressed = [];
  let slowest = 0;
  for (let i = 0; i < n; i++) {
    const before = got.length;
    const at = performance.now();
    if (i % 2) {
      s3.button(1 + (i % 3));
      pressed.push({ type: TYPE.BUTTON, payload: Buffer.from([1 + (i % 3)]).toString('hex') });
    } else {
      s3.answer(i, i % 4 === 0);
      pressed.push({ type: TYPE.APPROVAL_RES, payload: answerHex(i, i % 4 === 0) });
    }
    while (got.length === before && performance.now() - at < patienceMs) await new Promise((resolve) => setImmediate(resolve));
    slowest = Math.max(slowest, performance.now() - at);
    if (got.length === before) break;
  }
  return { pressed, slowest };
}

test('with one frame in fifty lost, every key press and approval answer arrives exactly once, in order, and long before the 55 s deny', async (t) => {
  const w = await connect(t, { faults: { seed: 50, lose: 1 / 50 } });
  const { pressed, slowest } = await pressMany(w, 500);
  assert.ok(w.cable.counts.lose >= 10, `frames were lost: ${JSON.stringify(w.cable.counts)}`);
  assert.deepEqual(w.got, pressed);
  assert.equal(w.link.messages.taken, 500);
  assert.ok(w.link.messages.repeats > 0, 'some came twice, because their ACK was lost');
  assert.ok(slowest < 3000, `the slowest took ${Math.round(slowest)} ms; the deny comes at ${APPROVAL_DENY_MS}`);
  assert.deepEqual(w.seen.down, []);
  t.diagnostic(`${JSON.stringify(w.cable.counts)}, slowest ${Math.round(slowest)} ms`);
});

for (const [name, master] of [['sealed', KEY], ['plain', null]]) {
  test(`frames lost, damaged, repeated and reordered, one in fifty each, on a ${name} link: still exactly once and in order, both ways`, async (t) => {
    const w = await connect(t, { master, faults: { seed: 7, lose: 1 / 50, damage: 1 / 50, repeat: 1 / 50, reorder: 1 / 50 } });
    const { pressed } = await pressMany(w, 120);
    assert.deepEqual(w.got, pressed);
    const before = w.s3.frames(TYPE.APPROVAL_REQ).length;
    for (let id = 0; id < 60; id++) w.link.send(TYPE.APPROVAL_REQ, approvalReqPayload({ id, tool: 'Bash', preview: `echo ${id}` }));
    await until(() => w.s3.frames(TYPE.APPROVAL_REQ).length >= before + 60, 'every approval to reach the S3');
    assert.deepEqual(w.s3.screens().map((s) => s.approval.id), Array.from({ length: 60 }, (_, id) => id));
    for (const what of ['lose', 'damage', 'repeat', 'hold']) assert.ok(w.cable.counts[what] > 0, `${what}: ${JSON.stringify(w.cable.counts)}`);
    assert.deepEqual(w.seen.down, []);
  });
}

test('over a relay on localhost, with one frame in fifty lost: the same', async (t) => {
  const w = await connect(t, { relay: true, faults: { seed: 3, lose: 1 / 50 } });
  const { pressed } = await pressMany(w, 200);
  assert.ok(w.cable.counts.lose > 0);
  assert.deepEqual(w.got, pressed);
});

test('a message sent again on a sealed link has a new counter and a new seal, and the S3 refuses none of them', async (t) => {
  let n = 0;
  const w = await connect(t, { faults: { fate: (dir, f) => (dir === 'down' && f.type === TYPE.ACK && n++ === 0 ? 'lose' : 'pass') } });
  const sealed = [];
  const from = w.s3.out.length;
  w.s3.answer(9, true);
  await until(() => w.s3.out.length >= from + 2 && n >= 2, 'the answer to go out twice');
  for (const wire of w.s3.out.slice(from)) for (const f of new FrameDecoder().push(wire)) if (f.type === TYPE.RELIABLE) sealed.push(f);
  assert.equal(sealed.length, 2);
  assert.ok(sealed.every((f) => f.flags & 0x80));
  assert.ok(sealed[1].payload.readUInt32LE(0) > sealed[0].payload.readUInt32LE(0), 'the counter went up');
  assert.notEqual(sealed[1].payload.subarray(4).toString('hex'), sealed[0].payload.subarray(4).toString('hex'));
  assert.deepEqual(w.got, [{ type: TYPE.APPROVAL_RES, payload: answerHex(9, true) }], 'and it was acted on once');
  assert.equal(w.s3.refused.length, 0);
});

test('a recording of a RELIABLE frame played back is refused by the seal, and never reaches the numbers', async (t) => {
  const w = await connect(t);
  w.s3.answer(4, true);
  await until(() => w.got.length === 1, 'the answer');
  const wire = w.s3.out.findLast((x) => x.length > 20 && x[2] === TYPE.RELIABLE);
  assert.ok(wire, 'the frame that carried it');
  for (let i = 0; i < 3; i++) w.cable.emit('data', wire);
  w.s3.answer(5, false);
  await until(() => w.got.length === 2, 'the next answer');
  assert.deepEqual(w.got.map((g) => parseApprovalRes(Buffer.from(g.payload, 'hex')).id), [4, 5]);
});

test('older firmware: the bridge sends it nothing it does not know, and its plain key presses still count', async (t) => {
  const w = await connect(t, { reliable: false });
  w.link.send(TYPE.UI, uiPayload({ state: UI_STATE.IDLE, project: 'walkie' }));
  w.s3.button(2);
  await until(() => w.s3.frames(TYPE.UI).length === 1 && w.got.length === 1, 'a screen and a key press');
  assert.deepEqual(w.got, [{ type: TYPE.BUTTON, payload: '02' }]);
  assert.ok(w.s3.raw.every((f) => f.type !== TYPE.RELIABLE && f.type !== TYPE.ACK));
});

test('an older bridge, whose HELLO has no flags: the S3 sends plain BUTTON and APPROVAL_RES frames, as it always did', async (t) => {
  const s3 = new FakeS3({ proto: 2, reliable: true });
  t.after(() => s3.close());
  const types = [];
  s3.on('data', (wire) => types.push(...new FrameDecoder().push(wire).map((f) => f.type)));
  s3.write(encodeFrame({ type: TYPE.HELLO, seq: 0, payload: helloPayload(77) }));
  await until(() => types.includes(TYPE.HELLO), 'the answer');
  s3.button(1);
  s3.answer(3, true);
  assert.deepEqual(types.slice(-2), [TYPE.BUTTON, TYPE.APPROVAL_RES]);
});

test('a new screen replaces the ones still waiting to go out, but never one behind an approval that comes after it', async (t) => {
  let quiet = false;
  const w = await connect(t, { faults: { fate: (dir) => (quiet && dir === 'down' ? 'lose' : 'pass') } });
  const ui = (text) => w.link.send(TYPE.UI, uiPayload({ state: UI_STATE.WORKING, text }));
  quiet = true;
  for (const text of ['one', 'two', 'three']) ui(text);
  w.link.send(TYPE.APPROVAL_REQ, approvalReqPayload({ id: 1, tool: 'Bash', preview: 'ls' }));
  quiet = false;
  await until(() => w.s3.frames(TYPE.APPROVAL_REQ).length === 1, 'the approval');
  assert.deepEqual(w.s3.screens().map((s) => s.text ?? s.approval.id), ['one', 'three', 1]);
});

test('a handshake that ends takes its messages with it, on both sides: an answer to one bridge is not for the next', async (t) => {
  let cut = false;
  const w = await connect(t, { faults: { fate: (dir, f) => (cut && f.type === TYPE.RELIABLE ? 'lose' : 'pass') } });
  cut = true;
  w.s3.answer(1, true);
  w.link.send(TYPE.APPROVAL_REQ, approvalReqPayload({ id: 1, tool: 'Bash', preview: 'from before' }));
  const boot = Buffer.alloc(23);
  boot[0] = 2;
  w.s3.feed(TYPE.HELLO, boot); // nonce 0: the S3 says it restarted, and the bridge begins again with a new nonce
  await until(() => w.seen.hello === 2, 'a new handshake');
  assert.deepEqual(w.seen.down, ['the S3 restarted']);
  cut = false;
  await new Promise((resolve) => setTimeout(resolve, 700)); // two more copies would have come by now
  assert.deepEqual([w.got, w.s3.frames(TYPE.APPROVAL_REQ)], [[], []]);
  w.s3.answer(2, false);
  await until(() => w.got.length > 0, 'the answer given after it');
  assert.deepEqual(w.got, [{ type: TYPE.APPROVAL_RES, payload: answerHex(2, false) }]);
});

test('an S3 that restarted counts from 1 again, and its first key presses are taken, not mistaken for old ones', async (t) => {
  const boots = [new FakeS3({ proto: 2, master: KEY, reliable: true }), new FakeS3({ proto: 2, master: KEY, reliable: true })];
  let n = 0;
  const link = new Link({ openPort: async () => boots[n++], master: KEY, retryMs: 20 });
  const ids = [];
  link.on('frame', (f) => ids.push(parseApprovalRes(f.payload).id));
  t.after(() => link.close());
  await link.start();
  for (const [boot, answers] of [[0, [1, 2, 3]], [1, [4, 5]]]) {
    await until(() => n === boot + 1 && link.ready, `the link to boot ${boot}`);
    for (const id of answers) boots[boot].answer(id, true);
    await until(() => ids.length === (boot ? 5 : 3), 'the answers');
    if (boot === 0) boots[0].close();
  }
  assert.deepEqual(ids, [1, 2, 3, 4, 5]);
});

test('STOP_AUDIO is not sent again once its reply is over, so it cannot cut the next one', async (t) => {
  let stops = 0;
  const w = await connect(t, { faults: { fate: (dir, f) => (dir === 'down' && f.type === TYPE.RELIABLE && ++stops ? 'lose' : 'pass') } });
  const stop = new AbortController();
  const speech = async function* () {
    yield Buffer.alloc(960 * 4);
    await new Promise(() => {}); // the rest is still being made when it is stopped
  };
  const playing = w.link.playStream(speech(), { signal: stop.signal });
  await until(() => w.s3.frames(TYPE.AUDIO_DOWN).length > 0, 'the reply to begin');
  stop.abort();
  await playing; // the empty EOS frame ended it on the S3
  const sent = stops;
  assert.ok(sent >= 1, 'STOP_AUDIO went out');
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.equal(stops, sent);
  assert.equal(w.s3.frames(TYPE.CMD).filter((f) => f.payload[0] === CMD.STOP_AUDIO).length, 0);
});

// ---- the end of a recording, and the credit for a reply

const takeOf = (frames) => Buffer.alloc(640 * frames, 1);
const lostTimes = (n, is) => ({ fate: (dir, f) => (is(dir, f) && n-- > 0 ? 'lose' : 'pass') });
const isEos = (dir, f) => dir === 'up' && f.type === TYPE.AUDIO_UP && (f.flags & FLAG.EOS) !== 0;

function takes(link) {
  const collector = new TakeCollector();
  const got = [];
  link.on('audio-up', (f) => {
    const pcm = collector.push(f);
    if (pcm) got.push({ bytes: pcm.length, reason: collector.lastReason });
  });
  return got;
}

for (const reason of [false, true]) {
  test(`a take whose last frame is lost still ends, ${reason ? 'as the reason for a denial' : 'without its last 20 ms'}`, async (t) => {
    const w = await connect(t, { faults: lostTimes(1, isEos) });
    const got = takes(w.link);
    w.s3.take(takeOf(10), { reason });
    await until(() => got.length === 1, 'the take', 400);
    assert.deepEqual(got, [{ bytes: 640 * 9, reason }]);
  });
}

test('a take whose last frame arrives ends once, and a TAKE_END that comes late does not cut the take after it', async (t) => {
  const w = await connect(t, { faults: lostTimes(1, (dir, f) => dir === 'up' && f.type === TYPE.RELIABLE) });
  const got = takes(w.link);
  w.s3.take(takeOf(10)); // its TAKE_END is lost, and comes again 200 ms later
  assert.equal(got.length, 1);
  w.s3.feed(TYPE.AUDIO_UP, takeOf(1)); // the next take has begun by then
  await until(() => w.s3.out.length > 0 && w.cable.counts.lose === 1, 'the loss');
  await new Promise((resolve) => setTimeout(resolve, 350));
  assert.equal(got.length, 1, 'the open take was not ended');
  w.s3.take(takeOf(2));
  assert.deepEqual(got.map((x) => x.bytes), [6400, 640 * 3]);
});

const isCredit = (dir, f) => dir === 'up' && f.type === TYPE.CREDIT;

test('the first CREDIT lost: the reply plays all the same', async (t) => {
  const w = await connect(t, { faults: lostTimes(1, isCredit) });
  const played = await w.link.playAudio(Buffer.alloc(960 * 10));
  assert.equal(played.bytes, 9600);
  assert.deepEqual(w.seen.down, []);
});

test('every fifth CREDIT lost: a long reply does not run out of credit, and the window is whole afterwards', async (t) => {
  let n = 0;
  const w = await connect(t, { faults: { fate: (dir, f) => (isCredit(dir, f) && ++n % 5 === 0 ? 'lose' : 'pass') } });
  const played = await w.link.playAudio(Buffer.alloc(960 * 300));
  assert.equal(played.bytes, 960 * 300);
  await until(() => w.link.credit === 12288, 'the whole window', 1500);
  assert.deepEqual(w.seen.down, []);
});

test('every CREDIT lost, with a PING only every 10 s: the bridge asks for a PONG while it waits, and that carries the total', async (t) => {
  const w = await connect(t, { clock: { pingEveryMs: 10_000, pongTimeoutMs: 20_000 }, faults: { fate: (dir, f) => (isCredit(dir, f) ? 'lose' : 'pass') } });
  const at = performance.now();
  const played = await w.link.playAudio(Buffer.alloc(960 * 36)); // three windows
  assert.equal(played.bytes, 960 * 36);
  assert.ok(performance.now() - at < 3000, `${Math.round(performance.now() - at)} ms`);
  assert.deepEqual(w.seen.down, []);
});

test('CREDIT totals: one repeated or out of order grants nothing twice, and the total may pass 2^32', () => {
  const c = new CreditGate();
  c.upTo(1000);
  c.upTo(3000); // the one in between was lost
  c.upTo(2000); // here it is, late
  c.upTo(3000);
  assert.equal(c.available, 3000);
  c.reset();
  assert.equal(c.available, 0);
  c.upTo(500);
  assert.equal(c.available, 500, 'counted from 0 again after a HELLO');
  const wrap = new CreditGate();
  for (const total of [0x7fffffff, 0xfffffff0, 16]) wrap.upTo(total);
  assert.equal(wrap.available, 2 ** 32 + 16);
});
