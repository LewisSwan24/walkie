// The free USB part of docs/hardware-acceptance.zh-CN.md (steps 1 to 7) as one run: find the S3 and check that its port is free,
// build main and the branch under test, keep a copy of what the S3 holds now, then for each build (asking first) flash it, run the
// checks, and save what they printed. At the end it asks whether to keep the last build or put back what was there before.
// Everything that touches the device comes in through `deps`, so tools/test/hw-usb.test.mjs runs it against a stand-in.
import path from 'node:path';
import { OTADATA_ADDR, otadataImage } from './otadata.mjs';
import { assertAppImage, writeFlashArgs } from './writeflash.mjs';

export const APP1 = { addr: 0x340000, size: 0x330000 };
export const OTADATA_SIZE = 0x2000;
// A reply screen in Traditional Chinese: main's Simplified font lacks several of these characters and draws boxes for them.
export const TW_TEXT = '這是繁體中文：開關、語音、電腦';
// The two builds' failed uploads can only be told apart by counts: an upload also fails when a frame is damaged on the way, which is a
// separate, known fault (docs/STATUS.md). No failures against 5 or more on main would come about by chance about 3 times in 100.
export const MIN_MAIN_FAILS = 5;
export function compareUploads(mainFails, testFails) {
  if (testFails > mainFails) return 'worse';
  return testFails === 0 && mainFails >= MIN_MAIN_FAILS ? 'fixed' : 'inconclusive';
}
const readFlash = (addr, size, file) => ['--before', 'default_reset', '--after', 'hard_reset', 'read_flash', `0x${addr.toString(16)}`, `0x${size.toString(16)}`, file];

// deps: run(cmd, args, {cwd}) -> {status, out}; ask(question) -> answer; log(line); findPort() -> path or null; portFree(port) -> bool;
// esptool(port, args) and verifyLayout(port, dir), which throw when they fail; exists(file); read(file); write(file, data);
// copy(from, to); mkdir(dir); sleep(ms).
// builds: [{label, ref}], the first is the reference (main), the last the one under test. Resolves with the summary it
// also saves; its verdict is PASS, FAIL, or INCONCLUSIVE when nothing failed but the uploads do not show whether the fix works.
export async function runUsbAcceptance({ root, port, builds, rounds = 20, gateH = false, gateP5 = false, evidence, deps }) {
  const { run, ask, log, esptool } = deps;
  const node = process.execPath;
  const dev = path.join(root, 'bridge', 'bin', 'walkie-dev.js');
  const summary = { port, started: new Date().toISOString(), builds: [], checks: [], restored: null, verdict: 'FAIL' };
  const check = (build, name, ok, detail = '') => {
    summary.checks.push({ build, name, ok, detail });
    log(`${ok ? 'PASS' : 'FAIL'} ${build}: ${name}${detail ? ` (${detail})` : ''}`);
    return ok;
  };
  const save = () => {
    deps.write(path.join(evidence, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
    deps.write(path.join(evidence, 'summary.txt'), `${summary.checks.map((c) => `${c.ok ? 'PASS' : 'FAIL'} ${c.build}: ${c.name}${c.detail ? ` (${c.detail})` : ''}`).join('\n')}\nverdict: ${summary.verdict}\n`);
    return summary;
  };
  const dump = (name, out) => deps.write(path.join(evidence, `${name}.log`), out ?? '');
  deps.mkdir(evidence);
  const worktrees = [];
  let backedUp = false;

  try {
    // 1. The S3 and its port, before anything is built.
    const found = await deps.findPort();
    if (!check('-', 'an S3 is on USB', Boolean(found), found ?? 'no 303A:1001 device')) return save();
    if (!check('-', `it is on ${port}`, found.toUpperCase() === port.toUpperCase(), `found on ${found}`)) return save();
    if (!check('-', 'nothing else holds the port', await deps.portFree(port), 'stop walkie, walkie-dev and the gates first')) return save();

    // 2. Both builds, each from its own checkout of its ref, before anything is flashed.
    for (const { label, ref } of builds) {
      const dir = path.join(evidence, `src-${label}`);
      worktrees.push(dir);
      const wt = run('git', ['-C', root, 'worktree', 'add', '--detach', dir, ref]);
      if (wt.status !== 0) {
        dump(`worktree-${label}`, wt.out);
        check(label, `check out ${ref}`, false, 'see worktree log');
        return save();
      }
      const sha = run('git', ['-C', dir, 'rev-parse', 'HEAD']).out.trim();
      const b = run(deps.pio, ['run', '-d', path.join(dir, 'firmware'), '-e', 'sticks3']);
      dump(`build-${label}`, b.out);
      const sizes = (b.out.match(/^(RAM|Flash):.*$/gm) ?? []).map((l) => l.replace(/\s+/g, ' ').trim());
      const image = path.join(dir, 'firmware', '.pio', 'build', 'sticks3', 'firmware.bin');
      if (!check(label, `build ${ref} (${sha.slice(0, 7)})`, b.status === 0 && deps.exists(image), sizes.join('; ') || `see build-${label}.log`)) return save();
      const kept = path.join(evidence, `firmware-${label}.bin`);
      deps.copy(image, kept);
      summary.builds.push({ label, ref, sha, sizes, image: kept });
    }

    // 3. What the S3 holds now: app1 and otadata, so that it can be put back exactly.
    const backup = () => {
      if (backedUp) return;
      deps.verifyLayout(port, evidence);
      esptool(port, readFlash(APP1.addr, APP1.size, path.join(evidence, 'backup-app1.bin')));
      esptool(port, readFlash(OTADATA_ADDR, OTADATA_SIZE, path.join(evidence, 'backup-otadata.bin')));
      backedUp = true;
      summary.backup = { app1: path.join(evidence, 'backup-app1.bin'), otadata: path.join(evidence, 'backup-otadata.bin') };
      log(`kept what the S3 held: ${evidence}`);
    };

    // 4. Each build: asked, flashed, checked.
    let flashed = null;
    for (const build of summary.builds) {
      const { label, image } = build;
      const yes = /^y(es)?$/i.test(String(await ask(`Flash ${label} (${build.ref}, ${build.sha.slice(0, 7)}) into app1 on ${port} and select it? [y/N] `)).trim());
      if (!yes) {
        log(`${label} not flashed: you said no`);
        build.flashed = false;
        continue;
      }
      backup();
      const ota = path.join(evidence, 'otadata-app1.bin');
      deps.write(ota, otadataImage('app1'));
      esptool(port, writeFlashArgs([{ addr: APP1.addr, file: image }, { addr: OTADATA_ADDR, file: ota }]));
      build.flashed = true;
      flashed = label;
      await checks(build);
    }

    // 5. The comparison the two fixes are for.
    const [ref, test] = [summary.builds[0], summary.builds.at(-1)];
    if (ref !== test && Number.isInteger(ref.upFails) && Number.isInteger(test.upFails)) {
      summary.uploads = compareUploads(ref.upFails, test.upFails);
      check(test.label, `USB tail: no more failed uploads than ${ref.label}`, summary.uploads !== 'worse', `${ref.label} ${ref.upFails}/${rounds}, ${test.label} ${test.upFails}/${rounds}`);
      if (summary.uploads === 'inconclusive') log(`These counts do not show whether the USB fix works (that takes 0 on ${test.label} and ${MIN_MAIN_FAILS} or more on ${ref.label}); run again with more --rounds.`);
      const [refPng, testPng] = [ref, test].map((x) => path.join(evidence, `tw-${x.label}.png`));
      if (deps.exists(refPng) && deps.exists(testPng)) {
        check(test.label, `Traditional Chinese: the screen is not the one ${ref.label} draws`, !deps.read(refPng).equals(deps.read(testPng)));
        log(`Look at both: ${refPng} should have boxes, ${testPng} should have none.`);
      }
    }

    // 6. Keep it, or put back what was there.
    if (flashed) {
      const keep = /^k(eep)?$/i.test(String(await ask(`Keep ${flashed} on the S3 (k), or put back what was there before (R)? `)).trim());
      if (!keep) {
        const back = restore({ port, evidence, deps });
        summary.restored = true;
        log(RESTORED(back));
      } else summary.restored = false;
    }
    const allRan = summary.builds.every((b) => b.flashed);
    if (summary.checks.every((c) => c.ok) && allRan) summary.verdict = summary.uploads === 'inconclusive' ? 'INCONCLUSIVE' : 'PASS';
    return save();
  } catch (err) {
    check('-', 'the run', false, err.message);
    if (backedUp && !summary.restored) log(`To put back what the S3 held: node tools/hw-usb.mjs restore "${evidence}" --port ${port}`);
    return save();
  } finally {
    for (const dir of worktrees) run('git', ['-C', root, 'worktree', 'remove', '--force', dir]);
  }

  async function checks(build) {
    const { label } = build;
    const devRun = (name, args) => {
      const r = run(node, [dev, ...args, '--port', port], { cwd: root });
      dump(`${label}-${name}`, r.out);
      return r;
    };
    let up = false;
    for (let i = 0; i < 20 && !up; i++) {
      await deps.sleep(1000);
      up = devRun('ping', ['ping', '1']).status === 0;
    }
    if (!check(label, 'walkie answers after the flash', up)) return;
    const self = devRun('selftest', ['selftest']);
    check(label, 'selftest', self.status === 0 && /selftest ok/.test(self.out));
    const all = devRun('loopback-all', ['loopback', 'all']);
    check(label, 'loopback all', all.status === 0 && /\bPASS\b/.test(all.out));
    let fails = 0;
    const lines = [];
    for (let i = 1; i <= rounds; i++) {
      const r = run(node, [dev, 'loopback', 'up', '--port', port], { cwd: root });
      const line = (r.out.match(/^up: .*$/m) ?? [`up: no result (exit ${r.status})`])[0];
      lines.push(`${i}: ${line}`);
      if (r.status !== 0 || !/identical/.test(line)) fails++;
    }
    dump(`${label}-loopback-up`, lines.join('\n'));
    build.upFails = fails;
    check(label, `loopback up x${rounds}`, true, `${fails} failed`);
    const snap = path.join(evidence, `tw-${label}.png`);
    const ui = devRun('tw-snap', ['ui', 'reply', TW_TEXT, '--snap', snap]);
    check(label, 'Traditional Chinese screen saved', ui.status === 0 && deps.exists(snap), snap);
    if (build === summary.builds[0] && gateH) {
      const h = run(node, [path.join(root, 'tools', 'gate-h.mjs'), '--port', port], { cwd: root });
      dump(`${label}-gate-h`, h.out);
      check(label, 'gate H', h.status === 0);
    }
    if (build === summary.builds[0] && gateP5) {
      await ask('Gate P5 needs two key presses on the S3 (side key, then front key), each within 35 s. Press Enter when you are ready. ');
      const p = run(node, [path.join(root, 'tools', 'gate-p5.mjs'), '--port', port], { cwd: root });
      dump(`${label}-gate-p5`, p.out);
      check(label, 'gate P5', p.status === 0);
    }
  }
}

export const RESTORED = ({ app1 }) =>
  app1 ? 'put back what the S3 held before' : 'app1 held no app before, so only the choice of app was put back; the last build is still in app1, not selected';

// Puts back app1 and otadata as they were before the run, so the S3 boots what it booted then. An app1 that held no app (erased
// flash) cannot be written back as one, and need not be: otadata alone then points the S3 back at what it ran.
export function restore({ port, evidence, deps }) {
  const app1 = path.join(evidence, 'backup-app1.bin');
  const ota = path.join(evidence, 'backup-otadata.bin');
  if (!deps.exists(app1) || !deps.exists(ota)) throw new Error(`no backup in ${evidence}`);
  deps.verifyLayout(port, evidence);
  let app = true;
  try {
    assertAppImage(app1);
  } catch {
    app = false;
  }
  deps.esptool(port, writeFlashArgs([...(app ? [{ addr: APP1.addr, file: app1 }] : []), { addr: OTADATA_ADDR, file: ota }]));
  return { app1: app };
}
