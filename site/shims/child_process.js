// There are no other programs in a browser: each one asked for is one that is not installed, which the bridge knows how to live with.
// All but git, a small part of which is in git.js.
import { EventEmitter } from 'events';
import { git } from './git.js';

const missing = (name) => Object.assign(new Error(`spawn ${name} ENOENT`), { code: 'ENOENT' });
function gone(name) {
  const child = Object.assign(new EventEmitter(), { pid: undefined, stdin: Object.assign(new EventEmitter(), { write() {}, end() {} }), stdout: new EventEmitter(), stderr: new EventEmitter(), kill: () => false, unref() {} });
  setTimeout(() => child.listenerCount('error') && child.emit('error', missing(name)));
  return child;
}
export function execFile(name, ...rest) {
  const done = rest.find((x) => typeof x === 'function');
  if (name === 'git' && done) return git(rest[0], rest.find((x) => x && typeof x === 'object' && !Array.isArray(x)) ?? {}, done);
  const child = gone(name);
  child.on('error', (err) => done?.(err, '', ''));
  return child;
}
export const exec = execFile;
export const spawn = gone;
export const spawnSync = (name) => ({ error: missing(name), status: null, stdout: '', stderr: '' });
export function execFileSync(name) {
  throw missing(name);
}
export default { execFile, execFileSync, exec, spawn, spawnSync };
