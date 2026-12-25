// "现在什么版本", "用了哪些依赖": from the files a project keeps this in, without Claude and without the network.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pick, plural, strings } from '../i18n.js';

const SHOWN = 40;
const NAMED = 4;
const T = strings({
  title: ['用到的依赖', 'Packages in use'],
  none: ['没有找到写依赖的文件，或者里面是空的。', 'I found no file that lists packages, or it is empty.'],
  noVersion: ['没有找到版本号：项目文件里没写，也没有打过标签。', 'I found no version: no project file has one, and there is no tag.'],
  dev: ['开发用', 'for development'],
});

const read = (folder, file) => readFile(path.join(folder, file), 'utf8').then((t) => t.replace(/^\uFEFF/, ''), () => null);

// The lines of one [section] of a TOML file, without its comments. Enough for a name and a version; not a TOML reader.
function section(toml, name) {
  const lines = String(toml ?? '').split(/\r?\n/);
  const from = lines.findIndex((l) => l.trim() === `[${name}]`);
  if (from < 0) return [];
  const rest = lines.slice(from + 1);
  const to = rest.findIndex((l) => /^\s*\[/.test(l));
  return (to < 0 ? rest : rest.slice(0, to)).map((l) => l.replace(/\s#.*$/, '').trim()).filter((l) => l && !l.startsWith('#'));
}
const valueOf = (lines, key) => lines.map((l) => new RegExp(`^${key}\\s*=\\s*["']([^"']+)["']`).exec(l)?.[1]).find(Boolean) ?? null;
const crates = (lines) =>
  lines.flatMap((l) => {
    const [, name, wanted] = /^([\w-]+)\s*=\s*(.+)$/.exec(l) ?? [];
    return name ? [{ name, wanted: /^["']([^"']+)["']/.exec(wanted)?.[1] ?? /version\s*=\s*["']([^"']+)["']/.exec(wanted)?.[1] ?? '' }] : [];
  });
const python = (line) => {
  const [, name, wanted = ''] = /^([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*((?:[<>=!~]=?|===)[^;#]*)?/.exec(line.trim()) ?? [];
  return name ? [{ name, wanted: wanted.trim() }] : [];
};
const json = (text) => {
  try {
    const got = JSON.parse(text);
    return got && typeof got === 'object' ? got : null;
  } catch {
    return null;
  }
};
const entries = (of, dev = false) => (of && typeof of === 'object' ? Object.entries(of).map(([name, wanted]) => ({ name, wanted: typeof wanted === 'string' ? wanted : '', dev })) : []);

async function one(folder) {
  const [pkg, pyproject, needs, cargo, go] = await Promise.all(['package.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod'].map((f) => read(folder, f)));
  const node = pkg && json(pkg);
  const listed = /^dependencies\s*=\s*\[([\s\S]*?)\]\s*$/m.exec(section(pyproject, 'project').join('\n'))?.[1] ?? '';
  const uses = [
    ...entries(node?.dependencies),
    ...entries(node?.devDependencies, true),
    ...[...listed.matchAll(/["']([^"']+)["']/g)].flatMap(([, l]) => python(l)),
    ...(needs ?? '').split(/\r?\n/).filter((l) => /^\s*[A-Za-z0-9]/.test(l)).flatMap(python),
    ...crates(section(cargo, 'dependencies')),
    ...crates(section(cargo, 'dev-dependencies')).map((d) => ({ ...d, dev: true })),
    ...[...(go ?? '').matchAll(/^(?:require\s+)?\s*([\w.-]+\.[\w.-]+\/\S+)\s+(v\S+)(?!.*\/\/ indirect)/gm)].map(([, name, wanted]) => ({ name, wanted })),
  ];
  const versions = [
    ['package.json', typeof node?.version === 'string' ? node.version : null],
    ['pyproject.toml', valueOf(section(pyproject, 'project'), 'version') ?? valueOf(section(pyproject, 'tool.poetry'), 'version')],
    ['Cargo.toml', valueOf(section(cargo, 'package'), 'version')],
  ];
  const [file, version] = versions.find(([, v]) => v) ?? [null, null];
  return { version, file, uses: [...new Map(uses.map((d) => [d.name.toLowerCase(), { dev: false, ...d }]).reverse()).values()].reverse() };
}

// {version, file, uses: [{name, wanted, dev}], parts: [{name, version}]}. A project without such a file at its top is read one folder down: its parts.
export async function readManifest(folder) {
  const top = await one(folder);
  if (top.version || top.uses.length) return { ...top, parts: [] };
  const inside = (await readdir(folder, { withFileTypes: true }).catch(() => [])).filter((d) => d.isDirectory() && !/^(?:\.|node_modules$|dist$|build$|vendor$|venv$)/.test(d.name)).slice(0, 40);
  const parts = await Promise.all(inside.map(async (d) => ({ name: d.name, ...(await one(path.join(folder, d.name))) })));
  const uses = new Map();
  for (const d of parts.flatMap((p) => p.uses)) if (!uses.has(d.name) || (uses.get(d.name).dev && !d.dev)) uses.set(d.name, d);
  return { version: null, file: null, uses: [...uses.values()].sort((a, b) => Number(a.dev) - Number(b.dev)), parts: parts.filter((p) => p.version).map(({ name, version }) => ({ name, version })) };
}

// tag: what git/release.js sinceTag gives.
export function versionText({ version, file, parts = [] }, tag) {
  const since = tag?.ok && tag.tag ? pick(`最近的标签是 ${tag.tag}${tag.count ? `，之后有 ${tag.count} 个提交` : '，之后没有新的提交'}。`, `The latest tag is ${tag.tag}, ${tag.count ? `with ${plural(tag.count, 'commit')} since` : 'with nothing since'}.`) : '';
  const each = parts.slice(0, 5).map((p) => `${p.name} ${p.version}`).join(pick('、', ', ')) + (parts.length > 5 ? pick(' 等', ' and more') : '');
  if (parts.length) return { voice: [pick(`各部分有自己的版本：${each}。`, `Each part has its own: ${each}.`), since].filter(Boolean).join(pick('', ' ')) };
  if (!version && !since) return { voice: T.noVersion };
  const now = version ? pick(`${file} 里写的是 ${version}。`, `${file} says ${version}.`) : pick('项目文件里没写版本号。', 'No project file has a version.');
  return { voice: [now, since].filter(Boolean).join(pick('', ' ')) };
}

// {voice, page?} for `offer` in turn/turn.js. A row asks Claude what the package does here.
export function usesText({ uses }, { ask }) {
  if (!uses.length) return { voice: T.none };
  const main = uses.filter((d) => !d.dev);
  const dev = uses.length - main.length;
  const named = main.slice(0, NAMED).map((d) => d.name);
  const some = main.length > NAMED ? pick(' 等', ' and more') : '';
  const voice = main.length
    ? pick(`用了 ${main.length} 个依赖：${named.join('、')}${some}。${dev ? `另外 ${dev} 个只在开发时用。` : ''}`, `${plural(main.length, 'package')}: ${named.join(', ')}${some}.${dev ? ` ${dev} more only for development.` : ''}`)
    : pick(`没有运行时的依赖，${dev} 个只在开发时用。`, `None at run time, and ${dev} for development.`);
  return {
    voice,
    page: () => ({
      title: T.title,
      items: uses.slice(0, SHOWN).map((d) => ({
        label: d.name,
        detail: [d.wanted, d.dev ? T.dev : ''].filter(Boolean).join(' '),
        run: () => ask(pick(`${d.name} 在这个项目里用来做什么，用在哪些地方？`, `What does this project use ${d.name} for, and where?`)),
      })),
    }),
  };
}
