// Opens an address in their browser.
import { spawn } from 'node:child_process';

export function openUrl(url) {
  const [program, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const child = spawn(program, args, { stdio: 'ignore', windowsHide: true });
  child.on('error', () => {}); // no browser to be found: the address is on the console
  child.unref();
}
