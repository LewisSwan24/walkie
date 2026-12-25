// A project at a glance: how many lines of which language, how many commits, since when and by how many people.
import { pick, plural } from '../i18n.js';
import { git } from './changes.js';

const LANGUAGES = {
  js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'JavaScript', ts: 'TypeScript', tsx: 'TypeScript', mts: 'TypeScript', py: 'Python', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', kts: 'Kotlin',
  swift: 'Swift', c: 'C', cpp: 'C++', cc: 'C++', cxx: 'C++', h: 'C/C++', hpp: 'C++', cs: 'C#', rb: 'Ruby', php: 'PHP', lua: 'Lua', gd: 'GDScript', dart: 'Dart', scala: 'Scala', sh: 'Shell', bash: 'Shell', ps1: 'PowerShell',
  html: 'HTML', css: 'CSS', scss: 'CSS', less: 'CSS', vue: 'Vue', svelte: 'Svelte', astro: 'Astro', sql: 'SQL', md: 'Markdown', mdx: 'Markdown', json: 'JSON', yml: 'YAML', yaml: 'YAML', toml: 'TOML',
};
const NOT_WRITTEN = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|[^/]+\.min\.(?:js|css)|[^/]+\.map|(?:vendor|node_modules|third_party)\/.*)$/;
const PROSE = new Set(['Markdown', 'JSON', 'YAML', 'TOML']);
const SHOWN = 8;
const HOT_DAYS = 90;

// {files, lines, languages: [{name, files, lines}], largest: [{file, lines}], hot: [{file, commits}] of the last three months, commits, since, people}, or null for a folder without git.
export async function readOverview(folder, options) {
  let out;
  try {
    out = await git(folder, ['grep', '-I', '-c', '-z', '--untracked', '-e', '', '--', '.'], options);
  } catch (err) {
    if (err.code !== 1) return null;
    out = ''; // nothing in it yet
  }
  const all = out.split('\n').flatMap((row) => {
    const m = /^([^\0]+)\0(\d+)$/.exec(row);
    return m && !NOT_WRITTEN.test(m[1]) ? [{ file: m[1], lines: Number(m[2]) }] : [];
  });
  const by = new Map();
  for (const f of all) {
    const name = LANGUAGES[/\.([^./]+)$/.exec(f.file)?.[1].toLowerCase()] ?? '';
    const l = by.get(name) ?? { name, files: 0, lines: 0 };
    l.files += 1;
    l.lines += f.lines;
    by.set(name, l);
  }
  const named = [...by.values()].filter((l) => l.name).sort((a, b) => b.lines - a.lines);
  const rest = [...named.slice(SHOWN), ...(by.has('') ? [by.get('')] : [])].reduce((sum, l) => ({ name: '', files: sum.files + l.files, lines: sum.lines + l.lines }), { name: '', files: 0, lines: 0 });
  const ask = (...args) => git(folder, args, options).then((t) => t.trim(), () => '');
  const [touched, count, dates, people] = await Promise.all([ask('log', `--since=${new Date(Date.now() - HOT_DAYS * 86_400_000).toISOString()}`, '--no-merges', '--name-only', '--relative', '--format=', '--', '.'), ask('rev-list', '--count', 'HEAD', '--', '.'), ask('log', '--reverse', '--format=%cI', '--', '.'), ask('log', '--format=%ae', '--', '.')]);
  const there = new Set(all.map((f) => f.file));
  const times = new Map(); // file -> in how many commits lately
  for (const file of touched.split('\n')) if (file) times.set(file, (times.get(file) ?? 0) + 1);
  return {
    files: all.length,
    lines: all.reduce((n, f) => n + f.lines, 0),
    languages: [...named.slice(0, SHOWN), ...(rest.files ? [rest] : [])],
    largest: all.filter((f) => !PROSE.has(LANGUAGES[/\.([^./]+)$/.exec(f.file)?.[1].toLowerCase()])).sort((a, b) => b.lines - a.lines).slice(0, 5),
    hot: [...times].filter(([file, n]) => n > 1 && there.has(file)).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([file, commits]) => ({ file, commits })),
    commits: Number(count) || 0,
    since: dates.split('\n')[0] || null,
    people: new Set(people.split('\n').filter(Boolean)).size,
  };
}

const READ = 60; // lines of a file on the watch

// The list under it: the languages, and the files that change most, each to read. read(file) -> {text}; tell(text) puts a text on the watch.
export function overviewPage(name, o, { read, tell, uses = null, version = '' }) {
  if (!o?.languages.length) return null;
  const show = async (file) => {
    const lines = ((await read(file)).text ?? '').split('\n');
    tell(`${file}\n${lines.slice(0, READ).join('\n')}${lines.length > READ ? '\n…' : ''}`);
  };
  return () => ({
    title: name,
    items: [
      { label: pick('每种语言多少行', 'Lines by language'), detail: `${o.lines}`, run: () => tell(o.languages.map((l) => `${l.name || pick('其他', 'Other')}: ${l.lines}`).join('\n')) },
      ...(version ? [{ label: pick('版本', 'Version'), run: () => tell(version) }] : []),
      ...(uses ? [{ label: pick('用到的依赖', 'Packages in use'), open: uses }] : []),
      ...(o.hot ?? []).map((f) => ({ label: f.file.split('/').at(-1), detail: pick(`改过 ${f.commits} 次`, `${f.commits} commits`), run: () => show(f.file).catch((err) => tell(err.message)) })),
    ],
  });
}

export function overviewText(name, o) {
  if (!o) return { voice: pick('这个项目没有用 Git，我数不了。', 'This project does not use Git, so I cannot count it.') };
  const code = o.languages.filter((l) => l.name && !PROSE.has(l.name));
  const top = code[0] ?? o.languages[0];
  const began = /^\d{4}-\d\d/.test(o.since ?? '') ? new Date(o.since).toLocaleDateString(pick('zh-CN', 'en-US'), { year: 'numeric', month: 'long' }) : '';
  const voice = pick(
    `${name} 有 ${o.files} 个文件，${o.lines} 行${top?.name ? `，最多的是 ${top.name}` : ''}。${o.commits ? `${began ? `从 ${began} 开始，` : ''}提交过 ${o.commits} 次${o.people > 1 ? `，${o.people} 个人写的` : ''}。` : ''}`,
    `${name} has ${plural(o.files, 'file')} and ${plural(o.lines, 'line')}${top?.name ? `, most of it ${top.name}` : ''}.${o.commits ? ` ${plural(o.commits, 'commit')}${began ? ` since ${began}` : ' so far'}${o.people > 1 ? ` by ${o.people} people` : ''}.` : ''}`,
  );
  const hot = o.hot?.length ? ['', pick('最近三个月改得最多：', 'Changed most in three months:'), ...o.hot.map((f) => pick(`${f.file}: ${f.commits} 次`, `${f.file}: ${f.commits}`))] : [];
  return { voice, screen: [voice, '', ...o.languages.map((l) => `${l.name || pick('其他', 'Other')}: ${l.lines}`), ...hot].join('\n') };
}
