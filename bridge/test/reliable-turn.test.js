// The whole bridge with frames going missing on the way: a turn with an approval, on the cable and through a relay on localhost, where the
// first copy of every message that must arrive is lost, in both directions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TYPE } from '../src/link/frame.js';
import { UI_STATE } from '../src/link/messages.js';
import { until } from './helpers/fake-s3.js';
import { speechPcm, world } from './helpers/world.js';

const KEY = Buffer.alloc(32, 0x42);

// Loses every other RELIABLE frame of each direction, starting with the first: each message needs a second copy.
function loseFirstCopies() {
  const count = { up: 0, down: 0 };
  return { fate: (dir, f) => (f.type === TYPE.RELIABLE && count[dir]++ % 2 === 0 ? 'lose' : 'pass') };
}

for (const [where, relay] of [['on the cable', false], ['through a relay', true]]) {
  test(`${where}, a turn whose screens, approval, answer and end of playback are each lost once goes on without the timeout`, async (t) => {
    const w = await world(t, { said: ['!write note.txt'], relay, faults: loseFirstCopies(), s3: { proto: 2, master: KEY, reliable: true }, link: { master: KEY } });
    w.s3.take(speechPcm);
    await until(() => w.s3.frames(TYPE.APPROVAL_REQ).length === 1, 'the approval on the S3');
    const at = performance.now();
    w.s3.answer(w.s3.screens().find((s) => s.approval).approval.id, true);
    await until(() => w.s3.screens().some((s) => s.state === UI_STATE.REPLY && s.text === 'Created note.txt.'), 'Claude to go on');
    assert.ok(performance.now() - at < 5000, 'the answer did not wait for the 10 s deny of this test');
    await until(() => w.s3.audioDown().ended, 'the spoken reply to reach the S3');
    assert.equal(w.s3.frames(TYPE.APPROVAL_REQ).length, 1, 'the approval was shown once');
    assert.equal(w.s3.refused.length, 0);
    assert.ok(!w.lines.some((l) => /gave up/.test(l)), w.lines.filter((l) => /gave up/.test(l)).join('\n'));
  });
}
