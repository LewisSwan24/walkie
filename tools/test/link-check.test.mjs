// tools/lib/link-check.mjs with the real Link against a stand-in S3 that has a screen and keys: what it counts, and what it calls a fault.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { TakeCollector } from '../../bridge/src/audio/takes.js';
import { tone } from '../../bridge/src/audio/tone.js';
import * as frame from '../../bridge/src/link/frame.js';
import { Link } from '../../bridge/src/link/link.js';
import * as messages from '../../bridge/src/link/messages.js';
import { patternBytes } from '../../bridge/src/link/pattern.js';
import { FakeS3 } from '../../bridge/test/helpers/fake-s3.js';
import { badChunk, checkDrops, checkOpens, dropFaults } from '../lib/link-check.mjs';

const kit = { Link, TakeCollector, tone, frame, messages };
const { TYPE } = frame;
const { BUTTON, KEY, TEST_OP, UI_STATE, parseApprovalReq, parseTestKeys, parseUi } = messages;
const resends = TYPE.RELIABLE !== undefined;
const onlyWithResends = resends ? {} : { skip: 'this checkout\'s bridge does not send messages again' };

// Screens and keys as walkie's firmware has them, as far as the check goes. `twice`: it answers each approval two times.
class S3WithScreen extends FakeS3 {
  #read = 0;
  #under = 'idle';
  #approval = null;
  #shown = 'idle';
  constructor({ twice = false, ...options } = {}) {
    super({ proto: 2, ...options });
    this.twice = twice;
  }
  write(buf) {
    super.write(buf);
    for (; this.#read < this.sent.length; this.#read++) this.#act(this.sent[this.#read]);
    return true;
  }
  #log(line) {
    this.feed(TYPE.LOG, Buffer.from(line));
  }
  #show() {
    const now = this.#approval === null ? this.#under : 'approval';
    if (now !== this.#shown) setImmediate(() => this.#log(`screen ${now}`));
    this.#shown = now;
  }
  #act(f) {
    if (f.type === TYPE.UI) {
      const { state } = parseUi(f.payload);
      this.#under = Object.keys(UI_STATE).find((k) => UI_STATE[k] === state).toLowerCase();
      this.#show();
    } else if (f.type === TYPE.APPROVAL_REQ) {
      this.#approval = parseApprovalReq(f.payload).id;
      this.#show();
    } else if (f.type === TYPE.TEST && f.payload[0] === TEST_OP.KEYS) {
      const { mask } = parseTestKeys(f.payload).steps[0];
      setTimeout(() => this.#pressed(mask), 10);
    } else if (f.type === TYPE.TEST && f.payload[0] === TEST_OP.UP_PATTERN) {
      setImmediate(() => this.take(patternBytes(0, f.payload.readUInt16LE(1) * 320)));
    }
  }
  #pressed(mask) {
    if (this.#approval !== null) {
      for (let n = this.twice ? 2 : 1; n > 0; n--) this.answer(this.#approval, mask === KEY.FRONT);
      this.#approval = null;
      this.#show();
    } else if (this.#under === 'confirm' && mask === KEY.SIDE) this.button(BUTTON.CANCEL);
  }
}

test('drops: with one frame in ten lost, a bridge that sends messages again gets every press once, the takes end and the sound plays', onlyWithResends, async () => {
  const r = await checkDrops(kit, async () => new S3WithScreen({ reliable: true }), { presses: 20 });
  assert.deepEqual(dropFaults(r), [], JSON.stringify(r));
  assert.deepEqual([r.arrived, r.missing, r.twice, r.wrong, r.ends, r.credit, r.down], [20, 0, 0, 0, 3, 'played', 0]);
  assert.ok(r.dropped >= 5 && r.resends.again > 0, JSON.stringify(r));
});

test('drops: an S3 whose firmware does not have the new messages is a fault, though the bridge does', onlyWithResends, async () => {
  const r = await checkDrops(kit, async () => new S3WithScreen({ reliable: false }), { presses: 4, waitMs: 300 });
  assert.match(dropFaults(r).join('; '), /did not use the new messages/);
});

test('drops: an answer that comes two times is counted and is a fault', async () => {
  const r = await checkDrops(kit, async () => new S3WithScreen({ reliable: resends, twice: true }), { presses: 4 });
  assert.ok(r.twice >= 1, JSON.stringify(r));
  assert.notDeepEqual(dropFaults(r), []);
});

test('drops: a bridge that does not send messages again loses some, and the count says so', { skip: resends && 'this checkout\'s bridge sends them again' }, async () => {
  const r = await checkDrops(kit, async () => new S3WithScreen(), { presses: 20 });
  assert.ok(r.missing > 0, JSON.stringify(r));
  assert.equal(r.resends, null);
  assert.deepEqual(dropFaults(r), ['this bridge does not send messages again']);
});

// A port whose first frame after the open comes out as `spoil` makes it.
function spoilt(s3, spoil) {
  const port = new EventEmitter();
  let first = true;
  s3.on('data', (wire) => {
    port.emit('data', first ? spoil(wire) : wire);
    first = false;
  });
  s3.on('close', () => port.emit('close'));
  port.write = (b) => s3.write(b);
  port.close = () => s3.close();
  return port;
}

test('opens: counts the opens with a frame cut short, wherever the pieces of the stream fall, and not text or other damage', async () => {
  const cut = (wire) => Buffer.concat([wire.subarray(0, wire.length - 12), Buffer.from([0])]);
  const damaged = (wire) => Buffer.from(wire.map((b, i) => (i === wire.length - 4 ? (b === 0x55 ? 0x56 : 0x55) : b)));
  const text = (wire) => Buffer.concat([Buffer.from('[123456][E][Preferences.cpp:503] getBytesLength(): NOT_FOUND\r\n'), wire]);
  const kinds = [cut, (w) => w, damaged, text, cut, (w) => w];
  let n = 0;
  const r = await checkOpens(kit, async () => spoilt(new S3WithScreen(), kinds[n++]), { opens: 6, watchMs: 40, settleMs: 1 });
  assert.deepEqual(r, { opens: 6, cut: 2, damaged: 1, silent: 0 });
});

test('a frame cut anywhere, even to a few bytes, is told from text and from other damage', () => {
  const wire = [...frame.encodeFrame({ type: TYPE.PONG, seq: 235, payload: Buffer.alloc(36, 7) })].filter((b) => b !== 0);
  for (const len of [3, 8, 20, wire.length - 1]) assert.equal(badChunk(wire.slice(0, len)), 'cut', `${len} bytes`);
  assert.equal(badChunk(wire.map((b, i) => (i === 20 ? 9 : b))), 'damaged');
  assert.equal(badChunk([...Buffer.from('ESP-ROM:esp32s3')]), 'text');
});
