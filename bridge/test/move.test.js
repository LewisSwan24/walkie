// Gate M as far as a PC can take it: the whole bridge, the real transport choice (src/link/transport.js) and a real relay on
// localhost, with the S3 played twice over: once on the cable and once in the relay's room, both holding the same pairing key, as the
// one device would. The cable comes out between two turns and goes back in; the conversation with Claude goes on across both moves.
// What only the S3 can show (its own Wi-Fi, the radio, the battery) stays in docs/hardware-acceptance.zh-CN.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseTransport } from '../src/link/transport.js';
import { UI_STATE } from '../src/link/messages.js';
import { FakeS3, until } from './helpers/fake-s3.js';
import { relayedS3 } from './helpers/relay-s3.js';
import { speechPcm, world } from './helpers/world.js';

const KEY = Buffer.alloc(32, 0x42);
const replied = (s3, pattern) => s3.screens().some((s) => s.state === UI_STATE.REPLY && pattern.test(s.text ?? ''));

test('the cable comes out between turns: the bridge goes on over the relay in the same conversation, and back to USB when it is plugged in', async (t) => {
  const onRelay = new FakeS3({ proto: 2, master: KEY });
  const relayed = await relayedS3(t, onRelay, { master: KEY });
  const cable = { in: true, s3: null, opened: 0 };
  const status = [];
  const openPort = chooseTransport({
    findUsb: async () => (cable.in ? 'COM-FAKE' : null),
    openUsb: async () => {
      cable.opened += 1;
      cable.s3 = new FakeS3({ proto: 2, master: KEY });
      return cable.s3;
    },
    openRelay: () => relayed.openPort(),
    relayHost: () => relayed.host,
    status: (line) => status.push(line),
    pollMs: 100,
  });
  const w = await world(t, { said: ['你好', '再来一次', '第三句'], openPort, link: { master: KEY } });
  const first = cable.s3;
  assert.ok(first, 'the bridge started on the cable');

  first.take(speechPcm);
  await until(() => replied(first, /I heard: 你好 \(turn 1\)/), 'the first reply, on USB');

  cable.in = false;
  first.close();
  await until(() => w.bridge.link.ready && relayed.joined && onRelay.screens().length > 0, 'the link to come back over the relay');
  onRelay.take(speechPcm);
  await until(() => replied(onRelay, /I heard: 再来一次 \(turn 2\)/), 'the second reply, over the relay, in the same conversation');
  assert.equal(cable.opened, 1, 'the cable was not tried while it was out');

  cable.in = true;
  await until(() => cable.opened === 2 && w.bridge.link.ready, 'the link to move back to the cable');
  assert.ok(status.some((line) => /on USB: leaving the relay/.test(line)), `the move was said: ${JSON.stringify(status)}`);
  const second = cable.s3;
  second.take(speechPcm);
  await until(() => replied(second, /I heard: 第三句 \(turn 3\)/), 'the third reply, on USB again');
  assert.equal(w.lines.filter((l) => l.includes('[reply]')).length, 3, 'three turns of one conversation');
});
