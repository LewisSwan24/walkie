// Whether the firmware on the S3 is older than the one that lies in this checkout. It is only said; writing it stays with them
// (node tools/flash.mjs).
import { readFileSync } from 'node:fs';

const HERE = new URL('../../../firmware/src/version.h', import.meta.url);

export function checkoutVersion(read = readFileSync) {
  try {
    return /WALKIE_VERSION\s+"(\d+\.\d+\.\d+)"/.exec(read(HERE, 'utf8'))?.[1] ?? null;
  } catch {
    return null; // a bridge without the firmware beside it
  }
}

// The version it could have, or null when there is none newer, or one of the two is no version ("demo").
let known; // read once: the state asks often
export function newerFirmware(on, here = (known ??= [checkoutVersion()])[0]) {
  const parts = (v) => (/^\d+\.\d+\.\d+$/.test(v ?? '') ? v.split('.').map(Number) : null);
  const [a, b] = [parts(on), parts(here)];
  if (!a || !b) return null;
  const at = b.findIndex((n, i) => n !== a[i]);
  return at >= 0 && b[at] > a[at] ? here : null;
}
