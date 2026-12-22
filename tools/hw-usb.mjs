// The free USB steps of docs/hardware-acceptance.zh-CN.md (1 to 7) in one run, with the S3 on the cable: tools/lib/hw-usb.mjs says
// what it does. It asks before every flash and, at the end, whether to put back what the S3 held before. No API is called.
// Usage: node tools/hw-usb.mjs --test <ref> [--main <ref>] [--port COMx] [--rounds n] [--gate-h] [--gate-p5] [--out dir]
//        node tools/hw-usb.mjs restore <dir> [--port COMx]      puts back what a run kept in <dir>
// Exit code 0 when every check passed, 1 when one did not, 2 for a usage error, 3 when
// nothing failed but the upload counts do not show whether the USB fix works. What each step printed is kept in the run's folder
// (hw-results/<time>/ by default): summary.txt, summary.json, one log per check, the two screen PNGs and the two firmware images.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { verifyLayout } from './lib/device.mjs';
import { PIO, esptool } from './lib/esptool.mjs';
import { RESTORED, restore, runUsbAcceptance } from './lib/hw-usb.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const USAGE = `usage: node tools/hw-usb.mjs --test <ref> [--main <ref>] [--port COMx] [--rounds n] [--gate-h] [--gate-p5] [--out dir]
       node tools/hw-usb.mjs restore <dir> [--port COMx]`;

function parse(argv) {
  const o = { port: process.env.WALKIE_PORT ?? 'COM8', main: 'origin/main', test: null, rounds: 20, gateH: false, gateP5: false, out: null, rest: [] };
  const value = (i, name) => {
    const v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) throw new Error(`${name} needs a value`);
    return v;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--port') o.port = value(i++, a);
    else if (a === '--main') o.main = value(i++, a);
    else if (a === '--test') o.test = value(i++, a);
    else if (a === '--out') o.out = value(i++, a);
    else if (a === '--rounds') o.rounds = Number(value(i++, a));
    else if (a === '--gate-h') o.gateH = true;
    else if (a === '--gate-p5') o.gateP5 = true;
    else if (a.startsWith('-')) throw new Error(`unknown option ${a}`);
    else o.rest.push(a);
  }
  if (!/^COM\d+$/i.test(o.port)) throw new Error(`--port must be COMn, not ${o.port}`);
  if (!(Number.isInteger(o.rounds) && o.rounds > 0)) throw new Error('--rounds must be a whole number above 0');
  if (o.rest[0] === 'restore') {
    if (o.rest.length !== 2) throw new Error('restore needs the folder of a run');
  } else if (o.rest.length || !o.test) throw new Error('--test <ref> names the build under test, e.g. --test origin/fw/usb-tail-and-tw-font');
  return o;
}

let opts;
try {
  opts = parse(process.argv.slice(2));
} catch (err) {
  console.error(`${err.message}\n${USAGE}`);
  process.exit(2);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
const deps = {
  pio: PIO,
  run: (cmd, args, { cwd } = {}) => {
    const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    return { status: r.error ? -1 : r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}${r.error ? r.error.message : ''}` };
  },
  ask: (q) => rl.question(q),
  log: (line) => console.log(line),
  findPort: async () => (await import('../bridge/src/link/serial.js')).findS3Port(),
  portFree: async (port) => {
    const { openS3Port } = await import('../bridge/src/link/serial.js');
    try {
      const p = await openS3Port(port);
      await new Promise((resolve) => p.close(resolve));
      return true;
    } catch {
      return false;
    }
  },
  esptool,
  verifyLayout,
  read: (file) => readFileSync(file),
  exists: existsSync,
  write: (file, data) => writeFileSync(file, data),
  copy: copyFileSync,
  mkdir: (dir) => mkdirSync(dir, { recursive: true }),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

try {
  if (opts.rest[0] === 'restore') {
    console.log(RESTORED(restore({ port: opts.port, evidence: path.resolve(opts.rest[1]), deps })));
  } else {
    const evidence = path.resolve(opts.out ?? path.join(root, 'hw-results', new Date().toISOString().replace(/[:.]/g, '-')));
    const summary = await runUsbAcceptance({
      root,
      port: opts.port,
      builds: [
        { label: 'main', ref: opts.main },
        { label: 'test', ref: opts.test },
      ],
      rounds: opts.rounds,
      gateH: opts.gateH,
      gateP5: opts.gateP5,
      evidence,
      deps,
    });
    console.log(`\n${summary.verdict}: everything is in ${evidence}`);
    process.exitCode = { PASS: 0, INCONCLUSIVE: 3 }[summary.verdict] ?? 1;
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  rl.close();
}
