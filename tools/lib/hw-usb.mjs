// The free USB part of docs/hardware-acceptance.zh-CN.md (steps 1 to 7) as one run: find the S3 and check that its port is free,
// build main and the branch under test, keep a copy of what the S3 holds now, then for each build (asking first) flash it, run the
// checks, and save what they printed. At the end it asks whether to keep the last build or put back what was there before.
// Every build is checked with the bridge and the tools of its own checkout, so that both ends of the link are the ones that belong together.
// Everything that touches the device comes in through `deps`, so tools/test/hw-usb.test.mjs runs it against a stand-in.
import path from 'node:path';
import { dropFaults } from './link-check.mjs';
import { OTADATA_ADDR, otadataImage } from './otadata.mjs';
import { assertAppImage, writeFlashArgs } from './writeflash.mjs';

export const APP1 = { addr: 0x340000, size: 0x330000 };
export const OTADATA_SIZE = 0x2000;
// A reply screen in Traditional Chinese: main's Simplified font lacks several of these characters and draws boxes for them.
export const TW_TEXT = '這是繁體中文：開關、語音、電腦';
// Two builds' counts of something that also happens by chance can only be told apart when the counts differ enough. This says so when a
// difference as large, one way, would come about at most 4 times in 100 if both builds were the same: 5 against 0, 8 against 1.
export function compareCounts(main, test) {
  const total = main + test;
  const few = Math.min(main, test);
  let ways = 1; // of choosing k out of total
  let sum = 1;
  for (let k = 1; k <= few; k++) sum += ways *= (total - k + 1) / k;
  if (sum / 2 ** total > 0.04) return 'inconclusive';
  return test < main ? 'fixed' : 'worse';
}

// What a checkout holds of the fixes this run is for. A build without one is not judged on it.
export const FIXES = {
  tail: { name: 'USB tail', file: 'firmware/src/HWCDC.cpp' },
  tw: { name: 'Traditional Chinese', file: 'firmware/src/screen.cpp', holds: 'efontTW_16' },
  resend: { name: 'lost messages come again', file: 'bridge/src/link/reliable.js' },
};
const NOT_IN_BUILD = 'not in this build';
const readFlash = (addr, size, file) => ['--before', 'default_reset', '--after', 'hard_reset', 'read_flash', `0x${addr.toString(16)}`, `0x${size.toString(16)}`, file];

// deps: run(cmd, args, {cwd}) -> {status, out}; runShown, the same but it shows the output as it comes and resolves with it; ask(question) -> answer; log(line); findPort() -> path or null; portFree(port) -> bool;
// esptool(port, args) and verifyLayout(port, dir), which throw when they fail; exists(file); read(file); write(file, data);
// copy(from, to); mkdir(dir); sleep(ms).
// builds: [{label, ref}], the first is the reference (main), the last the one under test. Resolves with the summary it
// also saves; its verdict is PASS, FAIL, or INCONCLUSIVE when nothing failed but the counts do not show whether the USB fix works, or the
// build holds none of the fixes. A check's `ok` is null for a note: the
// build does not hold what the check is about, or it is the reference that failed a gate, which is no fault of the build under test.
export async function runUsbAcceptance({ root, port, builds, opens = 200, gateH = false, gateP5 = false, evidence, deps }) {
  const { run, ask, log, esptool } = deps;
  const node = process.execPath;
  const summary = { port, started: new Date().toISOString(), builds: [], checks: [], restored: null, verdict: 'FAIL' };
  const check = (build, name, ok, detail = '') => {
    summary.checks.push({ build, name, ok, detail });
    log(line(summary.checks.at(-1)));
    return ok;
  };
  const line = (c) => `${c.ok === null ? 'NOTE' : c.ok ? 'PASS' : 'FAIL'} ${c.build}: ${c.name}${c.detail ? ` (${c.detail})` : ''}`;
  const save = () => {
    deps.write(path.join(evidence, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
    deps.write(path.join(evidence, 'summary.txt'), `${summary.checks.map(line).join('\n')}\nverdict: ${summary.verdict}\n`);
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

    // 2. Both builds, each from its own checkout of its ref, before anything is flashed. The checkouts are inside bridge/ because node looks
    // for packages in the folders above a file: that way they use this checkout's bridge/node_modules. A run that was cut off leaves them.
    for (const { label, ref } of builds) {
      const dir = path.join(root, 'bridge', '.hw', label);
      if (deps.exists(dir)) run('git', ['-C', root, 'worktree', 'remove', '--force', dir]);
      run('git', ['-C', root, 'worktree', 'prune']);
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
      const has = {};
      for (const [id, { file, holds }] of Object.entries(FIXES)) {
        const f = path.join(dir, ...file.split('/'));
        has[id] = deps.exists(f) && (!holds || deps.read(f).includes(holds));
      }
      summary.builds.push({ label, ref, sha, sizes, image: kept, dir, has });
    }
    const [ref, test] = [summary.builds[0], summary.builds.at(-1)];
    log(`${test.label} holds: ${Object.keys(FIXES).filter((id) => test.has[id]).map((id) => FIXES[id].name).join(', ') || 'none of the fixes this run is for'}`);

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

    // 5. The comparison with the reference that two of the fixes need.
    const comparable = (id) => {
      if (test.has[id] && !ref.has[id]) return true;
      check(test.label, FIXES[id].name, null, test.has[id] ? `${ref.label} has it too, so there is nothing to compare` : NOT_IN_BUILD);
      return false;
    };
    if (ref !== test && ref.flashed && test.flashed) {
      if (comparable('tail') && ref.opens && test.opens) {
        summary.tail = compareCounts(ref.opens.cut, test.opens.cut);
        check(test.label, `${FIXES.tail.name}: no more opens with a frame cut short than ${ref.label}`, summary.tail !== 'worse', `${ref.label} ${ref.opens.cut}/${ref.opens.opens}, ${test.label} ${test.opens.cut}/${test.opens.opens}`);
        if (summary.tail === 'inconclusive') log(`These counts do not show whether the USB fix works (5 on ${ref.label} against 0 on ${test.label} would); run again with --opens ${opens * 2}.`);
      }
      if (comparable('tw')) {
        const [refPng, testPng] = [ref, test].map((x) => path.join(evidence, `tw-${x.label}.png`));
        if (deps.exists(refPng) && deps.exists(testPng)) {
          check(test.label, `${FIXES.tw.name}: the screen is not the one ${ref.label} draws`, !deps.read(refPng).equals(deps.read(testPng)));
          log(`Look at both: ${refPng} should have boxes, ${testPng} should have none.`);
        }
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
    const judged = Object.values(test.has).some(Boolean);
    if (summary.checks.every((c) => c.ok !== false) && allRan) summary.verdict = summary.tail === 'inconclusive' || !judged ? 'INCONCLUSIVE' : 'PASS';
    return save();
  } catch (err) {
    check('-', 'the run', false, err.message);
    if (backedUp && !summary.restored) log(`To put back what the S3 held: node tools/hw-usb.mjs restore "${evidence}" --port ${port}`);
    return save();
  } finally {
    for (const dir of worktrees) run('git', ['-C', root, 'worktree', 'remove', '--force', dir]);
  }

  async function checks(build) {
    const { label, dir, has } = build;
    const nodeRun = (name, args) => {
      const r = run(node, args, { cwd: dir });
      dump(`${label}-${name}`, r.out);
      return r;
    };
    const devRun = (name, args) => nodeRun(name, [path.join(dir, 'bridge', 'bin', 'walkie-dev.js'), ...args, '--port', port]);
    // One of the checks in tools/link-check.mjs, which comes from this checkout and uses the bridge of the build's.
    const linkCheck = (mode, args = []) => {
      const r = nodeRun(mode, [path.join(root, 'tools', 'link-check.mjs'), mode, '--bridge', path.join(dir, 'bridge'), '--port', port, ...args]);
      const said = /^RESULT (.*)$/m.exec(r.out);
      return r.status === 0 && said ? JSON.parse(said[1]) : null;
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
    log(`${label}: opening the port ${opens} times, about ${Math.ceil((opens * 1.1) / 60)} minutes`);
    build.opens = linkCheck('opens', ['--runs', String(opens)]);
    check(label, `the port opened ${opens} times`, Boolean(build.opens) && build.opens.silent * 20 <= opens, build.opens ? `a frame cut short in ${build.opens.cut}, another damaged in ${build.opens.damaged}, no answer in ${build.opens.silent}` : `see ${label}-opens.log`);
    const snap = path.join(evidence, `tw-${label}.png`);
    const ui = devRun('tw-snap', ['ui', 'reply', TW_TEXT, '--snap', snap]);
    check(label, 'Traditional Chinese screen saved', ui.status === 0 && deps.exists(snap), snap);

    // Keys and answers with frames thrown away: judged on a build that sends them again, only counted on one that does not.
    const d = linkCheck('drops');
    const counted = d && `${d.arrived} of ${d.presses} presses arrived with ${d.dropped} frames dropped, ${d.twice} twice`;
    const faults = !d ? [`see ${label}-drops.log`] : has.resend ? dropFaults(d) : [];
    if (d) log(`${label}: ${counted}`);
    if (has.resend || !d) check(label, `${FIXES.resend.name}: each press exactly once with frames dropped`, faults.length === 0, faults.join('; ') || counted);
    else check(label, FIXES.resend.name, null, `${NOT_IN_BUILD}; ${counted}`);
    build.drops = d;

    const gate = async (name, file) => {
      const r = await deps.runShown(node, [path.join(dir, 'tools', `${file}.mjs`), '--port', port], { cwd: dir }); // it says which key to press
      dump(`${label}-${file}`, r.out);
      const failed = (r.out.match(/^FAIL .*$/gm) ?? [`exit code ${r.status}`]).join(' | ').slice(0, 300);
      const judged = build === summary.builds.at(-1);
      check(label, name, r.status === 0 || (judged ? false : null), r.status === 0 ? '' : failed);
      if (!has.resend) return;
      const n = /^gate \w+ messages.*?: (\d+) confirmed by the S3.*?, (\d+) taken from it/m.exec(r.out);
      check(label, `${name} went over the new messages`, Boolean(n) && Number(n[1]) > 0 && Number(n[2]) > 0, n ? `${n[1]} confirmed by the S3, ${n[2]} taken from it` : 'the gate did not say');
    };
    if (gateH) await gate('gate H', 'gate-h');
    if (gateP5 && build === summary.builds.at(-1)) {
      await ask('Gate P5 needs two key presses on the S3 (side key, then front key), each within 35 s. Press Enter when you are ready. ');
      await gate('gate P5', 'gate-p5');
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
