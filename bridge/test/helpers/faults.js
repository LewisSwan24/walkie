// A bad cable: the port of a stand-in S3 with frames lost, damaged, repeated or held back past the next one on their way, in both
// directions. Every write and every 'data' of a FakeS3 is one whole frame, which is what this works on. `lose`, `damage`, `repeat` and
// `reorder` are chances from 0 to 1, drawn from a seeded generator, so a run can be repeated. `fate(dir, frame)` instead decides frame by
// frame: 'lose', 'damage', 'repeat', 'hold', or anything else to let it through. `counts` says what was done.
import { EventEmitter } from 'node:events';
import { FrameDecoder } from '../../src/link/decoder.js';

export function faultyPort(s3, { seed = 1, lose = 0, damage = 0, repeat = 0, reorder = 0, fate = null } = {}) {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0; // mulberry32
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
  const draw = () => {
    let x = random();
    for (const [what, chance] of [['lose', lose], ['damage', damage], ['repeat', repeat], ['hold', reorder]]) {
      if (x < chance) return what;
      x -= chance;
    }
    return 'pass';
  };
  const port = new EventEmitter();
  port.counts = { frames: 0, lose: 0, damage: 0, repeat: 0, hold: 0 };
  const lane = (dir, deliver) => {
    let held = null;
    return (wire) => {
      const buf = Buffer.from(wire);
      const what = fate ? fate(dir, new FrameDecoder().push(buf)[0]) : draw();
      port.counts.frames++;
      if (what in port.counts) port.counts[what]++;
      if (what === 'lose') return;
      if (what === 'damage') {
        const at = 1 + Math.floor(random() * (buf.length - 2));
        buf[at] = buf[at] === 0x55 ? 0xaa : 0x55; // never 0x00, so it stays one chunk, whose CRC (or COBS) is wrong
      }
      if (what === 'hold' && held === null) {
        held = buf;
        return;
      }
      deliver(buf);
      if (what === 'repeat') deliver(buf);
      if (held !== null) {
        const late = held;
        held = null;
        deliver(late);
      }
    };
  };
  const down = lane('down', (wire) => s3.write(wire));
  const up = lane('up', (wire) => port.emit('data', wire));
  s3.on('data', up);
  s3.on('close', () => port.emit('close'));
  port.write = (wire) => {
    down(wire);
    return true;
  };
  port.close = () => s3.close();
  return port;
}
