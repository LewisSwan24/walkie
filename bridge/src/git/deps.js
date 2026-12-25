// "依赖有没有更新": what `npm outdated` says of the project, sorted into what should be safe to take and what may break something. Updating is for Claude,
// with a yes. npm asks its registry for the newest versions, as it does when they run it themselves.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pick, plural, strings } from '../i18n.js';

const SHOWN = 20;
const T = strings({
  title: ['可以更新的依赖', 'Packages to update'],
  notNpm: ['这个项目不是用 npm 的，我看不了。', 'This project does not use npm, so I cannot look.'],
  failed: ['npm 没有答上来，可能没有网络，或者依赖还没装。', 'npm gave no answer: there may be no network, or the packages are not installed.'],
  none: ['依赖都是新的。', 'Every package is up to date.'],
  small: ['小更新', 'small'],
  large: ['大版本', 'major'],
});

const run = (folder) =>
  new Promise((resolve, reject) => {
    const [file, args] = process.platform === 'win32' ? ['cmd.exe', ['/d', '/c', 'npm outdated --json']] : ['npm', ['outdated', '--json']];
    // It ends with 1 when something is old, and prints the list all the same.
    execFile(file, args, { cwd: folder, timeout: 60_000, windowsHide: true, maxBuffer: 8 << 20 }, (err, out) => (err && !String(out).trim() ? reject(err) : resolve(String(out))));
  });

// Whether going from one version to another may break something: the first number that is not 0 goes up.
export function isLarge(from, to) {
  const [a, b] = [from, to].map((v) => String(v).split('-')[0].split('.').map(Number));
  const at = a.findIndex((n) => n !== 0);
  return at < 0 ? true : b.slice(0, at + 1).some((n, i) => n !== a[i]);
}

// {ok, list: [{name, from, to, large}]} or {ok: false, why: 'not-npm' | 'failed'}
export async function readDeps(folder, { ask = run } = {}) {
  if (!existsSync(path.join(folder, 'package.json')) || ['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'].some((f) => existsSync(path.join(folder, f)))) return { ok: false, why: 'not-npm' };
  let all;
  try {
    all = JSON.parse((await ask(folder)).trim() || '{}');
  } catch {
    return { ok: false, why: 'failed' };
  }
  if (all.error) return { ok: false, why: 'failed' };
  const list = Object.entries(all).flatMap(([name, d]) => {
    const one = Array.isArray(d) ? d[0] : d; // a package that several parts of the repository use
    return one?.current && one.latest && one.current !== one.latest ? [{ name, from: String(one.current), to: String(one.latest), large: isLarge(one.current, one.latest) }] : [];
  });
  return { ok: true, list: list.sort((a, b) => Number(a.large) - Number(b.large) || a.name.localeCompare(b.name)) };
}

// {voice, page?} for `offer` in turn/turn.js. ask(text): sends it to Claude. tell(text): puts a text on the watch.
export function depsText(r, { ask, tell }) {
  if (!r.ok) return { voice: r.why === 'not-npm' ? T.notNpm : T.failed };
  if (!r.list.length) return { voice: T.none };
  const small = r.list.filter((d) => !d.large);
  const large = r.list.filter((d) => d.large);
  const named = (l) => l.slice(0, SHOWN).map((d) => `${d.name} ${d.from} → ${d.to}`).join(pick('、', ', '));
  const voice = [
    small.length ? pick(`${small.length} 个依赖有小更新。`, `${plural(small.length, 'package has a small update', 'packages have small updates')}.`) : '',
    large.length ? pick(`${large.length} 个有新的大版本，升级可能要改代码：${large.slice(0, 2).map((d) => d.name).join('、')}${large.length > 2 ? ' 等' : ''}。`, `${plural(large.length, 'has a new major version', 'have new major versions')}, which may need changes: ${large.slice(0, 2).map((d) => d.name).join(', ')}${large.length > 2 ? ' and more' : ''}.`) : '',
  ].filter(Boolean).join(pick('', ' '));
  return {
    voice,
    page: () => ({
      title: T.title,
      items: [
        ...(small.length ? [{ label: pick('让 Claude 做小更新', 'Have Claude take the small ones'), run: () => ask(pick(`更新这些依赖，只到这里写的版本：${named(small)}。更新完跑一遍测试，有没过的就告诉我是哪个引起的。不要动别的依赖，不要提交。`, `Update these packages, to these versions only: ${named(small)}. Then run the tests, and tell me which package is behind any that fail. Leave the other packages alone and do not commit.`)) }] : []),
        ...(large.length ? [{ label: pick('大版本要改什么', 'What the major ones need'), run: () => ask(pick(`这些依赖有新的大版本：${named(large)}。看看我们用到了哪些会变的地方，每个要改多少、值不值得现在升。先不要更新。`, `These packages have new major versions: ${named(large)}. See which of the changes touch how we use them, how much work each is, and whether it is worth it now. Do not update yet.`)) }] : []),
        ...r.list.slice(0, SHOWN).map((d) => ({ label: d.name, detail: d.large ? T.large : T.small, run: () => tell(`${d.name}\n${d.from} → ${d.to}\n${d.large ? T.large : T.small}`) })),
      ],
    }),
  };
}
