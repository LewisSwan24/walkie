// `walkie update`: brings this checkout up to what its own branch has at the remote. It shows what would come and asks first, only ever goes
// straight forward, and stops when there are changes of theirs that are not committed. The firmware is not flashed: it says when there is a newer one.
import { execFile, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkoutVersion } from '../device/firmware.js';
import { git } from '../git/changes.js';
import { pick, plural } from '../i18n.js';
import { UsageError } from '../dev/args.js';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const FETCH_MS = 120_000;
const SHOWN = 15;

export function parseUpdate(argv) {
  if (argv.length) throw new UsageError(`${argv[0]} is not something walkie update takes`);
  return { command: 'update' };
}

// The packages as the lock file has them. npm is a script on Windows, so it goes through the shell; nothing in the line comes from outside.
const install = (folder) =>
  new Promise((resolve, reject) => {
    const child = spawn('npm ci', { cwd: folder, shell: true, stdio: 'inherit', windowsHide: true });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`npm ci ended with ${code}`))));
  });

export async function updateCommand({ root = ROOT, ask, say = console.log, err = console.error, run = execFile, packages = install, version = checkoutVersion } = {}) {
  const at = (...args) => git(root, args, { run });
  try {
    let branch;
    try {
      branch = (await at('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}')).trim();
    } catch {
      throw new Error(pick('这个文件夹没有跟着远程的分支，请自己用 git 更新', 'this checkout follows no remote branch: update it with git yourself'));
    }
    if ((await at('status', '--porcelain', '--untracked-files=no')).trim()) throw new Error(pick('有没提交的改动，先处理好再更新', 'there are changes that are not committed: see to them first'));
    say(pick(`在看 ${branch} …`, `Looking at ${branch} ...`));
    await git(root, ['fetch', '--quiet', branch.split('/')[0]], { run, timeout: FETCH_MS });
    const ahead = Number((await at('rev-list', '--count', '@{u}..HEAD')).trim());
    const lines = (await at('log', '--format=%h %s', '--no-show-signature', 'HEAD..@{u}')).split('\n').filter(Boolean);
    if (!lines.length) {
      say(pick('已经是最新的了。', 'It is up to date.'));
      return 0;
    }
    if (ahead) throw new Error(pick(`这里有 ${ahead} 个自己的提交，没法直接更新，请自己用 git 合并`, `there are ${plural(ahead, 'commit')} of your own here: merge with git yourself`));
    say(pick(`有 ${lines.length} 个新提交：`, `${plural(lines.length, 'new commit')}:`));
    for (const line of lines.slice(0, SHOWN)) say(`  ${line}`);
    if (lines.length > SHOWN) say(pick(`  还有 ${lines.length - SHOWN} 个`, `  and ${lines.length - SHOWN} more`));
    if (!/^(?:y|yes|是|好)$/i.test((await ask(pick('现在更新吗？(y/N) ', 'Update now? (y/N) '))).trim())) {
      say(pick('没有改动。', 'Nothing was changed.'));
      return 0;
    }
    const before = { firmware: version(), head: (await at('rev-parse', 'HEAD')).trim() };
    await at('merge', '--ff-only', '--quiet', '@{u}');
    if ((await at('diff', '--name-only', before.head, 'HEAD', '--', 'bridge/package-lock.json')).trim()) {
      say(pick('更新用到的包 …', 'Updating the packages ...'));
      try {
        await packages(path.join(root, 'bridge'));
      } catch (e) {
        err(pick(`代码更新了，用到的包没有装好（${e.message}）。先关掉 walkie，再运行：npm --prefix bridge ci`, `The code is updated, but its packages are not (${e.message}). Close walkie, then run: npm --prefix bridge ci`));
        return 1;
      }
    }
    say(pick('更新好了。正在运行的 walkie 要重新打开才会用上。', 'Updated. A walkie that is running has to be opened again to use it.'));
    const now = version();
    if (now !== before.firmware) say(pick(`手表的固件也有新的：${now}。插上线，运行 node tools/flash.mjs。`, `There is new firmware for the walkie as well: ${now}. Plug it in and run node tools/flash.mjs.`));
    return 0;
  } catch (e) {
    err(pick(`没有更新：${String(e.message).trim().split('\n')[0]}`, `Not updated: ${String(e.message).trim().split('\n')[0]}`));
    return 1;
  }
}
