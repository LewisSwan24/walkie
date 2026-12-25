// The part of node:fs that the bridge uses, over files kept in memory: the demo's projects and walkie's own data live and end with the page.
import { Buffer } from 'buffer';
import { EventEmitter } from 'events';
import path from 'path-browserify';

const nodes = new Map([['/', { dir: true, at: Date.now() }]]); // path -> {dir} or {data: Buffer}

const fail = (code, p) => Object.assign(new Error(`${code}: ${p}`), { code, path: p });
const full = (p) => path.resolve('/', p instanceof URL ? decodeURIComponent(p.pathname) : String(p));
const has = (p) => nodes.has(p);
function get(p) {
  const node = nodes.get(full(p));
  if (!node) throw fail('ENOENT', full(p));
  return node;
}
function fileOf(p) {
  const node = get(p);
  if (node.dir) throw fail('EISDIR', full(p));
  return node;
}
const bytes = (data, encoding) => (typeof data === 'string' ? Buffer.from(data, typeof encoding === 'string' ? encoding : (encoding?.encoding ?? 'utf8')) : Buffer.from(data));
const statOf = (node) => ({
  size: node.dir ? 0 : node.data.length,
  mtimeMs: node.at,
  mtime: new Date(node.at),
  ino: 0,
  isDirectory: () => Boolean(node.dir),
  isFile: () => !node.dir,
  isSymbolicLink: () => false,
});

export const existsSync = (p) => has(full(p));
export const statSync = (p) => statOf(get(p));
export const lstatSync = statSync;
export function realpathSync(p) {
  get(p);
  return full(p);
}
realpathSync.native = realpathSync;

export function mkdirSync(p, { recursive = false } = {}) {
  const at = full(p);
  if (has(at)) {
    if (recursive && nodes.get(at).dir) return;
    throw fail('EEXIST', at);
  }
  const up = path.dirname(at);
  if (!has(up)) {
    if (!recursive) throw fail('ENOENT', at);
    mkdirSync(up, { recursive });
  }
  nodes.set(at, { dir: true, at: Date.now() });
}

export function mkdtempSync(prefix) {
  const at = `${full(prefix)}${Math.random().toString(36).slice(2, 8).padEnd(6, 'x')}`;
  mkdirSync(at, { recursive: true });
  return at;
}

export function readFileSync(p, options) {
  const { data } = fileOf(p);
  const encoding = typeof options === 'string' ? options : options?.encoding;
  return encoding ? data.toString(encoding) : Buffer.from(data);
}

export function writeFileSync(p, data, options) {
  const at = full(p);
  if (!has(path.dirname(at))) throw fail('ENOENT', at);
  if (nodes.get(at)?.dir) throw fail('EISDIR', at);
  if (options?.flag === 'wx' && has(at)) throw fail('EEXIST', at);
  const more = options?.flag === 'a' && has(at) ? [nodes.get(at).data] : [];
  nodes.set(at, { data: Buffer.concat([...more, bytes(data, options)]), at: Date.now() });
}
export const appendFileSync = (p, data) => writeFileSync(p, data, { flag: 'a' });

export function readdirSync(p, options) {
  const at = full(p);
  if (!get(at).dir) throw fail('ENOTDIR', at);
  const start = at === '/' ? '/' : `${at}/`;
  const names = [...nodes.keys()].filter((k) => k !== '/' && k.startsWith(start) && !k.slice(start.length).includes('/')).map((k) => k.slice(start.length));
  return options?.withFileTypes ? names.map((name) => ({ name, parentPath: at, ...statOf(nodes.get(start + name)) })) : names;
}

export function rmSync(p, { recursive = false, force = false } = {}) {
  const at = full(p);
  if (!has(at)) {
    if (force) return;
    throw fail('ENOENT', at);
  }
  if (nodes.get(at).dir && !recursive) throw fail('EISDIR', at);
  for (const k of [...nodes.keys()]) if (k === at || k.startsWith(`${at}/`)) nodes.delete(k);
}
export const unlinkSync = (p) => {
  fileOf(p);
  nodes.delete(full(p));
};

export function renameSync(from, to) {
  const [a, b] = [full(from), full(to)];
  get(a);
  for (const [k, node] of [...nodes]) {
    if (k !== a && !k.startsWith(`${a}/`)) continue;
    nodes.delete(k);
    nodes.set(b + k.slice(a.length), node);
  }
}
export const copyFileSync = (from, to) => writeFileSync(to, fileOf(from).data);

// Open files: a number, and where the next read begins.
const open = new Map();
let next = 3;
export function openSync(p) {
  open.set(next, { node: fileOf(p), at: 0 });
  return next++;
}
export const closeSync = (fd) => void open.delete(fd);
export const fstatSync = (fd) => statOf(open.get(fd).node);
export function readSync(fd, buffer, offset = 0, length = buffer.length - offset, position = null) {
  const f = open.get(fd);
  const from = position ?? f.at;
  const n = Math.max(0, Math.min(length, f.node.data.length - from));
  buffer.set(f.node.data.subarray(from, from + n), offset);
  if (position === null) f.at += n;
  return n;
}

// The bridge only follows a conversation with it, and looks again by itself now and then.
export const watch = () => Object.assign(new EventEmitter(), { close() {}, unref() {} });

export async function* createReadStream(p) {
  yield fileOf(p).data;
}

export const promises = {
  readFile: async (p, options) => readFileSync(p, options),
  writeFile: async (p, data, options) => writeFileSync(p, data, options),
  mkdtemp: async (prefix) => mkdtempSync(prefix),
  mkdir: async (p, options) => mkdirSync(p, options),
  rm: async (p, options) => rmSync(p, options),
  stat: async (p) => statSync(p),
  readdir: async (p, options) => readdirSync(p, options),
};
export default { existsSync, statSync, lstatSync, realpathSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, appendFileSync, readdirSync, rmSync, unlinkSync, renameSync, copyFileSync, openSync, closeSync, fstatSync, readSync, watch, createReadStream, promises };
