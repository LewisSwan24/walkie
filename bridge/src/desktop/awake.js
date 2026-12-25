// Keeps this PC from going to sleep by itself while Claude is at work, because a PC that sleeps ends the turn and is out of the watch's reach. The
// screen may go dark and the lock works as ever. A small program of the system does it for as long as its input stays open, so it ends when the
// bridge does, however that ends: SetThreadExecutionState on Windows, caffeinate on macOS, systemd-inhibit on Linux.
import { spawn } from 'node:child_process';
import { strings } from '../i18n.js';

export const AWAKE = ['off', 'work', 'always'];
const LINGER_MS = 60_000; // between two requests it goes on, so that it is not started again for each

const WINDOWS = `
Add-Type -Namespace W -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
[W.Power]::SetThreadExecutionState([uint32]2147483649) | Out-Null
[Console]::In.ReadToEnd() | Out-Null
`;

const T = strings({
  title: ['不让电脑自己睡着', 'Keep this PC awake'],
  off: ['不管', 'No'],
  work: ['Claude 做事的时候', 'While Claude is at work'],
  always: ['walkie 开着就一直不睡', 'As long as walkie runs'],
  isOff: ['电脑按自己的设置睡，walkie 不管。睡着以后手表就连不上。', 'This PC sleeps as it is set to, and walkie leaves it alone. When it sleeps, the watch cannot reach it.'],
  isWork: ['Claude 做事的时候，电脑不会自己睡。闲着的时候可能会睡，那时手表就连不上。', 'While Claude is at work this PC does not go to sleep by itself. When idle it may, and then the watch cannot reach it.'],
  isAlways: ['walkie 开着的时候，电脑不会自己睡。', 'As long as walkie runs, this PC does not go to sleep by itself.'],
});
const STAY = /^(?:先)?(?:别|不要)让(?:这台)?电脑(?:自己)?(?:睡|睡觉|睡着|休眠)(?:了)?$|^让(?:这台)?电脑(?:一直)?(?:醒着|别睡|不要睡|不睡)$|^(?:这台)?电脑(?:先)?(?:别|不要)(?:睡|睡觉|休眠)(?:了)?$|^(?:please )?(?:keep (?:the|my|this) (?:pc|computer|laptop) awake|(?:don'?t|do not) let (?:the|my|this) (?:pc|computer|laptop) (?:go to )?sleep)$/iu;
const MAY = /^(?:这台)?电脑可以(?:自己)?(?:睡|睡觉|休眠)(?:了)?$|^让(?:这台)?电脑可以(?:自己)?(?:睡|睡觉|休眠)$|^(?:the|my|this) (?:pc|computer|laptop) (?:can|may) (?:go to )?sleep(?: now| again)?$/iu;
const ASK = /^(?:这台)?电脑(?:会|会不会)(?:自己)?(?:睡|睡觉|睡着|休眠)(?:吗)?$|^(?:will|does) (?:the|my|this) (?:pc|computer|laptop) (?:go to )?sleep$/iu;

// 'always', 'work' or 'ask', or null.
export function readAwake(text) {
  const said = String(text ?? '').trim().replace(/[。.？?！!]+$/u, '');
  return STAY.test(said) ? 'always' : MAY.test(said) ? 'work' : ASK.test(said) ? 'ask' : null;
}
// How it is set, after a change too, with the three to pick from: {voice, page}. announce(text): says how it is then.
export function awakeSaid(awake, want, announce) {
  const words = () => ({ off: T.isOff, work: T.isWork, always: T.isAlways })[awake.get()];
  if (want === 'always' || want === 'work') awake.set(want);
  return { voice: words(), page: () => ({ title: T.title, items: AWAKE.map((m) => ({ label: T[m], mark: awake.get() === m, run: () => (awake.set(m), announce(words())) })) }) };
}

export function awakeCommand(platform = process.platform, pid = process.pid) {
  if (platform === 'win32') return ['powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(WINDOWS, 'utf16le').toString('base64')]];
  if (platform === 'darwin') return ['caffeinate', ['-i', '-w', String(pid)]];
  return ['systemd-inhibit', ['--what=idle', '--who=walkie', '--why=Claude Code is at work', 'cat']];
}

export function createAwake({ manager, store, start = spawn, lingerMs = LINGER_MS, log = () => {} }) {
  let child = null;
  let timer = null;
  let broken = false; // this system has no such program: it is said once
  const mode = () => (AWAKE.includes(store.pref?.('awake')) ? store.pref('awake') : 'work');

  function hold() {
    clearTimeout(timer);
    timer = null;
    if (child || broken) return;
    const [program, args] = awakeCommand();
    const mine = start(program, args, { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
    child = mine;
    mine.on('error', (err) => {
      broken = true;
      if (child === mine) child = null;
      log(`[awake] this PC cannot be kept awake (${err.code ?? err.message})`);
    });
    mine.on('exit', () => {
      if (child === mine) child = null;
    });
    mine.stdin?.on('error', () => {});
  }
  function release() {
    clearTimeout(timer);
    timer = null;
    child?.stdin?.end();
    child?.kill();
    child = null;
  }
  function look() {
    const now = mode();
    if (now === 'always' || (now === 'work' && manager.overview().some((p) => p.busy))) return hold();
    if (now === 'off') return release();
    if (!child || timer) return;
    timer = setTimeout(release, lingerMs);
    timer.unref?.();
  }
  manager.on('working', look);
  manager.on('idle', look);
  look();

  return {
    get: mode,
    set(value) {
      if (!AWAKE.includes(value)) throw new Error(`awake must be one of ${AWAKE.join(', ')}`);
      store.setPref?.('awake', value);
      look();
    },
    holding: () => child !== null,
    close: release,
  };
}
