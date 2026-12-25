// The live page (the PC handoff spec, 4.3): the conversation as it happens, the history, and a box to type in. Two doors:
//
//   this PC     127.0.0.1. A request that names any other host is refused, so that a web page cannot reach it through DNS rebinding.
//               What changes something is a POST with the token that this page was served with, from this page's own origin.
//   the phone   off unless they switch it on (web.phone). It listens on this PC's address in the home network, and shows nothing but an
//               empty page without the secret of the link (phone.js). It reads; typing from it is a second switch (web.phoneCanType).
//
// Two calls are for programs on this PC, with a token of their own (desktop/runfile.js): notify and ask, both about Claude Code sessions here.
// Neither door answers an approval: that is for the wrist alone.
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { closeSync, openSync, readFileSync, readSync, statSync, watch } from 'node:fs';
import { createServer } from 'node:http';
import { parseEntries } from '../handoff/entries.js';
import { toEvents } from './events.js';

const TEXT = 'text/plain; charset=utf-8';
const JSON_TYPE = 'application/json; charset=utf-8';
const STATIC = new Map([
  ['/', ['./page.html', 'text/html; charset=utf-8']],
  ['/page.css', ['./page.css', 'text/css; charset=utf-8']],
  ['/page.js', ['./page.js', 'text/javascript; charset=utf-8']],
  ['/palette.js', ['./palette.js', 'text/javascript; charset=utf-8']],
  ['/markdown.js', ['./markdown.js', 'text/javascript; charset=utf-8']],
  ['/board.js', ['./board.js', 'text/javascript; charset=utf-8']],
  ['/chart.js', ['./chart.js', 'text/javascript; charset=utf-8']],
  ['/timeline.js', ['./timeline.js', 'text/javascript; charset=utf-8']],
  ['/outline.js', ['./outline.js', 'text/javascript; charset=utf-8']],
  ['/review.js', ['./review.js', 'text/javascript; charset=utf-8']],
  ['/diff.js', ['./diff.js', 'text/javascript; charset=utf-8']],
  ['/highlight.js', ['./highlight.js', 'text/javascript; charset=utf-8']],
  ['/heard.js', ['./heard.js', 'text/javascript; charset=utf-8']],
  ['/words.js', ['./words.js', 'text/javascript; charset=utf-8']],
  ['/mic.js', ['./mic.js', 'text/javascript; charset=utf-8']],
  ['/icon.svg', ['./icon.svg', 'image/svg+xml']],
  ['/manifest.webmanifest', ['./manifest.webmanifest', 'application/manifest+json']],
]);
const SAFE = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};
const MAX_POST = 8 * 1024 * 1024; // a tool call that writes a file arrives with the file
const MAX_WRONG = 10; // wrong secrets from one address before it has to wait
const WRONG_MS = 60_000;

const same = (a, b) => {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
};

// A file read from its start and then as it grows, whole lines at a time: a line still being written waits for its end.
// read() gives the complete lines added since the last call, or null while there is no file.
export function createTail(file) {
  let offset = 0;
  let rest = Buffer.alloc(0);
  return {
    file,
    read() {
      let size;
      try {
        size = statSync(file).size;
      } catch {
        return null;
      }
      if (size <= offset) return [];
      const chunk = Buffer.alloc(size - offset);
      try {
        const fd = openSync(file, 'r');
        try {
          readSync(fd, chunk, 0, chunk.length, offset);
        } finally {
          closeSync(fd);
        }
      } catch {
        return null; // deleted or locked between the stat and the open: the next tick tries again from the same offset
      }
      offset = size;
      const all = Buffer.concat([rest, chunk]);
      const end = all.lastIndexOf(0x0a);
      if (end < 0) {
        rest = all;
        return [];
      }
      rest = all.subarray(end + 1);
      return all.subarray(0, end).toString('utf8').split('\n');
    },
  };
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size <= MAX_POST) chunks.push(chunk);
    });
    req.on('end', () => (size > MAX_POST ? reject(new Error('too large')) : resolve(Buffer.concat(chunks).toString('utf8'))));
    req.on('error', reject);
  });
}

// current() is {project, session, file} of the active project; transcript() is {ok, text} or {ok: false, reason}.
// api: what the page can see and do (api.js), or none for a page that only follows the conversation.
// phone: the second door (phone.js), or none.
// A port that cannot be used gives way to any free one; start() resolves the real address.
export function createWebServer({ port = 8787, current, transcript, api = null, phone = null, pollMs = 1000, log = () => {}, token = randomBytes(24).toString('base64url'), hookToken = randomBytes(24).toString('base64url') }) {
  const streams = new Set();
  const wrong = new Map(); // address -> {n, until}
  let server = null;
  let bound = 0;
  const offChange = api?.onChange(() => {
    for (const s of streams) s.state();
  });

  // One page's stream: the active session's file from its start, then as it grows; a new session starts over.
  function follow(res, door) {
    let following; // undefined until the first tick, so that the first one always says which session this is
    let tail = null;
    let waiting = false;
    let watcher = null;
    const send = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const unwatch = () => {
      watcher?.close();
      watcher = null;
    };
    // Runs from a timer and a watcher, where a throw would end the whole bridge and the watch's turn with it: a page that
    // misses one tick is the lesser harm.
    function tick() {
      try {
        step();
      } catch (err) {
        log(`web: following the session failed: ${err.message}`);
      }
    }
    function step() {
      const now = current();
      if (now.file !== following) {
        following = now.file;
        unwatch();
        tail = now.file ? createTail(now.file) : null;
        waiting = false;
        send('session', { project: now.project, session: now.session });
      }
      const lines = tail ? tail.read() : null;
      if (lines === null) {
        if (!waiting) send('waiting', { project: now.project });
        waiting = true;
        return;
      }
      waiting = false;
      if (!watcher) {
        try {
          watcher = watch(tail.file, () => tick()); // quicker than the poll where it works; the poll is what Windows needs
          watcher.on('error', unwatch);
        } catch {
          // the poll covers it
        }
      }
      for (const entry of parseEntries(lines.join('\n'))) for (const { event, data } of toEvents(entry)) send(event, data);
    }
    const state = () => {
      try {
        if (api) send('state', api.state(door));
      } catch (err) {
        log(`web: the state could not be sent: ${err.message}`);
      }
    };
    const timer = setInterval(tick, pollMs);
    const stream = {
      door,
      state,
      end() {
        clearInterval(timer);
        unwatch();
        res.end();
      },
    };
    streams.add(stream);
    res.on('close', () => {
      clearInterval(timer);
      unwatch();
      streams.delete(stream);
    });
    state();
    tick();
  }

  function refuse(res, status, text, headers = {}) {
    res.writeHead(status, { 'content-type': TEXT, ...SAFE, ...headers });
    res.end(`${text}\n`);
  }
  function json(res, data, status = 200) {
    res.writeHead(status, { 'content-type': JSON_TYPE, ...SAFE });
    res.end(JSON.stringify(data));
  }

  // Whether this address has tried too many wrong secrets lately.
  function barred(address) {
    const w = wrong.get(address);
    return Boolean(w && w.n >= MAX_WRONG && Date.now() < w.until);
  }
  function count(address) {
    const w = wrong.get(address);
    const n = w && Date.now() < w.until ? w.n + 1 : 1;
    if (wrong.size > 500) wrong.clear();
    wrong.set(address, { n, until: Date.now() + WRONG_MS });
  }

  function handle(req, res, door) {
    const host = req.headers.host;
    const hosts = door === 'phone' ? [phone.host()] : [`127.0.0.1:${bound}`, `localhost:${bound}`];
    if (!hosts.includes(host)) return refuse(res, 403, 'forbidden');
    const url = new URL(req.url ?? '/', 'http://walkie');
    const route = url.pathname;

    if (req.method === 'GET' && STATIC.has(route)) {
      const [file, type] = STATIC.get(route);
      let body = readFileSync(new URL(file, import.meta.url));
      // Only this PC's page is handed the token; the phone brings the secret of its link.
      if (route === '/') body = body.toString('utf8').replace('__TOKEN__', door === 'pc' ? token : '');
      res.writeHead(200, { 'content-type': type, ...SAFE });
      return res.end(body);
    }

    if (door === 'phone') {
      const address = req.socket.remoteAddress ?? '';
      if (barred(address)) return refuse(res, 429, 'wait a minute');
      const auth = req.headers.authorization ?? '';
      if (!auth.startsWith('Bearer ') || !same(auth.slice(7), phone.secret())) {
        if (auth) count(address);
        return refuse(res, 401, 'this link is not valid any more');
      }
    }

    if (req.method === 'POST' && api) return post(req, res, route, door);
    if (req.method !== 'GET') return refuse(res, 405, 'GET only', { allow: 'GET' });
    if (route === '/events') {
      res.writeHead(200, { ...SAFE, 'content-type': 'text/event-stream; charset=utf-8', connection: 'keep-alive' });
      return follow(res, door);
    }
    if (route === '/handoff') {
      const t = transcript();
      res.writeHead(t.ok ? 200 : 404, { 'content-type': TEXT, ...SAFE });
      return res.end(t.ok ? t.text : t.reason);
    }
    if (route === '/api/state' && api) return json(res, api.state(door));
    if (route === '/api/history' && api) return json(res, api.history(Object.fromEntries(url.searchParams)));
    return refuse(res, 404, 'not found');
  }

  async function post(req, res, route, door) {
    const name = /^\/api\/([a-z-]+)$/.exec(route)?.[1];
    if (!name || !api.can(name, door)) return refuse(res, name ? 403 : 404, name ? 'not from here' : 'not found');
    const origin = req.headers.origin;
    if (origin && origin !== `http://${req.headers.host}`) return refuse(res, 403, 'forbidden');
    const given = req.headers['x-walkie'];
    const right = api.isHook(name) ? !origin && same(given, hookToken) : same(given, token);
    if (door === 'pc' && !right) return refuse(res, 403, 'open the page again');
    if (!/^application\/json\b/i.test(req.headers['content-type'] ?? '')) return refuse(res, 415, 'send application/json');
    try {
      const body = JSON.parse((await readBody(req)) || '{}');
      if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error('send an object');
      const gone = new AbortController();
      res.on('close', () => !res.writableFinished && gone.abort());
      const answer = await api.act(name, body, door, gone.signal);
      return gone.signal.aborted ? undefined : json(res, answer ?? { ok: true });
    } catch (err) {
      return json(res, { ok: false, reason: err.message }, 400);
    }
  }

  const guard = (door) => (req, res) => {
    try {
      Promise.resolve(handle(req, res, door)).catch((err) => log(`web: ${err.message}`));
    } catch (err) {
      log(`web: ${err.message}`);
      if (!res.headersSent) refuse(res, 500, 'something went wrong');
    }
  };

  function listenOn(p) {
    return new Promise((resolve, reject) => {
      const s = createServer(guard('pc'));
      s.once('error', reject);
      s.listen(p, '127.0.0.1', () => {
        s.off('error', reject);
        resolve(s);
      });
    });
  }

  return {
    async start() {
      try {
        server = await listenOn(port);
      } catch (err) {
        // Taken (EADDRINUSE), or inside a range Windows reserves for Hyper-V or WSL (EACCES): either way another port will do.
        if (port === 0) throw err;
        log(`web: port ${port} cannot be used (${err.code}), using a free one`);
        server = await listenOn(0);
      }
      bound = server.address().port;
      await phone?.start(guard('phone'), () => {
        for (const s of [...streams]) if (s.door === 'phone') s.end();
      });
      return { port: bound, url: `http://127.0.0.1:${bound}/`, hookToken };
    },
    async close() {
      offChange?.();
      for (const stream of [...streams]) stream.end();
      await phone?.close();
      if (!server) return;
      const s = server;
      server = null;
      await new Promise((resolve) => {
        s.close(() => resolve());
        s.closeAllConnections();
      });
    },
  };
}
