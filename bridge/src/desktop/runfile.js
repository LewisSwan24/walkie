// Where the running bridge can be reached by `walkie notify` and the Claude Code hooks: %APPDATA%\walkie\run.json holds its port and a
// token that opens those two doors and nothing else (web/server.js). It is made new for every run and taken away at the end.
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { dataFile } from '../config/home.js';
import { pick } from '../i18n.js';

export function defaultRunFile(env = process.env) {
  return dataFile('run.json', env);
}

export function writeRunFile({ port, token }, { file = defaultRunFile() } = {}) {
  if (!file) return () => {};
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify({ port, token, pid: process.pid })}\n`, { mode: 0o600 });
  renameSync(`${file}.tmp`, file);
  return () => {
    try {
      if (JSON.parse(readFileSync(file, 'utf8')).pid === process.pid) unlinkSync(file); // another bridge may have started since
    } catch {
      // gone already
    }
  };
}

// {port, token} of the bridge that runs, or null when none does.
export function readRunFile({ file = defaultRunFile() } = {}) {
  try {
    const { port, token, pid } = JSON.parse(readFileSync(file, 'utf8'));
    if (!Number.isInteger(port) || typeof token !== 'string') return null;
    process.kill(pid, 0); // throws when that process is gone
    return { port, token };
  } catch {
    return null;
  }
}

// One call to the running bridge. Resolves with its answer; throws when there is no bridge, or it said no.
export async function callBridge(name, body, { run = readRunFile(), signal, get = fetch } = {}) {
  if (!run) throw new Error(pick('没有在运行。先运行 walkie。', 'walkie is not running'));
  const res = await get(`http://127.0.0.1:${run.port}/api/${name}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-walkie': run.token }, body: JSON.stringify(body), signal }).catch((err) => {
    if (signal?.aborted) throw err;
    throw new Error(pick('没有回应，walkie 可能刚刚关了', 'no answer: walkie may have just ended'));
  });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(answer.reason ?? `walkie answered ${res.status}`);
  return answer;
}
