// tools/lib/hw-usb.mjs against a stand-in S3: what it flashes and when, what it asks, what it keeps, and what it reports. Nothing here
// opens a port or runs esptool, git or PlatformIO: the stand-in answers for all of them and remembers what it was asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { APP1, compareUploads, restore, runUsbAcceptance } from '../lib/hw-usb.mjs';

const ROOT = '/repo';
// An ESP32-S3 app image as far as writeFlashArgs looks (magic 0xE9, chip id 9 at byte 12), carrying a word that says which it is.
const espImage = (what) => {
  const head = Buffer.alloc(16);
  head[0] = 0xe9;
  head.writeUInt16LE(9, 12);
  return Buffer.concat([head, Buffer.from(what)]);
};
// What a written file says: the word in an app image, or the text of any other file.
const said = (file) => {
  const b = readFileSync(file);
  return (b[0] === 0xe9 ? b.subarray(16) : b).toString('latin1').replace(/\xff+$/, '').slice(0, 40);
};

// The stand-in. `answers` are what the person types, in order. `upFails` is how many of the 20 uploads fail on each build.
function standIn(t, { answers = [], port = 'COM8', found = port, free = true, buildFails = null, upFails = { main: 6, test: 0 }, app1Blank = false, layout = null, twSame = false, writeFails = false } = {}) {
  const evidence = mkdtempSync(path.join(tmpdir(), 'walkie-hwusb-'));
  t.after(() => rmSync(evidence, { recursive: true, force: true }));
  const flashed = []; // what each esptool write put where, in order
  const reads = [];
  const asked = [];
  const lines = [];
  let onS3 = 'before';
  let upCount = 0;
  const deps = {
    pio: 'pio',
    run(cmd, args) {
      if (cmd === 'git' && args.includes('worktree') && args.includes('add')) {
        mkdirSync(args.at(-2), { recursive: true });
        return { status: 0, out: '' };
      }
      if (cmd === 'git' && args.includes('rev-parse')) return { status: 0, out: `${path.basename(args[1]).replace('src-', '')}0123456789abcdef\n` };
      if (cmd === 'git') return { status: 0, out: '' };
      if (cmd === 'pio') {
        const label = path.basename(path.dirname(args[2])).replace('src-', '');
        if (label === buildFails) return { status: 1, out: 'error: compilation failed' };
        const bin = path.join(args[2], '.pio', 'build', 'sticks3');
        mkdirSync(bin, { recursive: true });
        writeFileSync(path.join(bin, 'firmware.bin'), espImage(`image of ${label}`));
        return { status: 0, out: `RAM:   [===  ]  32.4% (used 1 bytes)\nFlash: [==== ]  ${label === 'test' ? '61.6' : '43.8'}% (used 2 bytes)\nSUCCESS` };
      }
      const [, , what, ...rest] = [cmd, ...args];
      const snap = rest.includes('--snap') ? rest[rest.indexOf('--snap') + 1] : null;
      if (/walkie-dev/.test(args[0])) {
        if (what === 'ping') return { status: 0, out: 'PONG' };
        if (what === 'selftest') return { status: 0, out: 'selftest ok' };
        if (what === 'loopback' && rest[0] === 'all') return { status: 0, out: 'up: identical\ndown: CRC matches\nPASS' };
        if (what === 'loopback' && rest[0] === 'up') {
          upCount++;
          const bad = (upCount - 1) % 20 < upFails[onS3];
          return bad ? { status: 1, out: 'up: 10200 of 10240 bytes, DIFFERENT; 15 frames\nFAIL' } : { status: 0, out: 'up: 10240 of 10240 bytes, identical; 16 frames\nPASS' };
        }
        if (what === 'ui') {
          writeFileSync(snap, twSame ? 'boxes' : `screen on ${onS3}`);
          return { status: 0, out: '' };
        }
      }
      if (/gate-h|gate-p5/.test(args[0])) return { status: 0, out: 'every scene held' };
      return { status: 99, out: `the stand-in does not know ${cmd} ${args.join(' ')}` };
    },
    ask: async (q) => {
      asked.push(q);
      return answers.shift() ?? '';
    },
    log: (line) => lines.push(line),
    findPort: async () => found,
    portFree: async () => free,
    esptool(p, args) {
      assert.equal(p, port);
      if (args.includes('read_flash')) {
        const held = `held ${args.at(-3)}`;
        writeFileSync(args.at(-1), Number(args.at(-3)) !== APP1.addr ? Buffer.concat([Buffer.from(held), Buffer.alloc(0x2000 - held.length, 0xff)]) : app1Blank ? Buffer.alloc(64, 0xff) : espImage(held));
        reads.push(args.at(-3));
        return;
      }
      if (writeFails) throw new Error('esptool failed (exit 2)');
      const writes = [];
      for (let i = 0; i < args.length - 1; i++) if (/^0x[0-9a-f]+$/i.test(args[i]) && existsSync(args[i + 1])) writes.push([args[i], said(args[i + 1])]);
      flashed.push(writes);
      const app = writes.find(([a]) => Number(a) === APP1.addr);
      if (app) onS3 = /image of (\w+)/.exec(app[1])?.[1] ?? 'before';
      else if (writes.some(([a]) => Number(a) === 0xe000) && /held/.test(writes.at(-1)[1])) onS3 = 'before';
    },
    verifyLayout(p) {
      assert.equal(p, port);
      if (layout) throw new Error(layout);
    },
    read: (file) => readFileSync(file),
    exists: existsSync,
    write: (file, data) => writeFileSync(file, data),
    copy: copyFileSync,
    mkdir: (dir) => mkdirSync(dir, { recursive: true }),
    sleep: async () => {},
  };
  const go = (extra = {}) => runUsbAcceptance({ root: ROOT, port, builds: [{ label: 'main', ref: 'origin/main' }, { label: 'test', ref: 'fw-pr10' }], evidence, deps, ...extra });
  return { evidence, deps, go, flashed, reads, asked, lines, get onS3() { return onS3; } };
}

test('a whole run: both builds, a copy of what the S3 held, a yes before each flash, the checks, and the fix compared with main', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', 'k'] });
  const summary = await s.go();
  assert.equal(summary.verdict, 'PASS', JSON.stringify(summary.checks.filter((c) => !c.ok)));
  assert.equal(s.asked.filter((q) => /^Flash /.test(q)).length, 2, 'asked before each flash');
  assert.deepEqual(s.reads, ['0x340000', '0xe000'], 'app1 and otadata were read before the first write');
  assert.deepEqual(s.flashed.map((w) => w.map(([addr, what]) => [addr, what.slice(0, 14)])), [[['0x340000', 'image of main'], ['0xe000', s.flashed[0][1][1].slice(0, 14)]], [['0x340000', 'image of test'], ['0xe000', s.flashed[1][1][1].slice(0, 14)]]]);
  assert.equal(s.onS3, 'test', 'kept, as asked');
  assert.equal(summary.restored, false);
  const tail = summary.checks.find((c) => /USB tail/.test(c.name));
  assert.deepEqual([tail.ok, tail.detail], [true, 'main 6/20, test 0/20']);
  for (const f of ['summary.txt', 'summary.json', 'tw-main.png', 'tw-test.png', 'firmware-main.bin', 'firmware-test.bin', 'main-loopback-up.log', 'test-selftest.log', 'build-test.log']) assert.ok(existsSync(path.join(s.evidence, f)), f);
  assert.match(readFileSync(path.join(s.evidence, 'summary.txt'), 'utf8'), /verdict: PASS/);
  assert.deepEqual(summary.builds.map((b) => b.sizes[1]), ['Flash: [==== ] 43.8% (used 2 bytes)', 'Flash: [==== ] 61.6% (used 2 bytes)']);
});

test('no yes, no flash: a no (or just Enter) for each build writes nothing and reads nothing', async (t) => {
  const s = standIn(t, { answers: ['n', ''] });
  const summary = await s.go();
  assert.deepEqual([s.flashed.length, s.reads.length], [0, 0]);
  assert.equal(summary.verdict, 'FAIL', 'nothing was checked on the S3, so it is no pass');
  assert.ok(!s.asked.some((q) => /Keep /.test(q)), 'nothing to keep or put back');
});

test('putting back: anything but k at the end writes back the app1 and otadata that were read at the start', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', ''] });
  const summary = await s.go();
  assert.equal(summary.restored, true);
  const last = s.flashed.at(-1);
  assert.deepEqual(last, [['0x340000', 'held 0x340000'], ['0xe000', 'held 0xe000']]);
  assert.equal(s.onS3, 'before');
});

test('putting back when app1 held no app: only otadata is written back, so the S3 boots what it booted before', async (t) => {
  const s = standIn(t, { answers: ['y', 'n', 'r'], app1Blank: true });
  const summary = await s.go();
  assert.equal(summary.restored, true);
  assert.deepEqual(s.flashed.at(-1), [['0xe000', 'held 0xe000']]);
  assert.equal(s.onS3, 'before');
});

test('uploads: a fix is only called one with none failed against five or more on main', () => {
  assert.deepEqual([[6, 0], [5, 0], [4, 0], [0, 0], [6, 1], [1, 1], [0, 1]].map(([m, x]) => compareUploads(m, x)), ['fixed', 'fixed', 'inconclusive', 'inconclusive', 'inconclusive', 'inconclusive', 'worse']);
});

test('counts that do not show whether the fix works are INCONCLUSIVE, not a PASS', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', 'k'], upFails: { main: 1, test: 0 } });
  assert.equal((await s.go()).verdict, 'INCONCLUSIVE');
  assert.match(s.lines.join('\n'), /run again with more --rounds/);
});

test('only one of the two builds flashed is no PASS: there is nothing to compare', async (t) => {
  const s = standIn(t, { answers: ['n', 'y', 'k'] });
  assert.equal((await s.go()).verdict, 'FAIL');
});

test('the same Traditional Chinese screen on both builds is a FAIL', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', 'k'], twSame: true });
  const summary = await s.go();
  assert.deepEqual([summary.checks.filter((c) => !c.ok).map((c) => c.name), summary.verdict], [['Traditional Chinese: the screen is not the one main draws'], 'FAIL']);
});

test('a partition table that is not walkie\'s stops the run before anything is written', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', 'k'], layout: 'not the one walkie expects' });
  const summary = await s.go();
  assert.deepEqual([summary.verdict, s.flashed.length], ['FAIL', 0]);
  assert.throws(() => restore({ port: 'COM8', evidence: s.evidence, deps: { ...s.deps, exists: () => true } }), /not the one walkie expects/);
});

test('a flash that breaks off says how to put back what was there, and the copy is kept', async (t) => {
  const s = standIn(t, { answers: ['y'], writeFails: true });
  const summary = await s.go();
  assert.equal(summary.verdict, 'FAIL');
  assert.match(s.lines.join('\n'), /To put back what the S3 held: node tools\/hw-usb\.mjs restore/);
  assert.ok(existsSync(path.join(s.evidence, 'backup-app1.bin')));
});

test('more failed uploads on the build under test than on main are a FAIL, with both counts', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', 'k'], upFails: { main: 1, test: 2 } });
  const summary = await s.go();
  const tail = summary.checks.find((c) => /USB tail/.test(c.name));
  assert.deepEqual([tail.ok, tail.detail, summary.verdict], [false, 'main 1/20, test 2/20', 'FAIL']);
});

test('before anything is built or flashed: no S3, an S3 on another port, or a port that is taken stops the run', async (t) => {
  for (const [opts, said] of [
    [{ found: null }, /an S3 is on USB/],
    [{ found: 'COM5' }, /it is on COM8.*found on COM5/],
    [{ free: false }, /nothing else holds the port/],
  ]) {
    const s = standIn(t, opts);
    const summary = await s.go();
    assert.equal(summary.verdict, 'FAIL');
    assert.match(s.lines.join('\n'), said);
    assert.deepEqual([s.flashed.length, s.reads.length, s.asked.length, summary.builds.length], [0, 0, 0, 0]);
  }
});

test('a build that fails stops the run before the S3 is touched, and its log is kept', async (t) => {
  const s = standIn(t, { buildFails: 'test', answers: ['y', 'y'] });
  const summary = await s.go();
  assert.equal(summary.verdict, 'FAIL');
  assert.deepEqual([s.flashed.length, s.reads.length, s.asked.length], [0, 0, 0]);
  assert.match(readFileSync(path.join(s.evidence, 'build-test.log'), 'utf8'), /compilation failed/);
});

test('gates H and P5 run on the reference build only when asked, and P5 waits for the person first', async (t) => {
  const s = standIn(t, { answers: ['y', '', 'y', 'k'] });
  const summary = await s.go({ gateH: true, gateP5: true });
  assert.deepEqual(summary.checks.filter((c) => /gate/.test(c.name)).map((c) => [c.build, c.name, c.ok]), [['main', 'gate H', true], ['main', 'gate P5', true]]);
  assert.ok(s.asked.some((q) => /Gate P5 needs two key presses/.test(q)));
});

test('restore on its own refuses a folder with no backup in it', async (t) => {
  const s = standIn(t);
  assert.throws(() => restore({ port: 'COM8', evidence: s.evidence, deps: s.deps }), /no backup/);
  assert.equal(s.flashed.length, 0);
});
