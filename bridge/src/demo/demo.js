// `walkie demo`: walkie without the watch, without keys and without Claude. The bridge is the real one; the S3 is a simulated one on a page
// (watch.js), what is said is typed, and Claude is a few written scenes (claude.js). Everything lives in a temporary folder, the settings
// too, and goes away at the end: nothing of theirs is read or changed.
//
// The page here can press the front key, and so allow what this Claude asks. That is why it exists only for the demo, on a server of its
// own: with the real Claude, an approval is for the wrist alone (web/server.js).
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { DEFAULT_CONFIG } from '../config/config.js';
import { createStateStore } from '../config/state.js';
import { createConsole } from '../console.js';
import { UsageError } from '../dev/args.js';
import { readFlags } from '../commands/flags.js';
import { language, pick, setLanguage } from '../i18n.js';
import { startBridge } from '../main.js';
import { demoClaude } from './claude.js';
import { demoCi, demoGh } from './github.js';
import { DemoWatch } from './watch.js';
import { openUrl } from '../desktop/open-url.js';

const run = promisify(execFile);
const PORT = 8790;
const MAX_WORDS = 300;
const MAX_VOICE_MS = 20_000;

export function parseDemo(argv) {
  const { words, flags } = readFlags('demo', argv, { valued: ['lang', 'port'], plain: ['no-open'] });
  if (words.length) throw new UsageError(`${words[0]} is not something walkie demo takes`);
  if (flags.lang !== undefined && !['zh', 'en'].includes(flags.lang)) throw new UsageError('--lang is zh or en');
  if (flags.port !== undefined && !(/^\d{1,5}$/.test(flags.port) && Number(flags.port) < 65_536)) throw new UsageError('--port needs a port number');
  return { command: 'demo', lang: flags.lang ?? null, port: flags.port === undefined ? PORT : Number(flags.port), show: !flags['no-open'] };
}

const FILES = {
  'package.json': '{\n  "name": "demo-shop",\n  "version": "0.2.0",\n  "private": true,\n  "type": "module",\n  "scripts": { "test": "node --test" }\n}\n',
  'src/login.js': '// Whether someone may log in: an account that is switched on and has not run out.\nexport function mayLogIn(user, now = Date.now()) {\n  return user.active && user.expires < now;\n}\n',
  'test/login.test.js': "import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { mayLogIn } from '../src/login.js';\n\ntest('an account that has not run out may log in', () => {\n  assert.equal(mayLogIn({ active: true, expires: 200 }, 100), true);\n});\n\ntest('an account that has run out may not', () => {\n  assert.equal(mayLogIn({ active: true, expires: 50 }, 100), false);\n});\n",
  'README.md': '# shop\n\nA small shop, made for the demo.\n\n## Tests\n\nRun `npm test`. One of them fails until the expiry check is put right.\n\n## Folders\n\n`src/` holds the code, `test/` its tests, and `build/` is made by the build.\n',
  'src/cart.js': '// What is in the cart, and what it costs together.\n// TODO: take the discount off\nexport function total(items) {\n  return items.reduce((sum, item) => sum + item.price * item.count, 0); // FIXME: cents get lost here\n}\n',
  'build/app.js': '// made by the build\n',
  '.claude/commands/review.md': '---\ndescription: Look at the last change\n---\nReview the last change.\n',
};

// What a demo left behind whose window was closed before it could tidy up: its own folders, a day old or more.
function sweep(dir = tmpdir(), now = Date.now()) {
  for (const name of readdirSync(dir).filter((n) => /^walkie-demo-[A-Za-z0-9]{6}$/.test(n))) {
    const folder = path.join(dir, name);
    try {
      if (now - statSync(folder).mtimeMs > 86_400_000 && existsSync(path.join(folder, 'shop')) && existsSync(path.join(folder, 'blog'))) rmSync(folder, { recursive: true, force: true });
    } catch {
      // in use, or gone already
    }
  }
}

const gitIn = (cwd, ...args) => run('git', ['-c', 'user.name=walkie demo', '-c', 'user.email=demo@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', ...args], { cwd, windowsHide: true });

// The demo's own world: two small projects, with git where there is one, and an empty home.
async function makeWorld() {
  try {
    sweep();
  } catch {
    // the demo works without
  }
  const root = mkdtempSync(path.join(tmpdir(), 'walkie-demo-'));
  const projects = [
    { name: 'shop', aliases: ['商店', '网店'], path: path.join(root, 'shop') },
    { name: 'blog', aliases: ['博客'], path: path.join(root, 'blog') },
  ];
  const write = (folder, files) => {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
      writeFileSync(path.join(folder, name), text);
    }
  };
  write(projects[0].path, FILES);
  write(projects[1].path, { 'src/login.js': FILES['src/login.js'], 'test/login.test.js': FILES['test/login.test.js'], 'README.md': '# blog\n' });
  for (const p of projects) {
    try {
      const git = (...args) => gitIn(p.path, ...args);
      await git('init', '-q');
      await git('config', 'core.autocrlf', 'false');
      await git('add', '-A');
      await git('commit', '-q', '-m', 'The demo begins');
    } catch {
      break; // no git here: the demo goes without the list of changes
    }
  }
  write(root, { 'projects.json': `${JSON.stringify(projects, null, 2)}\n` });
  return { root, list: path.join(root, 'projects.json'), home: path.join(root, 'home'), data: path.join(root, 'data'), projects };
}

// What is typed for the microphone, and a silence as long as the words for the loudspeaker; the page says them with the browser's voice.
function demoSpeech({ onSpeak }) {
  const said = [];
  const limits = { transcribeBaseMs: 3000, classifyMs: 1000, speakFirstByteMs: 3000, speakIdleMs: 3000 };
  return {
    said,
    adapter: {
      name: 'demo',
      limits,
      hearModels: [],
      async transcribe() {
        await new Promise((resolve) => setTimeout(resolve, 400));
        return said.shift() ?? '';
      },
      async *speak(text) {
        onSpeak(text);
        const ms = Math.min(MAX_VOICE_MS, 600 + Array.from(text).length * (language() === 'en' ? 65 : 190));
        const chunk = Buffer.alloc(4800); // 100 ms at 24 kHz
        for (let at = 0; at < ms; at += 100) yield chunk;
      },
    },
  };
}

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml' };
const FILES_SERVED = { '/': './demo.html', '/demo.css': './demo.css', '/demo.js': './page.js', '/page.css': '../web/page.css', '/icon.svg': '../web/icon.svg' };
const HEAD = {
  'cache-control': 'no-store',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

// The page with the watch: 127.0.0.1 only, and a token for what it does, as the conversation page has.
function createDemoServer({ watch, talk, talkPage }) {
  const token = randomBytes(24).toString('base64url');
  const streams = new Set();
  const tell = (event, data) => {
    for (const res of streams) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const about = () => ({ language: language(), talkPage: talkPage() });
  watch.on('view', (view) => tell('view', view));
  watch.on('chime', (which) => tell('chime', which));
  watch.on('hush', () => tell('hush', null));
  watch.on('volume', (v) => tell('volume', v));
  let bound = 0;

  async function handle(req, res) {
    const end = (status, body = '', type = 'text/plain; charset=utf-8') => {
      res.writeHead(status, { ...HEAD, 'content-type': type });
      res.end(body);
    };
    if (![`127.0.0.1:${bound}`, `localhost:${bound}`].includes(req.headers.host)) return end(403);
    const { pathname } = new URL(req.url ?? '/', 'http://demo');
    if (req.method === 'GET' && Object.hasOwn(FILES_SERVED, pathname)) {
      const file = FILES_SERVED[pathname];
      return end(200, readFileSync(new URL(file, import.meta.url), 'utf8').replace('__TOKEN__', pathname === '/' ? token : '__TOKEN__'), TYPES[file.split('.').at(-1)]);
    }
    if (req.method === 'GET' && pathname === '/events') {
      res.writeHead(200, { ...HEAD, 'content-type': 'text/event-stream; charset=utf-8', connection: 'keep-alive' });
      streams.add(res);
      res.on('close', () => streams.delete(res));
      res.write(`event: about\ndata: ${JSON.stringify(about())}\n\nevent: view\ndata: ${JSON.stringify(watch.view())}\n\n`);
      return undefined;
    }
    const origin = req.headers.origin;
    if (req.method !== 'POST' || (origin && origin !== `http://${req.headers.host}`) || req.headers['x-walkie'] !== token) return end(403);
    let text = '';
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 4000) return end(413);
    }
    const body = JSON.parse(text || '{}');
    if (pathname === '/key' && ['front', 'side'].includes(body.key)) watch.press(body.key, body.held === true);
    else if (pathname === '/say' && typeof body.text === 'string' && body.text.trim()) await talk(body.text.trim().slice(0, MAX_WORDS));
    else return end(400);
    return end(200, '{}', 'application/json');
  }

  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) res.writeHead(400, HEAD);
      res.end();
    });
  });
  const listen = (port) =>
    new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        bound = server.address().port;
        resolve(`http://127.0.0.1:${bound}/`);
      });
    });
  return {
    tell,
    about,
    start: (port) => listen(port).catch(() => listen(0)), // taken: any other will do
    close: () =>
      new Promise((resolve) => {
        for (const res of streams) res.end();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

// The world, the watch and the bridge, without the page. `onSpeak(text)` is told what the loudspeaker says. Resolves {watch, talk, bridge, close}.
// The demo that runs in a browser alone (site/) begins here too.
export async function runDemo({ lang = null, console: con = createConsole(), pace = 1, onSpeak = () => {} } = {}) {
  const world = await makeWorld();
  process.env.APPDATA = world.data; // every file of walkie's own is looked for here from now on (config/home.js)
  process.env.WALKIE_PROJECTS = world.list; // and their own list of projects is neither read nor written
  setLanguage(lang ?? language());
  createStateStore().setPref('language', language());
  const watch = new DemoWatch();
  const speech = demoSpeech({ onSpeak });
  const tidy = () => rmSync(world.root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  try {
    const bridge = await startBridge({
      config: { ...DEFAULT_CONFIG, language: language(), desktop: undefined, claude: { ...DEFAULT_CONFIG.claude }, web: { ...DEFAULT_CONFIG.web, phone: false } },
      projects: world.projects,
      adapters: [speech.adapter],
      openPort: watch.open,
      start: demoClaude({
        home: world.home,
        pace,
        commit: async (cwd, message) => {
          await gitIn(cwd, 'add', '-A');
          await gitIn(cwd, 'commit', '-q', '-m', message);
        },
      }),
      github: { run: demoGh, ci: { read: demoCi(), everyMs: 7000 } },
      home: world.home,
      console: con,
    });
    return {
      watch,
      bridge,
      async talk(text) {
        speech.said.push(text);
        if (!(await watch.talk())) speech.said.pop();
      },
      async close() {
        await bridge.close();
        watch.close();
        tidy();
      },
    };
  } catch (err) {
    tidy();
    throw err;
  }
}

// Starts it all. Resolves {url, talkPage, watch, talk, close}.
export async function startDemo({ lang = null, port = PORT, console: con = createConsole(), pace = 1 } = {}) {
  let server = null;
  const demo = await runDemo({ lang, console: con, pace, onSpeak: (text) => server?.tell('speak', { text, language: language() }) });
  const { watch, talk, bridge } = demo;
  try {
    server = createDemoServer({ watch, talk, talkPage: () => bridge.web?.url ?? null });
    bridge.device.on('language', () => server.tell('about', server.about()));
    const url = await server.start(port);
    return {
      url,
      talkPage: bridge.web?.url ?? null,
      watch,
      talk,
      bridge,
      async close() {
        await server.close();
        await demo.close();
      },
    };
  } catch (err) {
    await demo.close();
    throw err;
  }
}

// `walkie demo`, until Ctrl+C.
export async function demoCommand({ lang, port, show }, { say = console.log } = {}) {
  const quietConsole = createConsole({ out: () => {} });
  const demo = await startDemo({ lang, port, console: quietConsole });
  say(pick(`演示开着：${demo.url}\n对话页面：${demo.talkPage}\n手表是模拟的，Claude 是写好的几段，不需要任何密钥。按 Ctrl+C 结束，用到的临时文件会一起删掉。`, `The demo is at ${demo.url}\nThe conversation page is at ${demo.talkPage}\nThe walkie is simulated, its Claude is a few written scenes, and no keys are needed. Ctrl+C ends it and deletes its temporary files.`));
  if (show) openUrl(demo.url);
  await new Promise((resolve) => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
  });
  await demo.close();
  return 0;
}
