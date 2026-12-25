// `walkie run <command>`: runs it here as it would run by itself, and tells the wrist when it is over: npm run build, a long test, a download. With
// --ask a failure is a question on the watch, and "have Claude look" hands Claude the end of what was printed. It ends with the command's own exit code.
import { spawn } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import { callBridge } from '../desktop/runfile.js';
import { UsageError } from '../dev/args.js';
import { pick } from '../i18n.js';

const KEPT = 30_000; // characters of what was printed, the end of it
const SHORT_MS = 10_000; // what is over in less than this needs no word: they are still looking
const HOW = 'walkie run needs a command, such as: walkie run --ask npm test';

export function parseRun(argv) {
  let ask = false;
  let i = 0;
  for (; i < argv.length && argv[i].startsWith('--'); i++) { // walkie's own options stand before the command; the rest is the command's
    if (argv[i] === '--ask') ask = true;
    else if (argv[i] === '--') {
      i++;
      break;
    } else throw new UsageError(`${argv[i]} is not something walkie run takes`);
  }
  const line = argv.slice(i);
  if (!line.length) throw new UsageError(HOW);
  return { command: 'run-command', line, ask };
}

const quoted = (word) => (/^[\w./:=@\\+,-]+$/.test(word) ? word : `"${word.replaceAll('"', '\\"')}"`);
export function took(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return pick(`${s} 秒`, s === 1 ? '1 second' : `${s} seconds`);
  const m = Math.round(s / 60);
  if (m < 60) return pick(`${m} 分钟`, m === 1 ? '1 minute' : `${m} minutes`);
  return pick(`${Math.floor(m / 60)} 小时 ${m % 60} 分钟`, `${Math.floor(m / 60)} h ${m % 60} min`);
}

export async function runCommand({ line, ask }, { err = console.error, call = callBridge, start = spawn, out = process.stdout, errOut = process.stderr, now = Date.now, folder = process.cwd(), platform = process.platform, on = process } = {}) {
  const name = line.join(' ').slice(0, 80);
  const env = { ...process.env, ...(out.isTTY && !process.env.NO_COLOR ? { FORCE_COLOR: process.env.FORCE_COLOR ?? '1' } : {}) }; // it prints into a pipe, and would leave its colours out
  const from = now();
  let kept = '';
  let stopped = false;
  const onStop = () => (stopped = true); // Ctrl+C reaches the command by itself: this waits for it to end
  on.on('SIGINT', onStop);
  // On Windows npm and its like are .cmd files, which only a shell starts.
  const child = platform === 'win32' ? start(line.map(quoted).join(' '), { shell: true, stdio: ['inherit', 'pipe', 'pipe'], env }) : start(line[0], line.slice(1), { stdio: ['inherit', 'pipe', 'pipe'], env });
  for (const [stream, to] of [[child.stdout, out], [child.stderr, errOut]]) {
    const words = new StringDecoder('utf8');
    stream.on('data', (bytes) => {
      to.write(bytes); // as they are: not every program on Windows prints UTF-8
      kept = (kept + words.write(bytes)).slice(-KEPT);
    });
  }
  const code = await new Promise((resolve) => {
    child.on('error', (e) => {
      err(`walkie: ${e.code === 'ENOENT' ? pick(`没有 ${line[0]} 这个命令`, `there is no command ${line[0]}`) : e.message}`);
      resolve(127);
    });
    child.on('close', (c, signal) => {
      if (signal) stopped = true;
      resolve(c ?? 1);
    });
  });
  on.off('SIGINT', onStop);
  const ms = now() - from;
  if (stopped || code === 127 || (ms < SHORT_MS && (code === 0 || !ask))) return code;
  try {
    if (code === 0) await call('notify', { kind: 'note', text: pick(`${name} 跑完了，用了 ${took(ms)}。`, `${name} is done. It took ${took(ms)}.`) });
    else if (!ask) await call('notify', { kind: 'note', text: pick(`${name} 失败了，用了 ${took(ms)}。`, `${name} failed after ${took(ms)}.`) });
    else {
      const look = pick('让 Claude 看看', 'Have Claude look');
      err(pick('walkie: 手表上在问要不要让 Claude 看看，按 Ctrl+C 就不等了。', 'walkie: the watch asks whether Claude should look. Ctrl+C stops the wait.'));
      const { answer } = await call('question', { question: pick(`${name} 失败了。`, `${name} failed.`), options: [look, pick('知道了', 'OK')], seconds: 120 });
      if (answer === look) {
        // eslint-disable-next-line no-control-regex
        const text = kept.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/^[^\n]*\r(?!\n)/gm, '').trim();
        const fence = text.includes('```') ? '````' : '```';
        const { project } = await call('send', { folder, text: `${pick(`我运行了 ${name}，失败了（退出码 ${code}）。看一下原因，告诉我怎么修。`, `I ran ${name} and it failed (exit code ${code}). Find out why and tell me how to fix it.`)}\n\n${fence}\n${text}\n${fence}` });
        err(pick(`walkie: 交给 ${project} 了。`, `walkie: given to ${project}.`));
      }
    }
  } catch (e) {
    err(`walkie: ${e.message}`);
  }
  return code;
}
