// The live page (the PC handoff spec, 4.3): the watch's conversation as it happens, and the handoff transcript. It listens on
// 127.0.0.1 only and only reads; a request that names any other host is refused, so that a web page cannot reach it through
// DNS rebinding.
import { closeSync, openSync, readFileSync, readSync, statSync, watch } from 'node:fs';
import { createServer } from 'node:http';
import { parseEntries } from '../handoff/entries.js';
import { toEvents } from './events.js';

const PAGE = new URL('./page.html', import.meta.url);
const TEXT = 'text/plain; charset=utf-8';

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

// current() is {project, session, file} of the active project; transcript() is {ok, text} or {ok: false, reason}.
// A port that cannot be used gives way to any free one; start() resolves the real address.
export function createWebServer({ port = 8787, current, transcript, pollMs = 1000, log = () => {} }) {
  const streams = new Set();
  let server = null;
  let bound = 0;

  // One page's stream: the active session's file from its start, then as it grows; a new session starts over.
  function follow(res) {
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
    const timer = setInterval(tick, pollMs);
    const stream = {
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
    tick();
  }

  function handle(req, res) {
    const host = req.headers.host;
    if (host !== `127.0.0.1:${bound}` && host !== `localhost:${bound}`) {
      res.writeHead(403, { 'content-type': TEXT });
      return res.end('forbidden\n');
    }
    const route = (req.url ?? '/').split('?')[0];
    if (req.method !== 'GET') {
      res.writeHead(405, { 'content-type': TEXT, allow: 'GET' });
      return res.end();
    }
    if (route === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(readFileSync(PAGE));
    }
    if (route === '/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive' });
      return follow(res);
    }
    if (route === '/handoff') {
      const t = transcript();
      res.writeHead(t.ok ? 200 : 404, { 'content-type': TEXT, 'cache-control': 'no-store' });
      return res.end(t.ok ? t.text : t.reason);
    }
    res.writeHead(404, { 'content-type': TEXT });
    return res.end('not found\n');
  }

  function listenOn(p) {
    return new Promise((resolve, reject) => {
      const s = createServer(handle);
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
      return { port: bound, url: `http://127.0.0.1:${bound}/` };
    },
    async close() {
      for (const stream of [...streams]) stream.end();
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
