// What Node has everywhere and a browser has not. esbuild puts these in the place of the globals of the same name (inject in build.mjs).
import { Buffer as Bytes } from 'buffer';
import { callLocal } from './http.js';

// The package of that name knows no base64url.
const url = (s) => s.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const back = (s) => s.replaceAll('-', '+').replaceAll('_', '/');
const { toString } = Bytes.prototype;
const { from } = Bytes;
Bytes.prototype.toString = function (encoding, ...rest) {
  return encoding === 'base64url' ? url(toString.call(this, 'base64', ...rest)) : toString.call(this, encoding, ...rest);
};
Bytes.from = (value, encoding, length) => (encoding === 'base64url' ? from(back(value), 'base64') : from(value, encoding, length));
export const Buffer = Bytes;

export const process = {
  env: {},
  argv: ['walkie', 'demo'],
  pid: 1,
  platform: 'browser',
  arch: 'none',
  version: 'v24.0.0',
  versions: { node: '24.0.0' },
  execPath: 'walkie',
  exitCode: 0,
  cwd: () => '/',
  on: () => process,
  once: () => process,
  off: () => process,
  emitWarning: () => {},
  nextTick: (fn, ...args) => queueMicrotask(() => fn(...args)),
  stdin: { isTTY: false, on() {}, setEncoding() {} },
  stdout: { isTTY: false, write: () => true },
  stderr: { isTTY: false, write: () => true },
};

// Node's timers are objects that can be told not to keep the program alive.
class Timer {
  constructor(id) {
    this.id = id;
  }
  ref() {
    return this;
  }
  unref() {
    return this;
  }
  hasRef() {
    return true;
  }
}
const LONGEST = 2 ** 31 - 1;
const idOf = (t) => (t instanceof Timer ? t.id : t);
export const setTimeout = (fn, ms = 0, ...args) => new Timer(globalThis.setTimeout(fn, Math.min(ms, LONGEST), ...args));
export const setInterval = (fn, ms = 0, ...args) => new Timer(globalThis.setInterval(fn, Math.min(ms, LONGEST), ...args));
export const clearTimeout = (t) => globalThis.clearTimeout(idOf(t));
export const clearInterval = (t) => globalThis.clearInterval(idOf(t));
export const setImmediate = (fn, ...args) => setTimeout(fn, 0, ...args);
export const clearImmediate = clearTimeout;

// Nothing leaves the page: a request reaches one of the servers inside it or nobody.
export const fetch = (address, options) => (/^http:\/\/(?:127\.0\.0\.1|localhost):/.test(String(address)) ? callLocal(address, options) : Promise.reject(new TypeError('there is no network in this demo')));
