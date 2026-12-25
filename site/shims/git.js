// The part of git that the bridge asks for, over the files in memory: what has changed, the diff, the commits, an index of its own for each
// turn, taking a turn back, and a second folder to try something in. The diffs and patches are made by the package `diff`.
import path from 'path-browserify';
import { applyPatch, createTwoFilesPatch, parsePatch, reversePatch, structuredPatch } from 'diff';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from './fs.js';

const repos = new Map(); // folder -> {commits: [{hash, at, who, message, tree}], the newest first}
const indexes = new Map(); // an index file, or a folder for its own -> tree
const trees = new Map(); // hash -> Map(path -> text)

const fail = (say) => {
  throw Object.assign(new Error(`git: ${say}`), { code: 128 });
};
function hashOf(text) {
  let out = '';
  for (let k = 0; out.length < 40; k++) {
    let h = 2166136261 ^ (k * 0x9e3779b9);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    out += (h >>> 0).toString(16).padStart(8, '0');
  }
  return out.slice(0, 40);
}

function topOf(folder) {
  for (let at = path.resolve('/', folder); ; at = path.dirname(at)) {
    if (repos.has(at)) return at;
    if (at === '/') return fail('not a git repository');
  }
}
function working(top) {
  const out = new Map();
  const into = (dir) => {
    for (const e of readdirSync(path.join(top, dir), { withFileTypes: true })) {
      const at = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) into(at);
      else out.set(at, readFileSync(path.join(top, at), 'utf8'));
    }
  };
  into('');
  return new Map([...out].sort(([a], [b]) => (a < b ? -1 : 1)));
}

const names = (a, b) => [...new Set([...a.keys(), ...b.keys()])].filter((f) => a.get(f) !== b.get(f)).sort();
function patchOf(from, to, files) {
  return files.map((f) => {
    const [a, b] = [from.get(f), to.get(f)];
    const head = `diff --git a/${f} b/${f}\n${a === undefined ? 'new file mode 100644\n' : b === undefined ? 'deleted file mode 100644\n' : ''}`;
    const text = createTwoFilesPatch(a === undefined ? '/dev/null' : `a/${f}`, b === undefined ? '/dev/null' : `b/${f}`, a ?? '', b ?? '', '', '', { context: 3 });
    return head + text.slice(text.indexOf('--- ')).replace(/^(--- .*|\+\+\+ .*)\t$/gm, '$1');
  }).join('');
}
function counts(from, to, files, zero) {
  return files.map((f) => {
    const lines = structuredPatch(f, f, from.get(f) ?? '', to.get(f) ?? '').hunks.flatMap((h) => h.lines);
    return `${lines.filter((l) => l[0] === '+').length}\t${lines.filter((l) => l[0] === '-').length}\t${f}${zero ? '\0' : '\n'}`;
  }).join('');
}

// Every file of the patch has to fit before the first is written.
function apply(top, patch, { reverse, check }) {
  const writes = patch.split(/^(?=diff --git )/m).filter(Boolean).map((part) => {
    let p = parsePatch(part.slice(part.indexOf('--- ')))[0];
    if (reverse) p = reversePatch(p);
    const name = (n) => n.trim().replace(/^[ab]\//, '');
    const [from, to] = [name(p.oldFileName), name(p.newFileName)];
    const at = path.join(top, to === '/dev/null' ? from : to);
    if (from === '/dev/null' ? existsSync(at) : !existsSync(at)) fail('patch does not apply');
    const next = applyPatch(from === '/dev/null' ? '' : readFileSync(at, 'utf8'), p);
    if (next === false) fail('patch does not apply');
    return { at, text: to === '/dev/null' ? null : next };
  });
  if (check) return;
  for (const { at, text } of writes) {
    mkdirSync(path.dirname(at), { recursive: true });
    if (text === null) rmSync(at);
    else writeFileSync(at, text);
  }
}

function command(args, { cwd, env, input }) {
  let who = 'demo';
  const all = [...args];
  while (all[0]?.startsWith('-')) {
    if (all.shift() === '-c') who = /^user\.name=(.*)$/.exec(all.shift())?.[1] ?? who;
  }
  const verb = all.shift();
  if (verb === 'init') {
    repos.set(path.resolve('/', cwd), { commits: [] });
    return '';
  }
  const top = topOf(cwd);
  const repo = repos.get(top);
  const own = env?.GIT_INDEX_FILE ?? top;
  const head = () => repo.commits[0] ?? fail('no commit yet');
  const index = () => indexes.get(own) ?? repo.commits[0]?.tree ?? new Map();
  const cut = all.indexOf('--');
  const paths = (cut < 0 ? [] : all.slice(cut + 1)).map((p) => p.replace(/^:\(top\)/, '')).filter((p) => p !== '.');
  const flags = (cut < 0 ? all : all.slice(0, cut)).filter((a) => a.startsWith('-'));
  const words = (cut < 0 ? all : all.slice(0, cut)).filter((a) => !a.startsWith('-'));
  const flag = (name) => flags.includes(name);
  const only = (files) => (paths.length ? files.filter((f) => paths.includes(f)) : files);
  const commit = (ref) => (ref === undefined || /^(?:HEAD(?:\^\{commit\})?|(?:refs\/heads\/)?main)$/.test(ref) ? head() : (repo.commits.find((c) => /^[0-9a-f]{4,40}$/.test(ref) && c.hash.startsWith(ref)) ?? fail(`bad revision ${ref}`)));
  const tree = (ref) => trees.get(ref) ?? commit(ref).tree;
  const compare = (from, to) => (flag('--numstat') ? counts(from, to, only(names(from, to)), flag('-z')) : patchOf(from, to, only(names(from, to))));

  if (verb === 'config' || verb === 'stash') return '';
  if (verb === 'add') {
    indexes.set(own, working(top));
    return '';
  }
  if (verb === 'write-tree') {
    const hash = hashOf(JSON.stringify([...index()]));
    trees.set(hash, index());
    return `${hash}\n`;
  }
  if (verb === 'commit') {
    const at = new Date().toISOString();
    const message = args[args.indexOf('-m') + 1];
    repo.commits.unshift({ hash: hashOf(at + message + JSON.stringify([...index()])), at, who, message, tree: index() });
    return '';
  }
  if (verb === 'rev-parse') {
    if (flag('--abbrev-ref')) return 'main\n';
    if (flag('--show-prefix')) return `${path.relative(top, path.resolve('/', cwd))}\n`;
    const out = flag('--show-toplevel') ? [top] : [];
    if (flag('--git-path')) out.push(...words.map((w) => `.git/${w}`));
    else if (words.length) out.push(commit(words[0]).hash);
    return `${out.join('\n')}\n`;
  }
  if (verb === 'for-each-ref') return repo.commits.length ? `main\0*\0${head().at}\0${head().message}\n` : '';
  if (verb === 'status') {
    const [was, staged, now] = [repo.commits[0]?.tree ?? new Map(), index(), working(top)];
    const lines = names(was, now).map((f) => {
      if (!was.has(f)) return staged.has(f) ? `1 A. N... 000000 100644 100644 0 0 ${f}` : `? ${f}`;
      return `1 .${now.has(f) ? 'M' : 'D'} N... 100644 100644 100644 0 0 ${f}`;
    });
    if (flag('--branch')) lines.unshift(`# branch.oid ${repo.commits[0]?.hash ?? '(initial)'}`, '# branch.head main');
    return lines.map((l) => l + (flag('-z') ? '\0' : '\n')).join('');
  }
  if (verb === 'diff') {
    if (flag('--cached')) return compare(tree(words[0]), index());
    if (words.length === 2) return compare(tree(words[0]), tree(words[1]));
    const from = tree(words[0]);
    const now = working(top);
    for (const f of now.keys()) if (!from.has(f) && !index().has(f)) now.delete(f); // not known to git yet
    return compare(from, now);
  }
  if (verb === 'show') {
    const c = commit(words[0]);
    return compare(repo.commits[repo.commits.indexOf(c) + 1]?.tree ?? new Map(), c.tree);
  }
  if (verb === 'log') {
    if (words[0]?.includes('..')) fail('no upstream');
    const most = flags.map((f) => /^(?:--max-count=|-)(\d+)$/.exec(f)?.[1]).find(Boolean) ?? 1000;
    const since = Date.parse(flags.find((f) => f.startsWith('--since='))?.slice(8) ?? '') || 0;
    const form = flags.find((f) => f.startsWith('--format='))?.slice(9) ?? '%H';
    const list = words[0] && words[0] !== 'HEAD' ? [commit(words[0])] : [...repo.commits].filter((c) => Date.parse(c.at) >= since);
    const of = (c) => ({ '%h': c.hash.slice(0, 7), '%H': c.hash, '%cI': c.at, '%cs': c.at.slice(0, 10), '%an': c.who, '%ae': c.who, '%s': c.message.split('\n')[0], '%B': c.message, '%x00': '\0', '%x01': '\x01', '%x09': '\t' });
    if (flag('--reverse')) list.reverse();
    return list.slice(0, Number(most)).map((c) => `${form.replace(/%(?:x\d\d|cI|cs|an|ae|[hHsB])/g, (k) => of(c)[k] ?? '')}\n`).join('');
  }
  if (flag('--left-right')) return '0\t0\n'; // there is the one branch
  if (verb === 'rev-list') return `${repo.commits.length}\n`;
  if (verb === 'grep' && flag('-c')) return [...working(top)].map(([f, text]) => `${f}\0${text.replace(/\n$/, '').split('\n').length}\n`).join('');
  if (verb === 'grep') {
    const has = (t, q) => (flag('-i') ? t.toLowerCase().includes(q.toLowerCase()) : flag('-w') ? t.split(/\W+/).includes(q) : t.includes(q));
    const forms = flag('-E') ? words.map((q) => new RegExp(q.replaceAll('[:space:]', '\\s'), flag('-i') ? 'i' : '')) : null;
    const same = (t) => (forms ? forms.some((f) => f.test(t)) : words.some((q) => has(t, q)));
    const rows = [...working(top)].flatMap(([f, text]) => text.split('\n').flatMap((line, i) => (same(line) ? [`${f}\0${i + 1}\0${line}\n`] : [])));
    if (!rows.length) throw Object.assign(new Error('nothing found'), { code: 1 });
    return rows.join('');
  }
  if (verb === 'blame') { // each line goes to the oldest commit of those that have had it ever since
    const file = paths[0];
    const [from, to] = /^\d+,\d+$/.test(words[0] ?? '') ? words[0].split(',').map(Number) : [1, Infinity];
    const has = (c, line) => c.tree.get(file)?.split('\n').includes(line);
    return (working(top).get(file) ?? fail('no such path')).replace(/\n$/, '').split('\n').map((line, i) => {
      if (i + 1 < from || i + 1 > to) return '';
      let by = null;
      for (const c of repo.commits) {
        if (!has(c, line)) break;
        by = c;
      }
      const about = by ? `author ${by.who}\nauthor-time ${Math.floor(Date.parse(by.at) / 1000)}\nsummary ${by.message.split('\n')[0]}\n` : 'author Not Committed Yet\n';
      return `${(by?.hash ?? '').padEnd(40, '0')} ${i + 1} ${i + 1}\n${about}\t${line}\n`;
    }).join('');
  }
  if (verb === 'ls-files') return [...new Set([...index().keys(), ...working(top).keys()])].sort().map((f) => `${f}\0`).join('');
  if (verb === 'apply') {
    apply(top, input ?? '', { reverse: flag('--reverse'), check: flag('--check') });
    return '';
  }
  if (verb === 'worktree' && words[0] === 'add') {
    const at = path.resolve('/', words[1]);
    const c = commit(words[2]);
    mkdirSync(at, { recursive: true });
    for (const [f, text] of c.tree) {
      mkdirSync(path.dirname(path.join(at, f)), { recursive: true });
      writeFileSync(path.join(at, f), text);
    }
    repos.set(at, { commits: [c] });
    return '';
  }
  if (verb === 'worktree' && words[0] === 'remove') {
    repos.delete(words[1]);
    indexes.delete(words[1]);
    rmSync(words[1], { recursive: true, force: true });
    return '';
  }
  if (verb === 'worktree') return '';
  return fail(`${verb} is not here`);
}

// As execFile runs it: the answer comes later, so that what is written to stdin is there.
export function git(args, options, done) {
  let input;
  const child = { pid: 0, stdin: { on() {}, write() {}, end: (text) => (input = text) }, stdout: null, stderr: null, on() {}, kill: () => false };
  setTimeout(() => {
    let out;
    try {
      out = command(args, { ...options, input });
    } catch (err) {
      return done(err, '', err.message);
    }
    done(null, out, '');
  });
  return child;
}
