// Whether they have left the PC: how long ago a key or the mouse was last touched, as the system counts it. Asked only when something from a
// desktop session waits to be told, since each asking starts a small PowerShell.
import { execFile } from 'node:child_process';

const SCRIPT = `
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class Idle {
  [StructLayout(LayoutKind.Sequential)] struct Info { public uint size; public uint time; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref Info info);
  public static uint Ms() { Info i = new Info(); i.size = 8; GetLastInputInfo(ref i); return unchecked((uint)Environment.TickCount - i.time); }
}
'@
[Idle]::Ms()`;

// Elsewhere: how to ask, and how to read the answer as milliseconds. The first that answers counts.
const ASK = {
  darwin: [['ioreg', ['-c', 'IOHIDSystem', '-r', '-d', '1', '-k', 'HIDIdleTime'], (out) => Number(/"HIDIdleTime"\s*=\s*(\d+)/.exec(out)?.[1]) / 1e6]],
  linux: [
    ['gdbus', ['call', '--session', '--dest', 'org.gnome.Mutter.IdleMonitor', '--object-path', '/org/gnome/Mutter/IdleMonitor/Core', '--method', 'org.gnome.Mutter.IdleMonitor.GetIdletime'], (out) => Number(/uint64 (\d+)/.exec(out)?.[1])],
    ['xprintidle', [], (out) => (out.trim() ? Number(out) : NaN)],
  ],
};

async function firstAnswer(ways, run) {
  for (const [program, args, read] of ways) {
    const ms = await new Promise((resolve) => run(program, args, { timeout: 5000 }, (err, stdout) => resolve(err ? NaN : read(String(stdout ?? '')))));
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

// Resolves with the milliseconds since the last touch, or null where that cannot be known (then they count as away).
export function idleMs({ run = execFile, platform = process.platform } = {}) {
  if (platform !== 'win32') return firstAnswer(ASK[platform] ?? [], run);
  return new Promise((resolve) => {
    run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', SCRIPT], { timeout: 15_000, windowsHide: true }, (err, stdout) => {
      const ms = Number(String(stdout ?? '').trim());
      resolve(err || !Number.isFinite(ms) ? null : ms);
    });
  });
}
