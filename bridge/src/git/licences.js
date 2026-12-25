// "依赖是什么许可证": the licences of the packages of an npm project, as the packages themselves state them, and those that ask for a closer look. It reads
// package-lock.json and node_modules and no network. What a licence means for them is not for walkie to say.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pick, plural, strings } from '../i18n.js';

const SHOWN = 20;
const T = strings({
  title: ['依赖的许可证', 'Licences of the packages'],
  notNpm: ['没有找到 package-lock.json，我看不了。', 'There is no package-lock.json, so I cannot look.'],
  none: ['这个项目没有依赖。', 'This project has no packages.'],
  unknown: ['没写', 'not stated'],
  dev: ['只在开发时用', 'for development only'],
});

const COPYLEFT = /\b(?:A?GPL|LGPL|MPL|EPL|EUPL|CDDL|OSL|SSPL|CC-BY-SA)\b/i;
const CLOSED = /UNLICENSED|SEE LICEN[CS]E|BUSL|CC-BY-NC|Commons-Clause/i;

// 'plain', 'copyleft' (it asks for something in return), 'closed' (use is limited) or 'unknown'. Of "MIT OR GPL-3.0" they may take the plain one.
export function kindOf(licence) {
  if (!licence) return 'unknown';
  const kinds = String(licence).replace(/^\(|\)$/g, '').split(/\s+OR\s+/i).map((l) => (CLOSED.test(l) ? 'closed' : COPYLEFT.test(l) ? 'copyleft' : 'plain'));
  return ['plain', 'copyleft', 'closed'].find((k) => kinds.includes(k));
}

const stated = (p) => {
  const l = p?.license ?? p?.licenses;
  if (Array.isArray(l)) return l.map((x) => x?.type ?? x).filter((x) => typeof x === 'string').join(' OR ');
  return typeof l === 'string' ? l : typeof l?.type === 'string' ? l.type : '';
};

// [{name, version, licence, kind, dev}], those to look at first; null without a lock file that can be read.
export async function readLicences(folder) {
  let packages;
  try {
    ({ packages } = JSON.parse(await readFile(path.join(folder, 'package-lock.json'), 'utf8')));
  } catch {
    return null;
  }
  if (!packages || typeof packages !== 'object') return null;
  const seen = new Map();
  await Promise.all(Object.entries(packages).map(async ([place, p]) => {
    const at = place.lastIndexOf('node_modules/');
    if (at < 0 || p.link) return; // the project itself, or a part of it
    const name = p.name ?? place.slice(at + 'node_modules/'.length);
    // A name in the lock file is only followed downwards.
    const licence = stated(p) || (place.split('/').includes('..') || path.isAbsolute(place) ? '' : stated(await readFile(path.join(folder, place, 'package.json'), 'utf8').then(JSON.parse).catch(() => null)));
    const key = `${name}@${p.version}`;
    const dev = Boolean(p.dev || p.devOptional);
    const one = seen.get(key);
    if (one) one.dev &&= dev;
    else seen.set(key, { name, version: String(p.version ?? ''), licence, kind: kindOf(licence), dev });
  }));
  const order = { closed: 0, copyleft: 1, unknown: 2, plain: 3 };
  return [...seen.values()].sort((a, b) => Number(a.dev) - Number(b.dev) || order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
}

// {voice, page?} for `offer` in turn/turn.js. ask(text): sends it to Claude. tell(text): puts a text on the watch.
export function licencesText(list, { ask, tell }) {
  if (!list) return { voice: T.notNpm };
  if (!list.length) return { voice: T.none };
  const of = (p) => p.licence || T.unknown;
  const by = new Map();
  for (const p of list) by.set(of(p), (by.get(of(p)) ?? 0) + 1);
  const [top] = [...by].sort((a, b) => b[1] - a[1]);
  const look = list.filter((p) => p.kind !== 'plain');
  const shipped = look.filter((p) => !p.dev);
  const named = (l, n) => l.slice(0, n).map((p) => pick(`${p.name}（${of(p)}）`, `${p.name} (${of(p)})`)).join(pick('、', ', '));
  const voice = [
    pick(`${list.length} 个依赖，最多的是 ${top[0]}，${top[1]} 个。`, `${plural(list.length, 'package')}, most often ${top[0]}: ${top[1]}.`),
    shipped.length ? pick(`有 ${shipped.length} 个要看一眼：${named(shipped, 3)}${shipped.length > 3 ? ' 等' : ''}。`, `${shipped.length} to look at: ${named(shipped, 3)}${shipped.length > 3 ? ' and more' : ''}.`) : pick('发布时用到的都是宽松的许可证。', 'Those that ship all have permissive licences.'),
    look.length > shipped.length ? pick(`另外 ${look.length - shipped.length} 个只在开发时用。`, `${look.length - shipped.length} more are for development only.`) : '',
  ].filter(Boolean).join(pick('', ' '));
  return {
    voice,
    page: () => ({
      title: T.title,
      items: [
        ...(look.length ? [{ label: pick('让 Claude 看看怎么用到的', 'Have Claude see how they are used'), run: () => ask(pick(`这些依赖的许可证要留意：${named(look, SHOWN)}。逐个看看我们在哪里用到、会不会跟着发布出去、许可证文件里写了什么要求，有没有宽松一些的替代。只看，不要改。`, `These packages have licences to look at: ${named(look, SHOWN)}. For each, find where we use it, whether it ships with the product, what its licence file asks for, and whether there is a permissive package instead. Only look, change nothing.`)) }] : []),
        ...(look.length ? look : list).slice(0, SHOWN).map((p) => ({ label: p.name, detail: of(p), run: () => tell(`${p.name} ${p.version}\n${of(p)}${p.dev ? `\n${T.dev}` : ''}`) })),
      ],
    }),
  };
}
