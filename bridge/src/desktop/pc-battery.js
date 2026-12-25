// The battery of the PC. "电脑还有多少电" asks for it, and while Claude is at work on a laptop that is not plugged in, walkie says once that it runs low:
// they are away from it, and the work ends with it.
import { execFile } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { strings } from '../i18n.js';

const LOW = 20; // percent
const EVERY = 5 * 60_000;
const T = strings({
  none: ['这台电脑没有电池，或者读不到。', 'This PC has no battery, or I cannot read it.'],
  plugged: [(p) => `电脑还有 ${p}%，插着电。`, (p) => `The PC is at ${p}%, plugged in.`],
  left: [(p) => `电脑还有 ${p}%，没插电。`, (p) => `The PC is at ${p}%, not plugged in.`],
  low: [(p) => `电脑只剩 ${p}% 的电了，没插电，Claude 还在做事。`, (p) => `The PC is down to ${p}% and not plugged in, and Claude is still at work.`],
});

const run = (file, args) =>
  new Promise((resolve, reject) => {
    execFile(file, args, { timeout: 15_000, windowsHide: true }, (err, out) => (err ? reject(err) : resolve(String(out))));
  });

// {percent, plugged}, or null for a PC without a battery.
export async function pcBattery({ platform = process.platform, exec = run, power = '/sys/class/power_supply' } = {}) {
  try {
    if (platform === 'win32') {
      const m = /(\d+) (\d+)/.exec(await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Battery | Select-Object -First 1 | ForEach-Object { "$($_.EstimatedChargeRemaining) $($_.BatteryStatus)" }']));
      return m ? { percent: Math.min(100, Number(m[1])), plugged: !['1', '4', '5'].includes(m[2]) } : null; // 1 runs on its battery, 4 low, 5 critical
    }
    if (platform === 'darwin') {
      const out = await exec('pmset', ['-g', 'batt']);
      const m = /(\d+)%/.exec(out);
      return m ? { percent: Number(m[1]), plugged: /AC Power/.test(out) } : null;
    }
    const bat = readdirSync(power).find((d) => /^BAT/.test(d));
    if (!bat) return null;
    const of = (name) => readFileSync(path.join(power, bat, name), 'utf8').trim();
    return { percent: Number(of('capacity')), plugged: of('status') !== 'Discharging' };
  } catch {
    return null;
  }
}

// tell(text): a line on the watch, spoken. It looks only while a project is at work.
export function createPcBattery({ manager, tell, read = pcBattery, every = EVERY }) {
  let told = false; // once, until it has been plugged in
  let timer = null;
  let has = true; // false once it is known that there is none
  const busy = () => manager.overview().some((p) => p.busy);
  async function look() {
    timer = null;
    if (!busy()) return;
    const b = await read();
    if (!b) return void (has = false);
    if (b.plugged || b.percent > LOW + 5) told = false;
    else if (b.percent <= LOW && !told && busy()) {
      told = true;
      tell(T.low(b.percent));
    }
    later();
  }
  function later() {
    if (timer || !has) return;
    timer = setTimeout(look, every);
    timer.unref?.();
  }
  manager.on('working', later);
  return {
    async say() {
      const b = await read();
      return !b ? T.none : b.plugged ? T.plugged(b.percent) : T.left(b.percent);
    },
    close: () => clearTimeout(timer),
  };
}
