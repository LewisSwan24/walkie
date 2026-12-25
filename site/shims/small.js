// The little that the bridge takes from node:os, node:util, node:url, node:net and node:readline, and from serialport.
import { EventEmitter } from 'events';

export const homedir = () => '/home';
export const tmpdir = () => '/tmp';
export const hostname = () => 'demo';
export const networkInterfaces = () => ({});
export const platform = () => 'browser';
export const release = () => '';
export const EOL = '\n';

export const promisify = (fn) => (...args) => new Promise((resolve, reject) => fn(...args, (err, value) => (err ? reject(err) : resolve(value))));

export const fileURLToPath = (url) => new URL(url).pathname;
export const pathToFileURL = (p) => new URL(`file://${p}`);

const none = () => {
  throw new Error('not part of this demo');
};
export const createServer = () => Object.assign(new EventEmitter(), { listen: none, close() {} });
export const createConnection = none;
export const connect = none;

export const createInterface = none;

export class SerialPort {
  constructor() {
    none();
  }
  static list = async () => [];
}
export default { homedir, tmpdir, hostname, networkInterfaces, platform, release, EOL, promisify, fileURLToPath, pathToFileURL, createServer, createConnection, connect, createInterface };
