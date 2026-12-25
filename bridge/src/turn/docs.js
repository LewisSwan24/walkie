// The documents of a project, to read on the wrist or have read out without asking Claude: README, CHANGELOG, and whatever else is Markdown or
// plain text. Only files git knows or would take are offered, so nothing that is ignored (keys, .env, build output) can be opened from here.
// A folder that is no repository has nothing to say what is private: there it is the README and its like, and the Markdown in docs/.
import { closeSync, fstatSync, openSync, readdirSync, readSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { git } from '../git/changes.js';
import { language, pick, strings } from '../i18n.js';

const KINDS = /\.(?:md|mdx|markdown|txt|rst|adoc)$/i;
const PRIVATE = /(?:^|[/\\])\.env|secret|credential|password|private[-_]?key|token/i;
const WELL_KNOWN = /^(?:readme|changelog|contributing|todo|notes)(?:[.-][\w-]+)?\.(?:md|markdown|txt)$/i;
const MAX_LIST = 60;
const MAX_BYTES = 400 * 1024;
const FRESH_MS = 15_000;
const T = strings({
  row: ['文档', 'Documents'],
  show: ['在手表上看', 'Read it here'],
  aloud: ['从头读出来', 'Read it out'],
  none: [(name) => `没找到叫「${name}」的文档。`, (name) => `There is no document called ${name}.`],
  cannot: ['这个文档打不开。', 'That document cannot be opened.'],
});

// Known by another name.
const ALIASES = [
  [/^(?:项目)?(?:说明|自述|介绍)(?:文件|文档|书)?$/u, 'readme'],
  [/^(?:更新|变更|改动)(?:日志|记录|说明)$/u, 'changelog'],
  [/^(?:待办|待办事项|todo\s*list)$/iu, 'todo'],
];
const KNOWN = '(?:项目)?(?:说明|自述|介绍)(?:文件|文档|书)|(?:更新|变更|改动)(?:日志|记录)|read ?me|change ?log|[\\w./ -]*?[\\w-](?:\\.| ?点 ?| dot )(?:md|mdx|txt|rst)';
const ASKS = [
  new RegExp(`^(?:请|帮我|给我)?\\s*(?:读|念|看)\\s*(?:一下|一遍|给我听)?\\s*(${KNOWN})\\s*(?:文件|文档)?\\s*(?:给我听(?:听)?|出来)?$`, 'iu'),
  new RegExp(`^(?:请|帮我)?\\s*把\\s*(${KNOWN})\\s*(?:文件|文档)?\\s*(?:读|念)\\s*(?:一下|一遍|出来|给我听(?:听)?)?$`, 'iu'),
  new RegExp(`^(?:please )?read (?:me |out )?(?:the )?(${KNOWN})(?: file)?(?: to me| aloud| out)?$`, 'iu'),
];
// The document in "读一下 README", or null. Any other thing to read is Claude's.
export function readDocName(text) {
  const said = String(text ?? '').trim().replace(/[。.!！?？]+$/u, '');
  for (const p of ASKS) {
    const m = p.exec(said);
    if (m) return m[1].trim().replace(/ ?点 ?| dot /giu, '.');
  }
  return null;
}

const plain = (s) => s.toLowerCase().replace(/\.[a-z]+$/, '').replace(/[\s\-_.]+/g, '');

// The one of `list` (paths, the likeliest first) that they mean.
export function findDoc(list, name) {
  const alias = ALIASES.find(([p]) => p.test(name))?.[1] ?? name;
  const wanted = plain(alias.split('/').at(-1));
  const where = alias.includes('/') ? alias.toLowerCase() : '';
  const fits = (f) => plain(f.split('/').at(-1));
  const pool = where ? list.filter((f) => f.toLowerCase().endsWith(where)) : list;
  return pool.find((f) => fits(f) === wanted) ?? (wanted.length > 2 ? pool.find((f) => fits(f).startsWith(wanted)) : null) ?? null;
}

// [{title, text}]: a Markdown text by its headings of the first two levels it uses.
export function sections(text) {
  const out = [{ title: '', lines: [] }];
  let fenced = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
    const m = fenced ? null : /^#{1,3}\s+(.+?)\s*#*$/.exec(line);
    if (m) out.push({ title: m[1].replace(/[*_`]|<[^>]+>/g, '').trim(), lines: [line] });
    else out.at(-1).lines.push(line);
  }
  return out.map((s) => ({ title: s.title, text: s.lines.join('\n').trim() })).filter((s) => s.text && s.text !== `# ${s.title}`);
}

function without(folder) {
  const names = (dir) => {
    try {
      return readdirSync(path.join(folder, dir));
    } catch {
      return [];
    }
  };
  return [...names('.').filter((f) => WELL_KNOWN.test(f)), ...names('docs').filter((f) => /\.(?:md|markdown)$/i.test(f)).map((f) => `docs/${f}`)];
}

// show({screen, voice}): puts a text on the S3 and says something. aloud(text): reads a text out.
export function createDocs({ folderOf, now = () => Date.now() }) {
  const kept = new Map(); // project -> {at, list}

  async function list(project) {
    const old = kept.get(project);
    if (old && now() - old.at < FRESH_MS) return old.list;
    let all;
    try {
      all = (await git(folderOf(project), ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.'])).split('\0');
    } catch {
      all = without(folderOf(project));
    }
    // Those at the top first, README before the others.
    const rank = (f) => f.split('/').length * 10 - (/^readme/i.test(f.split('/').at(-1)) ? 5 : 0);
    const found = all.filter((f) => KINDS.test(f) && !PRIVATE.test(f)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).slice(0, MAX_LIST);
    kept.set(project, { at: now(), list: found });
    return found;
  }

  // The text of one of the list; a link that leads out of the folder is refused.
  async function open(project, file) {
    if (!(await list(project)).includes(file)) throw new Error(T.cannot);
    let fd;
    try {
      const folder = realpathSync(folderOf(project));
      const real = realpathSync(path.join(folder, file));
      const from = path.relative(folder, real);
      if (from.startsWith('..') || path.isAbsolute(from)) throw new Error('outside');
      fd = openSync(real, 'r');
      const b = Buffer.alloc(Math.min(MAX_BYTES, fstatSync(fd).size));
      return b.subarray(0, readSync(fd, b, 0, b.length, 0)).toString('utf8').replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, '');
    } catch {
      throw new Error(T.cannot);
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }

  return {
    list,
    open,
    // "读一下 README": resolves the text, or throws what to say.
    async byName(project, name) {
      const file = findDoc(await list(project), name);
      if (!file) throw new Error(T.none(name));
      // The one in their language, when there are two (README.md and README.zh-CN.md).
      const own = file.replace(/(\.\w+)$/, '');
      const mine = language() === 'zh' ? (await list(project)).find((f) => f.startsWith(`${own}.zh`) || f.startsWith(`${own}_zh`) || f.startsWith(`${own}-zh`)) : null;
      return { file: mine ?? file, text: await open(project, mine ?? file) };
    },
    // Whether there is anything to list, as of the last look; it looks again meanwhile.
    some(project) {
      void list(project).catch(() => {}); // its folder may be gone
      return (kept.get(project)?.list.length ?? 0) > 0;
    },
    title: T.row,
    // The page of all documents, then of one with its headings. menu(): createMenu.
    page(project, { menu, show, aloud, announce }) {
      const one = async (file) => {
        let text;
        try {
          text = await open(project, file);
        } catch (err) {
          return announce(err.message);
        }
        const parts = sections(text);
        menu().open(() => ({
          title: file.split('/').at(-1),
          items: [{ label: T.show, run: () => show(text) }, { label: T.aloud, run: () => aloud(text) }, ...(parts.length > 1 ? parts.slice(0, 60).map((s) => ({ label: s.title || pick('开头', 'Beginning'), run: () => aloud(s.text) })) : [])],
        }), { alone: true });
      };
      return { title: T.row, items: (kept.get(project)?.list ?? []).map((f) => ({ label: f.split('/').at(-1), detail: f.includes('/') ? f.split('/').at(-2) : '', run: () => void one(f) })) };
    },
  };
}
