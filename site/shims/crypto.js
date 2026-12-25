// Random numbers, and a refusal of everything the sealed link needs: the demo's watch is in the same page and is not paired.
import { Buffer } from 'buffer';

const none = (what) => () => {
  throw new Error(`${what} is not part of this demo`);
};
export function randomBytes(n) {
  const b = Buffer.alloc(n);
  crypto.getRandomValues(b);
  return b;
}
export function randomUUID() {
  const h = randomBytes(16);
  h[6] = (h[6] & 0x0f) | 0x40;
  h[8] = (h[8] & 0x3f) | 0x80;
  return h.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}
export const randomInt = (a, b) => (b === undefined ? Math.floor(Math.random() * a) : a + Math.floor(Math.random() * (b - a)));
export const timingSafeEqual = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
export const createHash = none('hashing');
export const createHmac = none('signing');
export const hkdfSync = none('the pairing key');
export const createCipheriv = none('the sealed link');
export const createDecipheriv = none('the sealed link');
export default { randomBytes, randomUUID, randomInt, timingSafeEqual, createHash, createHmac, hkdfSync, createCipheriv, createDecipheriv };
