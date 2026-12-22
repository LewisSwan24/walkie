// tools/lib/hw-usb.mjs against a stand-in S3: what it flashes and when, what it asks, what it keeps, and what it reports. Nothing here
// opens a port or runs esptool, git or PlatformIO: the stand-in answers for all of them and remembers what it was asked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { APP1, compareCounts, restore, runUsbAcceptance } from '../lib/hw-usb.mjs';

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

// The stand-in. `answers` are what the person types, in order. `cut` is how many opens of the
// port have a frame cut short on each build; `fixes` is which fixes each build's checkout holds; `drops` replaces parts of what the check with
// dropped frames finds; `gates` replaces what a gate prints.
function standIn(t, { answers = [], port = 'COM8', found = port, free = true, buildFails = null, cut = { main: 7, test: 0 }, silent = 0, fixes = { main: [], test: ['tail', 'tw', 'resend'] }, drops = {}, gates = {}, app1Blank = false, layout = null, twSame = false, writeFails = false } = {}) {
  const evidence = mkdtempSync(path.join(tmpdir(), 'walkie-hwusb-'));
  const root = path.join(evidence, 'repo');
  t.after(() => rmSync(evidence, { recursive: true, force: true }));
  const ran = []; // every node command: [the build on the S3, the script, its arguments]
  const put = (file, text) => {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  const flashed = []; // what each esptool write put where, in order
  const reads = [];
  const asked = [];
  const shown = []; // what ran with its output on the screen
  const lines = [];
  let onS3 = 'before';
  const deps = {
    pio: 'pio',
    run(cmd, args) {
      if (cmd === 'git' && args.includes('worktree') && args.includes('add')) {
        const dir = args.at(-2);
        const has = fixes[path.basename(dir)];
        put(path.join(dir, 'firmware', 'src', 'screen.cpp'), has.includes('tw') ? 'canvas.setFont(&fonts::efontTW_16)' : 'canvas.setFont(&fonts::efontCN_16)');
        if (has.includes('tail')) put(path.join(dir, 'firmware', 'src', 'HWCDC.cpp'), '');
        if (has.includes('resend')) put(path.join(dir, 'bridge', 'src', 'link', 'reliable.js'), '');
        return { status: 0, out: '' };
      }
      if (cmd === 'git' && args.includes('rev-parse')) return { status: 0, out: `${path.basename(args[1])}0123456789abcdef\n` };
      if (cmd === 'git') return { status: 0, out: '' };
      if (cmd === 'pio') {
        const label = path.basename(path.dirname(args[2]));
        if (label === buildFails) return { status: 1, out: 'error: compilation failed' };
        const bin = path.join(args[2], '.pio', 'build', 'sticks3');
        mkdirSync(bin, { recursive: true });
        writeFileSync(path.join(bin, 'firmware.bin'), espImage(`image of ${label}`));
        return { status: 0, out: `RAM:   [===  ]  32.4% (used 1 bytes)\nFlash: [==== ]  ${label === 'test' ? '61.6' : '43.8'}% (used 2 bytes)\nSUCCESS` };
      }
      const [, , what, ...rest] = [cmd, ...args];
      ran.push([onS3, path.relative(root, args[0]).replaceAll('\\', '/'), args.slice(1)]);
      const snap = rest.includes('--snap') ? rest[rest.indexOf('--snap') + 1] : null;
      if (/walkie-dev/.test(args[0])) {
        if (what === 'ping') return { status: 0, out: 'PONG' };
        if (what === 'selftest') return { status: 0, out: 'selftest ok' };
        if (what === 'loopback' && rest[0] === 'all') return { status: 0, out: 'up: identical\ndown: CRC matches\nPASS' };
        if (what === 'ui') {
          writeFileSync(snap, twSame ? 'boxes' : `screen on ${onS3}`);
          return { status: 0, out: '' };
        }
      }
      const resend = onS3 !== 'before' && fixes[onS3].includes('resend');
      if (/link-check/.test(args[0]) && what === 'opens') return { status: 0, out: `[link] up\nRESULT ${JSON.stringify({ opens: Number(rest.at(-1)), cut: cut[onS3], damaged: 1, silent })}\n` };
      if (/link-check/.test(args[0])) {
        const all = { presses: 40, arrived: 40, missing: 0, twice: 0, wrong: 0, dropped: 30, down: 0, resends: { confirmed: 90, again: 20, taken: 41, repeats: 3 }, ends: 3, credit: 'played' };
        const some = { ...all, arrived: 33, missing: 7, resends: null, ends: null, credit: null };
        return { status: 0, out: `RESULT ${JSON.stringify(resend ? { ...all, ...drops } : some)}\n` };
      }
      const name = /gate-(h|p5)/.exec(args[0])?.[1];
      if (name) {
        const messages = resend ? `gate ${name.toUpperCase()} messages: 40 confirmed by the S3 (0 sent again), 14 taken from it (0 came again)\n` : '';
        return gates[name] ?? { status: 0, out: `PASS a scene\n${messages}gate ${name.toUpperCase()}: every scene held\n` };
      }
      return { status: 99, out: `the stand-in does not know ${cmd} ${args.join(' ')}` };
    },
    runShown: async (cmd, args) => {
      shown.push(path.basename(args[0]));
      return deps.run(cmd, args);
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
  const go = (extra = {}) => runUsbAcceptance({ root, port, builds: [{ label: 'main', ref: 'origin/main' }, { label: 'test', ref: 'fw-pr10' }], evidence, deps, ...extra });
  return { root, evidence, deps, go, ran, shown, flashed, reads, asked, lines, get onS3() { return onS3; } };
}

test('a whole run: both builds, a copy of what the S3 held, a yes before each flash, the checks, and the fix compared with main', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', 'k'] });
  const summary = await s.go();
  assert.equal(summary.verdict, 'PASS', JSON.stringify(summary.checks.filter((c) => c.ok === false)));
  assert.equal(s.asked.filter((q) => /^Flash /.test(q)).length, 2, 'asked before each flash');
  assert.deepEqual(s.reads, ['0x340000', '0xe000'], 'app1 and otadata were read before the first write');
  assert.deepEqual(s.flashed.map((w) => w.map(([addr, what]) => [addr, what.slice(0, 14)])), [[['0x340000', 'image of main'], ['0xe000', s.flashed[0][1][1].slice(0, 14)]], [['0x340000', 'image of test'], ['0xe000', s.flashed[1][1][1].slice(0, 14)]]]);
  assert.equal(s.onS3, 'test', 'kept, as asked');
  assert.equal(summary.restored, false);
  const tail = summary.checks.find((c) => /USB tail/.test(c.name));
  assert.deepEqual([tail.ok, tail.detail], [true, 'main 7/200, test 0/200']);
  assert.match(s.lines.join('\n'), /test holds: USB tail, Traditional Chinese, lost messages come again/);
  for (const f of ['summary.txt', 'summary.json', 'tw-main.png', 'tw-test.png', 'firmware-main.bin', 'firmware-test.bin', 'main-opens.log', 'test-drops.log', 'test-selftest.log', 'build-test.log']) assert.ok(existsSync(path.join(s.evidence, f)), f);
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

test('an S3 that does not answer when the port is opened is a FAIL, though no frame was cut short; one or two in 200 are let pass', async (t) => {
  for (const [silent, verdict] of [[200, 'FAIL'], [11, 'FAIL'], [2, 'PASS']]) assert.equal((await standIn(t, { answers: ['y', 'y', 'k'], silent }).go()).verdict, verdict, `${silent}`);
});

test('two counts are only told apart when the difference is too large for chance, either way', () => {
  const said = (pairs) => pairs.map(([m, x]) => compareCounts(m, x));
  assert.deepEqual(said([[5, 0], [8, 1], [30, 14]]), ['fixed', 'fixed', 'fixed']);
  assert.deepEqual(said([[0, 5], [1, 8]]), ['worse', 'worse']);
  assert.deepEqual(said([[4, 0], [0, 0], [6, 1], [1, 1], [0, 1], [0, 4], [7, 7]]), Array(7).fill('inconclusive'));
});

test('counts that do not show whether the fix works are INCONCLUSIVE, not a PASS', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', 'k'], cut: { main: 1, test: 0 } });
  assert.equal((await s.go()).verdict, 'INCONCLUSIVE');
  assert.match(s.lines.join('\n'), /run again with --opens 400/);
});

test('only one of the two builds flashed is no PASS: there is nothing to compare', async (t) => {
  const s = standIn(t, { answers: ['n', 'y', 'k'] });
  assert.equal((await s.go()).verdict, 'FAIL');
});

test('the same Traditional Chinese screen on both builds is a FAIL', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', 'k'], twSame: true });
  const summary = await s.go();
  assert.deepEqual([summary.checks.filter((c) => c.ok === false).map((c) => c.name), summary.verdict], [['Traditional Chinese: the screen is not the one main draws'], 'FAIL']);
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

test('clearly more opens with a cut frame on the build under test than on main are a FAIL, with both counts', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', 'k'], cut: { main: 1, test: 9 } });
  const summary = await s.go();
  const tail = summary.checks.find((c) => /USB tail/.test(c.name));
  assert.deepEqual([tail.ok, tail.detail, summary.verdict], [false, 'main 1/200, test 9/200', 'FAIL']);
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

test('gates: only when asked, H on both builds, P5 on the one under test after the person is ready, and both must have used the new messages', async (t) => {
  const without = standIn(t, { answers: ['y', 'y', 'k'] });
  assert.ok(!(await without.go()).checks.some((c) => /gate/.test(c.name)));
  const s = standIn(t, { answers: ['y', 'y', '', 'k'] });
  const summary = await s.go({ gateH: true, gateP5: true });
  assert.deepEqual(summary.checks.filter((c) => /gate/.test(c.name)).map((c) => [c.build, c.name, c.ok]), [
    ['main', 'gate H', true], ['test', 'gate H', true], ['test', 'gate H went over the new messages', true], ['test', 'gate P5', true], ['test', 'gate P5 went over the new messages', true]]);
  assert.deepEqual(s.shown, ['gate-h.mjs', 'gate-h.mjs', 'gate-p5.mjs'], 'the person sees which key to press');
  assert.deepEqual([s.asked.length, s.asked.filter((q) => /Gate P5 needs two key presses/.test(q)).length], [4, 1]);
  assert.equal(summary.verdict, 'PASS');
});

test('a gate that fails says which scene, and one that never used the new messages is a FAIL', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', '', 'k'], gates: { h: { status: 1, out: 'PASS a\nFAIL the approval: buttons none\n' }, p5: { status: 0, out: 'gate P5 messages, sealed: 0 confirmed by the S3, 0 taken from it\n' } } });
  const summary = await s.go({ gateH: true, gateP5: true });
  const failed = summary.checks.filter((c) => c.ok === false && c.build === 'test');
  assert.deepEqual(failed.map((c) => [c.name, c.detail]), [
    ['gate H', 'FAIL the approval: buttons none'], ['gate H went over the new messages', 'the gate did not say'], ['gate P5 went over the new messages', '0 confirmed by the S3, 0 taken from it']]);
  assert.deepEqual(summary.checks.filter((c) => c.build === 'main' && /gate/.test(c.name)).map((c) => c.ok), [null], 'on main it is only a note');
  assert.equal(summary.verdict, 'FAIL');
});

test('each build is checked with the bridge and the gates of its own checkout', async (t) => {
  const s = standIn(t, { answers: ['y', 'y', '', 'k'] });
  await s.go({ gateH: true, gateP5: true });
  for (const [on, script, args] of s.ran) {
    if (script === 'tools/link-check.mjs') assert.equal(args[args.indexOf('--bridge') + 1], path.join(s.root, 'bridge', '.hw', on, 'bridge'));
    else assert.ok(script.startsWith(`bridge/.hw/${on}/`), `${script} ran with ${on} on the S3`);
  }
  assert.ok(s.ran.some(([, script]) => /gate-p5/.test(script)));
});

test('a press that is lost, or comes two times, with frames dropped is a FAIL on a build that sends messages again', async (t) => {
  for (const [drops, said] of [[{ arrived: 39, missing: 1 }, /39 of 40 arrived, 1 missing/], [{ twice: 1 }, /1 twice/], [{ ends: 2 }, /2 of 3 takes/], [{ credit: 'credit stalled for 5 s' }, /credit stalled/]]) {
    const s = standIn(t, { answers: ['y', 'y', 'k'], drops });
    const summary = await s.go();
    const c = summary.checks.find((x) => x.build === 'test' && /lost messages/.test(x.name));
    assert.deepEqual([c.ok, summary.verdict], [false, 'FAIL']);
    assert.match(c.detail, said);
  }
});

test('a fix that the build does not hold is "not in this build", not a FAIL, and the others are still judged', async (t) => {
  const absent = (summary) => summary.checks.filter((c) => c.build === 'test' && c.ok === null).map((c) => `${c.name}: ${c.detail.split(';')[0]}`);
  const s10 = standIn(t, { answers: ['y', 'y', '', 'k'], fixes: { main: [], test: ['tail', 'tw'] } });
  const only10 = await s10.go({ gateH: true, gateP5: true });
  assert.deepEqual([absent(only10), only10.verdict], [['lost messages come again: not in this build'], 'PASS']);
  const s13 = standIn(t, { answers: ['y', 'y', 'k'], fixes: { main: [], test: ['resend'] }, cut: { main: 3, test: 9 }, twSame: true });
  const only13 = await s13.go();
  assert.deepEqual([absent(only13), only13.verdict], [['USB tail: not in this build', 'Traditional Chinese: not in this build'], 'PASS']);
  assert.match(readFileSync(path.join(s13.evidence, 'summary.txt'), 'utf8'), /NOTE test: USB tail \(not in this build\)/);
});

test('a build with none of the fixes is INCONCLUSIVE, and a fix that main holds too is not compared', async (t) => {
  const none = await standIn(t, { answers: ['y', 'y', 'k'], fixes: { main: [], test: [] } }).go();
  assert.equal(none.verdict, 'INCONCLUSIVE');
  const both = await standIn(t, { answers: ['y', 'y', 'k'], fixes: { main: ['tail', 'tw'], test: ['tail', 'tw', 'resend'] }, cut: { main: 0, test: 0 }, twSame: true }).go();
  assert.deepEqual([both.verdict, both.checks.filter((c) => /has it too/.test(c.detail)).length], ['PASS', 2]);
});

test('restore on its own refuses a folder with no backup in it', async (t) => {
  const s = standIn(t);
  assert.throws(() => restore({ port: 'COM8', evidence: s.evidence, deps: s.deps }), /no backup/);
  assert.equal(s.flashed.length, 0);
});
