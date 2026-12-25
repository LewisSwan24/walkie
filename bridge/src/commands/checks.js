// What walkie needs on this PC, one check to a thing, for `walkie doctor` and `walkie setup`. Each gives {name, ok, say, fix?}: `ok` is true,
// false, or null for something optional that is not there. No check changes anything, and none says what a key is.
import { execFile } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { loadConfig } from '../config/config.js';
import { defaultKeysFile, KEY_NAMES, loadKeys } from '../config/keys.js';
import { loadPairKey } from '../config/pairkey.js';
import { defaultProjectsFile, loadProjects } from '../config/projects.js';
import { loadRelayHost } from '../config/relay.js';
import { pick } from '../i18n.js';
import { findS3Port } from '../link/serial.js';
import { createRules } from '../perm/rules.js';
import { createSystemVoice } from '../speech/system.js';

const good = (name, say) => ({ name, ok: true, say });
const bad = (name, say, fix) => ({ name, ok: false, say, fix });
const optional = (name, say, fix) => ({ name, ok: null, say, fix });

// Changes, taking back, checkpoints and copies all come from git; talking to Claude does not need it.
export function checkGit({ run = execFile } = {}) {
  return new Promise((resolve) => {
    run('git', ['--version'], { timeout: 10_000, windowsHide: true }, (err, out) => {
      const version = /(\d+)\.(\d+)(?:\.\d+)?/.exec(String(out ?? ''));
      if (err || !version) resolve(optional('Git', pick('没有装，看不了改动，也撤不回来', 'not installed: changes cannot be shown or taken back'), pick('装 Git：https://git-scm.com', 'Install Git: https://git-scm.com')));
      else if (Number(version[1]) < 2 || (Number(version[1]) === 2 && Number(version[2]) < 30)) resolve(optional('Git', pick(`版本是 ${version[0]}，有点旧`, `${version[0]} is rather old`), pick('更新到 2.30 以上', 'Update to 2.30 or later')));
      else resolve(good('Git', version[0]));
    });
  });
}

// Only for the state of CI. The exit code of `gh auth status` says enough, and what it prints is not shown.
export function checkGh({ run = execFile } = {}) {
  const name = pick('GitHub 命令行', 'GitHub CLI');
  return new Promise((resolve) => {
    run('gh', ['auth', 'status'], { timeout: 20_000, windowsHide: true }, (err) => {
      if (!err) resolve(good(name, pick('已登录', 'logged in')));
      else if (err.code === 'ENOENT') resolve(optional(name, pick('没有装，问不了 CI', 'not installed: CI cannot be asked about'), pick('需要的话，装 GitHub CLI：https://cli.github.com', 'If you want it, install the GitHub CLI: https://cli.github.com')));
      else resolve(optional(name, pick('没有登录，问不了 CI', 'not logged in: CI cannot be asked about'), pick('运行 gh auth login', 'Run gh auth login')));
    });
  });
}

// The voice for when no provider can speak, in the language walkie is set to. Nothing is played.
export async function checkVoice({ voice = createSystemVoice() } = {}) {
  const name = pick('电脑自带的声音', "The computer's own voice");
  try {
    for await (const chunk of voice?.speak(pick('你好', 'Hello')) ?? []) if (chunk.length) return good(name, pick('能用', 'works'));
    return optional(name, pick('没有声音', 'gave no sound'));
  } catch (err) {
    return optional(name, err.message.replace(/^system speak: /, ''), pick('只在在线的声音都用不了时才需要', 'It is needed only when no online voice can speak'));
  }
}

export function checkNode(version = process.versions.node) {
  const name = 'Node';
  return Number(version.split('.')[0]) >= 24 ? good(name, version) : bad(name, pick(`${version}，太旧了`, `${version} is too old`), pick('装 Node 24 或更新的版本：https://nodejs.org', 'Install Node 24 or newer: https://nodejs.org'));
}

// The program alone (`claude --version`): whether it is logged in shows only when it is asked something, which costs a turn.
export function checkClaude(command = ['claude'], { run = execFile } = {}) {
  const name = 'Claude Code';
  const fix = pick('装好 Claude Code，在终端里运行 claude 登录一次', 'Install Claude Code, then run claude in a terminal once to log in');
  return new Promise((resolve) => {
    const [program, ...args] = command;
    run(program, [...args, '--version'], { timeout: 20_000, windowsHide: true }, (err, stdout) => {
      if (err) resolve(bad(name, pick(`运行不了 ${program}（${err.code ?? '出错'}）`, `${program} does not run (${err.code ?? 'error'})`), fix));
      else resolve(good(name, String(stdout).trim().split('\n')[0]));
    });
  });
}

export function checkKeys(options) {
  const name = pick('语音的 key', 'Speech keys');
  const where = defaultKeysFile();
  const fix = pick(`运行 walkie setup，或者把 ${KEY_NAMES.join(' 和 ')} 写进 ${where}`, `Run walkie setup, or put ${KEY_NAMES.join(' and ')} in ${where}`);
  let keys;
  try {
    keys = loadKeys(options);
  } catch (err) {
    return bad(name, err.message, fix);
  }
  const have = KEY_NAMES.filter((k) => keys[k]);
  if (!have.length) return bad(name, pick('一个都没有，听不懂说话，只能用电脑自带的声音读', "none: walkie cannot hear, and reads with the computer's own voice"), fix);
  if (have.length < KEY_NAMES.length) return optional(name, pick(`有 ${have.join('、')}，没有备用的`, `${have.join(', ')}, with no second one to fall back on`), fix);
  return good(name, have.join(pick('、', ', ')));
}

export function checkProjects(options) {
  const name = pick('项目', 'Projects');
  let projects;
  try {
    if (!options && !existsSync(defaultProjectsFile())) throw new Error(pick('还没有项目', 'there is none yet'));
    projects = loadProjects(options);
  } catch (err) {
    return bad(name, err.message, pick('运行 walkie projects add <文件夹>', 'Run walkie projects add <folder>'));
  }
  const gone = projects.filter((p) => {
    try {
      return !statSync(p.path).isDirectory();
    } catch {
      return true;
    }
  });
  if (gone.length) return bad(name, pick(`找不到文件夹：${gone.map((p) => `${p.name}（${p.path}）`).join('、')}`, `no such folder: ${gone.map((p) => `${p.name} (${p.path})`).join(', ')}`), pick(`改 ${defaultProjectsFile()}，或者 walkie projects remove <名字>`, `Correct ${defaultProjectsFile()}, or walkie projects remove <name>`));
  return good(name, projects.map((p) => p.name).join(pick('、', ', ')));
}

export function checkConfig() {
  const name = pick('设置', 'Settings');
  try {
    const config = loadConfig();
    return good(name, `${config.claude.model}, ${config.language}`);
  } catch (err) {
    return bad(name, err.message, pick('改好 bridge/config.json 里写到的这一项', 'Correct that setting in bridge/config.json'));
  }
}

export async function checkS3({ find = findS3Port } = {}) {
  const name = pick('手表（USB）', 'Walkie on USB');
  try {
    const port = await find();
    return port ? good(name, port) : optional(name, pick('没插线', 'not plugged in'), pick('配对和第一次使用要插线', 'Pairing and the first start need the cable'));
  } catch (err) {
    return bad(name, err.message);
  }
}

export function checkPair() {
  const name = pick('配对', 'Pairing');
  try {
    return loadPairKey() ? good(name, pick('有密钥，连接是加密的', 'there is a key: the link is sealed')) : optional(name, pick('没有配对，连接不加密，也不能走中继', 'not paired: the link is plain and the relay cannot be used'), pick('插好线，运行 walkie pair', 'Plug it in and run walkie pair'));
  } catch (err) {
    return bad(name, err.message, 'walkie pair');
  }
}

export async function checkRelay({ get = fetch } = {}) {
  const name = pick('中继', 'Relay');
  let host;
  try {
    host = loadRelayHost();
  } catch (err) {
    return bad(name, err.message, 'walkie relay <host>');
  }
  if (!host) return optional(name, pick('没有设置，只能插线用', 'none set: only the cable works'), 'walkie relay <host>');
  const local = /^(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(host);
  try {
    const res = await get(`${local ? 'http' : 'https'}://${host}/healthz`, { signal: AbortSignal.timeout(15_000) }); // it may have to wake up
    return res.ok ? good(name, host) : bad(name, pick(`${host} 回答 ${res.status}`, `${host} answered ${res.status}`), pick('看看中继的日志', "Look at the relay's log"));
  } catch (err) {
    return bad(name, pick(`连不上 ${host}（${err.cause?.code ?? err.name}）`, `${host} cannot be reached (${err.cause?.code ?? err.name})`), pick('看看网络，或者中继是不是停了', 'Check the network, and whether the relay is running'));
  }
}

export function checkPort(port) {
  const name = pick('对话页面', 'The page');
  return new Promise((resolve) => {
    const s = createServer();
    s.once('error', (err) => resolve(optional(name, pick(`端口 ${port} 用不了（${err.code}），会换一个；也可能是 walkie 已经在运行`, `port ${port} cannot be used (${err.code}), so another will be; or walkie is running already`))));
    s.listen(port, '127.0.0.1', () => s.close(() => resolve(good(name, `http://127.0.0.1:${port}/`))));
  });
}

export function checkRules() {
  const name = pick('审批规则', 'Approval rules');
  let trouble = null;
  const all = createRules({ report: (text) => (trouble = text) }).all();
  if (trouble) return bad(name, trouble, 'walkie rules');
  const n = all.allow.length + all.deny.length;
  if (!n) return good(name, pick('没有，全部在手表上问', 'none: everything is asked on the wrist'));
  return good(name, pick(`允许 ${all.allow.length} 条（${all.autoAllow ? '开着' : '关着'}），拒绝 ${all.deny.length} 条`, `${all.allow.length} allow (${all.autoAllow ? 'on' : 'off'}), ${all.deny.length} deny`));
}
