// snap [--out file.png]: what the S3's screen shows right now, as a PNG. The firmware reads its own display back (TEST SNAP) and
// sends it in chunks of a few rows; link/snap.js puts them together. Without --out the file goes to bridge/snaps/ with the time in its
// name. ui and press take --snap file.png to look at the screen they have just changed: the screen only lasts while a bridge
// is pinging, so another process could not.
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { takeSnap } from '../link/snap.js';
import { connect } from './connect.js';
import { encodePng } from './png.js';

export { assembleSnap, takeSnap } from '../link/snap.js';

const DEFAULT_DIR = fileURLToPath(new URL('../../snaps/', import.meta.url));

// The screen, written to `file` as a PNG; resolves the file.
export async function snapTo(link, file, options) {
  const { width, height, rgb } = await takeSnap(link, options);
  mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  writeFileSync(file, encodePng(width, height, rgb));
  console.log(`snap: ${width}x${height} -> ${file}`);
  return file;
}

// connectFn and `options` ({timeoutMs, dir}) are for tests.
export default async function snap(args, opts, connectFn = connect, { timeoutMs, dir = DEFAULT_DIR } = {}) {
  const file = opts.out ?? path.join(dir, `snap-${new Date().toISOString().replace(/[:.]/g, '-')}.png`);
  const link = await connectFn(opts);
  try {
    await snapTo(link, file, { timeoutMs });
  } finally {
    link.close();
  }
}
