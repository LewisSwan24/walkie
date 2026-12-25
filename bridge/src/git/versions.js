// "版本对不对": the Node and Python versions that a project asks for, next to those of this PC. It only looks; installing another one is for them.
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pick, strings } from '../i18n.js';

const T = strings({
  title: ['需要的版本', 'Versions it asks for'],
  none: ['这个项目没有写需要哪个版本。', 'This project does not say which versions it needs.'],
  good: ['版本都对。', 'The versions are right.'],
  missing: ['没有装', 'not installed'],
});

const run = (file, args, cwd) =>
  new Promise((resolve) => {
    execFile(file, args, { cwd, timeout: 8000, windowsHide: true }, (err, out, more) => resolve(err ? '' : `${out}${more ?? ''}`));
  });

const parts = (v) => (/^v?(\d+(?:\.\d+)*)/.exec(v.trim())?.[1] ?? '').split('.').filter(Boolean).map(Number);
const order = (a, b) => {
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) - (b[i] ?? 0);
  return 0;
};

// Whether a version fits what was asked for: "22", "v20.11", ">=18 <23", "^20.1.0", "~3.12", "18 || 20", "20.x". null for what cannot be read, such as lts/*.
export function fits(version, wanted) {
  const have = parts(version);
  const one = (range) => {
    const tests = range.replace(/(>=|<=|>|<|\^|~=|~|==|=)\s+/g, '$1').split(/[\s,]+/).filter(Boolean).map((t) => {
      const m = /^(>=|<=|>|<|\^|~=|~|==|=)?v?(\d+(?:\.(?:\d+|[xX*]))*)$/.exec(t);
      if (!m) return t === '*' ? true : null;
      const want = m[2].split('.').filter((p) => /^\d+$/.test(p)).map(Number);
      const same = (n) => want.slice(0, n).every((p, i) => p === (have[i] ?? 0));
      const past = order(have, want);
      if (m[1] === '>=') return past >= 0;
      if (m[1] === '<=') return past <= 0 || same(want.length);
      if (m[1] === '>') return past > 0 && !same(want.length);
      if (m[1] === '<') return past < 0;
      if (m[1] === '^') return past >= 0 && same(want.findIndex((p) => p > 0) + 1 || want.length);
      if (m[1] === '~') return past >= 0 && same(Math.min(2, want.length));
      if (m[1] === '~=') return past >= 0 && same(Math.max(1, want.length - 1));
      return same(want.length);
    });
    return tests.includes(null) || !tests.length ? null : tests.every(Boolean);
  };
  const all = String(wanted).split('||').map((r) => one(r.trim()));
  return all.includes(true) ? true : all.includes(null) ? null : false;
}

// [{name, wanted, from, have, ok}]: from is the file that says so, have is '' when it is not installed, ok is null when it cannot be told.
export async function readVersions(folder, { ask = run } = {}) {
  const read = (name) => readFile(path.join(folder, name), 'utf8').catch(() => '');
  const line = (text) => text.split('\n').map((l) => l.replace(/#.*/, '').trim()).find(Boolean) ?? '';
  const [nvm, nodeVersion, pack, pythonVersion, project] = await Promise.all([read('.nvmrc'), read('.node-version'), read('package.json'), read('.python-version'), read('pyproject.toml')]);
  let engines = '';
  try {
    engines = JSON.parse(pack).engines?.node ?? '';
  } catch {
    // no package.json, or not one that can be read
  }
  const first = (...found) => found.find(([wanted]) => typeof wanted === 'string' && wanted);
  const node = first([line(nvm), '.nvmrc'], [line(nodeVersion), '.node-version'], [engines, 'package.json']);
  const python = first([line(pythonVersion), '.python-version'], [/^\s*requires-python\s*=\s*["']([^"']+)["']/m.exec(project)?.[1], 'pyproject.toml']);
  const here = async (name, found, ...ways) => {
    if (!found) return [];
    let have = '';
    for (const [file, args] of ways) {
      have = parts((await ask(file, args, folder)).replace(/^Python\s+/i, '')).join('.');
      if (have) break;
    }
    return [{ name, wanted: found[0], from: found[1], have, ok: have ? fits(have, found[0]) : false }];
  };
  return (await Promise.all([here('Node', node, ['node', ['--version']]), here('Python', python, ['python', ['--version']], ['python3', ['--version']])])).flat();
}

const said = (v) => (v.have ? pick(`${v.name} 要 ${v.wanted}，这里是 ${v.have}`, `${v.name}: it asks for ${v.wanted}, here it is ${v.have}`) : pick(`${v.name} 要 ${v.wanted}，这台电脑没有装`, `${v.name}: it asks for ${v.wanted}, and this PC has none`));

// {voice, page?} for `offer` in turn/turn.js. tell(text): puts a text on the watch.
export function versionsText(list, { tell }) {
  if (!list.length) return { voice: T.none };
  const wrong = list.filter((v) => v.ok === false);
  const voice = wrong.length ? `${wrong.map(said).join(pick('；', '; '))}${pick('。', '.')}` : list.every((v) => v.ok) ? `${T.good}${pick('', ' ')}${list.map((v) => `${v.name} ${v.have}`).join(pick('，', ', '))}${pick('。', '.')}` : `${list.map(said).join(pick('；', '; '))}${pick('。', '.')}`;
  return { voice, page: () => ({ title: T.title, items: list.map((v) => ({ label: `${v.name} ${v.wanted}`, detail: v.have || T.missing, run: () => tell(`${said(v)}\n${v.from}`) })) }) };
}
