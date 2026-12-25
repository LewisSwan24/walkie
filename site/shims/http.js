// node:http without a network: a server listens on a number, and callLocal() hands it a request in the same page. That is how the demo's
// Claude asks for permission, through the very code that answers the real one.
import { Buffer } from 'buffer';
import { EventEmitter } from 'events';

const servers = new Map(); // port -> server
let nextPort = 40_000;

class Server extends EventEmitter {
  constructor(handler) {
    super();
    if (handler) this.on('request', handler);
  }
  listen(port, ...rest) {
    this.port = Number(port) || nextPort++;
    const done = rest.find((x) => typeof x === 'function');
    if (servers.has(this.port)) {
      queueMicrotask(() => this.emit('error', Object.assign(new Error('EADDRINUSE'), { code: 'EADDRINUSE' })));
      return this;
    }
    servers.set(this.port, this);
    queueMicrotask(() => {
      done?.();
      this.emit('listening');
    });
    return this;
  }
  address() {
    return { port: this.port, address: '127.0.0.1', family: 'IPv4' };
  }
  close(done) {
    if (servers.get(this.port) === this) servers.delete(this.port);
    if (done) queueMicrotask(done);
    return this;
  }
  closeAllConnections() {}
  closeIdleConnections() {}
  unref() {
    return this;
  }
}

export const createServer = (a, b) => new Server(typeof a === 'function' ? a : b);
export const request = () => {
  throw new Error('there is no network in this demo');
};

// What fetch(url, options) is for one of the servers above, with a stream for a body that goes on. It rejects when nobody listens there or
// `signal` aborts before the answer begins.
export function callLocal(url, { method = 'GET', headers = {}, body = '', signal = null } = {}) {
  return new Promise((resolve, reject) => {
    const { port, host, pathname, search } = new URL(url);
    const server = servers.get(Number(port));
    if (!server) return reject(new TypeError('nobody listens there'));
    const req = Object.assign(new EventEmitter(), {
      method,
      url: pathname + search,
      headers: { host, ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])) },
      socket: { remoteAddress: '127.0.0.1', destroy() {} },
      destroy() {},
      resume() {},
    });
    // The bridge reads a request by its events or as a list of chunks.
    req[Symbol.asyncIterator] = async function* () {
      if (body) yield Buffer.from(body);
    };
    let out = null;
    const stream = new ReadableStream({ start: (c) => (out = c), cancel: () => res.leave() });
    const res = Object.assign(new EventEmitter(), {
      statusCode: 200,
      headersSent: false,
      writableFinished: false,
      left: false,
      head: {},
      setHeader(name, value) {
        this.head[name.toLowerCase()] = String(value);
      },
      writeHead(status, more = {}) {
        this.statusCode = status;
        for (const [k, v] of Object.entries(more)) this.setHeader(k, v);
        this.headersSent = true;
        resolve(new Response([204, 304].includes(status) ? null : stream, { status, headers: this.head }));
        return this;
      },
      write(chunk) {
        if (!this.headersSent) this.writeHead(this.statusCode);
        if (!this.left && !this.writableFinished) out.enqueue(new Uint8Array(Buffer.from(chunk)));
        return true;
      },
      end(chunk) {
        if (this.writableFinished || this.left) return;
        if (chunk) this.write(chunk);
        if (!this.headersSent) this.writeHead(this.statusCode);
        this.writableFinished = true;
        out.close();
        this.emit('close');
      },
      // The one who asked is gone.
      leave() {
        if (this.writableFinished || this.left) return;
        this.left = true;
        this.emit('close');
      },
    });
    signal?.addEventListener('abort', () => {
      if (res.writableFinished || res.left) return;
      res.leave();
      if (res.headersSent) out.error(signal.reason);
      else reject(signal.reason);
    });
    server.emit('request', req, res);
    setTimeout(() => {
      if (body) req.emit('data', Buffer.from(body));
      req.emit('end');
    });
    return undefined;
  });
}
export default { createServer, request };
