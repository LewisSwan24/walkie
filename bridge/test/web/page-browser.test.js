// The conversation page in a real browser: headless Chrome opens the page the bridge serves after a pickup, runs its script, and the
// DOM it ends with must hold what was said and answered on the watch. server.test.js checks the HTTP; this checks that the page's own
// script draws it. Skipped where there is no Chrome (CHROME names another one); GitHub's Windows runners have it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { projectDir } from '../../src/handoff/find.js';
import { world } from '../helpers/world.js';

const CHROME = [process.env.CHROME, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome'].find(
  (p) => p && existsSync(p),
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// The page's text once its script has drawn `want`, or after `ms`. Chrome runs headless with a DevTools port; the text is read through
// the DevTools protocol (Node's own WebSocket), so the page's open event stream does not hold anything up. The profile is one fixed
// folder, used again each time: a new one makes Chrome download models in the background. It reaches this machine and nothing else. Its scoped_dir*
// temp folders go in a folder of our own, removed after Chrome has exited (its child processes hold files for a moment, so that is retried).
const PROFILE = join(homedir(), '.cache', 'chrome-test', 'walkie');
const LOCAL_ONLY = [
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost',
  '--no-proxy-server',
  '--disable-features=OptimizationGuideModelDownloading,OptimizationHintsFetching,OptimizationTargetPrediction,OptimizationHints,MediaRouter,Translate',
  '--disable-sync',
];
async function pageText(url, want, ms = 30_000) {
  const dir = mkdtempSync(join(tmpdir(), 'walkie-chrome-'));
  const portFile = join(PROFILE, 'DevToolsActivePort');
  mkdirSync(PROFILE, { recursive: true });
  rmSync(portFile, { force: true }); // the last run's
  const args = ['--headless=new', ...LOCAL_ONLY, '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-component-update', '--disable-background-networking', '--disable-default-apps', `--user-data-dir=${PROFILE}`, '--remote-debugging-port=0', url];
  const chrome = spawn(CHROME, args, { env: { ...process.env, TEMP: dir, TMP: dir }, stdio: 'ignore' });
  const exited = new Promise((resolve) => chrome.on('close', resolve));
  let ws = null;
  try {
    const end = Date.now() + ms;
    while (!existsSync(portFile) || !readFileSync(portFile, 'utf8').includes('\n')) {
      if (Date.now() > end) throw new Error('Chrome did not open its DevTools port');
      await sleep(100);
    }
    const port = readFileSync(portFile, 'utf8').split('\n')[0].trim();
    let target = null;
    while (!target) {
      if (Date.now() > end) throw new Error('Chrome has no page');
      target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === 'page' && x.url.startsWith(url));
      if (!target) await sleep(100);
    }
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('no DevTools connection')), { once: true });
    });
    let id = 0;
    const ask = (expression) =>
      new Promise((resolve) => {
        const mine = ++id;
        const onMessage = (event) => {
          const msg = JSON.parse(event.data);
          if (msg.id !== mine) return;
          ws.removeEventListener('message', onMessage);
          resolve(msg.result?.result?.value ?? '');
        };
        ws.addEventListener('message', onMessage);
        ws.send(JSON.stringify({ id: mine, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
      });
    let text = '';
    while (Date.now() < end) {
      text = String(await ask('document.body ? document.body.innerText : ""'));
      if (want.every((w) => text.includes(w))) break;
      await sleep(200);
    }
    return text;
  } finally {
    ws?.close();
    chrome.kill();
    await exited;
    for (let i = 0; i < 20; i++) {
      try {
        rmSync(dir, { recursive: true, force: true });
        break;
      } catch {
        await sleep(250);
      }
    }
  }
}

test('after a pickup the conversation page, run in Chrome, shows what was said and answered on the watch, and not the original', { skip: CHROME ? false : 'no Chrome here' }, async (t) => {
  const w = await world(t, { said: [] });
  const dir = projectDir(w.project, w.home);
  mkdirSync(dir, { recursive: true });
  const since = '2026-10-04T08:00:00.000Z';
  const entry = (type, s, text) => JSON.stringify({ type, timestamp: new Date(Date.parse(since) + s * 1000).toISOString(), message: { role: type, content: text } });
  writeFileSync(join(dir, 'desktop-original.jsonl'), `${entry('user', 10, '原对话里的话')}\n`);
  writeFileSync(join(dir, 'watch-fork-01.jsonl'), `${entry('user', 10, '手表上说的')}\n${entry('assistant', 12, [{ type: 'text', text: '手表上答的' }])}\n`);
  w.store.setSession('proj', 'watch-fork-01');
  w.store.setHandoff('proj', { from: 'desktop-original', session: 'watch-fork-01', since });
  const text = await pageText(w.bridge.web.url, ['手表上说的', '手表上答的']);
  assert.match(text, /复制交接记录/, `the page loaded: ${text.slice(0, 300)}`);
  assert.match(text, /手表上说的/, `what was said on the watch is drawn: ${text.slice(0, 300)}`);
  assert.match(text, /手表上答的/, 'and the answer');
  assert.doesNotMatch(text, /原对话里的话/, "the original conversation's own lines are not");
});
