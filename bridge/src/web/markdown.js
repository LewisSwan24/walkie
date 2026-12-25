// Markdown, as much of it as Claude's answers and a project's documents use. parse() makes a plain tree of it and render() makes nodes of the
// tree; every piece of text goes in as text, and a link has to be http or https.
import { readDiff } from './diff.js';
import { highlight } from './highlight.js';

const FENCE = /^(\s*)(`{3,}|~{3,})\s*([\w+#.-]*)/;
const ITEM = /^(\s*)([-*+]|\d{1,9}[.)])(\s+)(.*)$/;
const RULE = /^\s*(?:(?:-\s*){3,}|(?:\*\s*){3,}|(?:_\s*){3,})$/;
const HEAD = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const DASHES = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)*\|?\s*$/;
const DEEPEST = 8; // lists in lists, and quotes in quotes

const cells = (row) => row.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, '|').trim());
const indent = (line) => /^\s*/.exec(line)[0].replaceAll('\t', '    ').length;
const strip = (line, n) => {
  let i = 0;
  while (i < n && i < line.length && line[i] === ' ') i++;
  return line.slice(i);
};
const isTable = (lines, i) => lines[i].includes('|') && (lines[i + 1] ?? '').includes('|') && DASHES.test(lines[i + 1]);
const begins = (lines, i) => FENCE.test(lines[i]) || HEAD.test(lines[i]) || RULE.test(lines[i]) || /^\s{0,3}>/.test(lines[i]) || ITEM.test(lines[i]) || isTable(lines, i);

// [{t: 'p' | 'h' | 'code' | 'table' | 'quote' | 'rule' | 'list', ...}]
export function parse(text, deep = 0) {
  const lines = Array.isArray(text) ? text : String(text ?? '').replaceAll('\t', '    ').split(/\r?\n/);
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const code = [];
      const end = new RegExp(`^\\s*${fence[2][0] === '`' ? '`' : '~'}{${fence[2].length},}\\s*$`);
      while (++i < lines.length && !end.test(lines[i])) code.push(strip(lines[i], fence[1].length));
      i++;
      out.push({ t: 'code', lang: fence[3], text: code.join('\n') });
      continue;
    }
    if (isTable(lines, i)) {
      const head = cells(line);
      const right = cells(lines[i + 1]).map((c) => c.endsWith(':'));
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) rows.push(cells(lines[i++]));
      out.push({ t: 'table', head, right, rows });
      continue;
    }
    const head = HEAD.exec(line);
    if (head) {
      out.push({ t: 'h', level: head[1].length, text: head[2] });
      i++;
      continue;
    }
    if (RULE.test(line)) {
      out.push({ t: 'rule' });
      i++;
      continue;
    }
    if (/^\s{0,3}>/.test(line) && deep < DEEPEST) {
      const inside = [];
      while (i < lines.length && lines[i].trim() && (/^\s{0,3}>/.test(lines[i]) || !begins(lines, i))) inside.push(lines[i++].replace(/^\s{0,3}>\s?/, ''));
      out.push({ t: 'quote', of: parse(inside, deep + 1) });
      continue;
    }
    const first = deep < DEEPEST ? ITEM.exec(line) : null;
    if (first) {
      const from = first[1].length;
      const ordered = /\d/.test(first[2]);
      const list = { t: 'list', ordered, start: ordered ? Number.parseInt(first[2], 10) : 1, items: [] };
      while (i < lines.length) {
        const m = ITEM.exec(lines[i]);
        if (!m || m[1].length > from + 1 || m[1].length < from || /\d/.test(m[2]) !== ordered || RULE.test(lines[i])) break;
        const width = m[1].length + m[2].length + Math.min(m[3].length, 4);
        const inside = [m[4]];
        i++;
        while (i < lines.length) {
          const next = lines[i];
          if (!next.trim()) {
            // A blank line stays in the item when what follows it is still indented.
            let k = i;
            while (k < lines.length && !lines[k].trim()) k++;
            if (k < lines.length && indent(lines[k]) >= from + 2) {
              while (i < k) inside.push(lines[i++]);
              continue;
            }
            i = k < lines.length && ITEM.test(lines[k]) && ITEM.exec(lines[k])[1].length <= from + 1 ? k : i;
            break;
          }
          if (indent(next) >= from + 2) inside.push(strip(next, Math.min(width, indent(next))));
          else if (!begins(lines, i) && inside.at(-1)?.trim()) inside.push(next.trim());
          else break;
          i++;
        }
        const box = /^\[([ xX])\]\s+/.exec(inside[0]);
        if (box) inside[0] = inside[0].slice(box[0].length);
        list.items.push({ done: box ? box[1] !== ' ' : null, of: parse(inside, deep + 1) });
      }
      out.push(list);
      continue;
    }
    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() && !begins(lines, i)) para.push(lines[i++].trim());
    out.push({ t: 'p', lines: para });
  }
  return out;
}

const INLINE = /`([^`\n]+)`|\*\*(?=\S)(.+?)(?<=\S)\*\*|~~(?=\S)(.+?)(?<=\S)~~|(?<![\w*])\*(?=[^\s*])([^*\n]+?)(?<=[^\s*])\*(?![\w*])|(?<![\w_])_(?=[^\s_])([^_\n]+?)(?<=[^\s_])_(?![\w_])|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()[\]"'`，。；、（）「」]+[^\s<>()[\]"'`，。；、（）「」.,;:!?])/g;

// A name in backticks that looks like a file: it has a folder or a line, or one of the usual endings.
const FILE = /^(?!https?:)(?:[^\s`'"<>|*?()]*[/\\])?[\w@.+-]*\.(?:[cm]?[jt]sx?|json|jsonc|py|rb|go|rs|java|kts?|swift|c|cc|cpp|h|hpp|cs|php|sh|ps1|bat|cmd|sql|css|scss|less|html?|vue|svelte|md|txt|ya?ml|toml|ini|xml|svg|csv|gradle|lua|dart|gd|tscn)(?:(?::|#L)\d+(?:[:-]L?\d+)*)?$/i;

// el(tag, props, ...children) makes a node. codeTools(text): what stands beside a block of code, or null. onFile(name): opens a file that is named.
export function createMarkdown({ el, codeTools = () => null, onFile = null }) {
  const link = (text, href) => el('a', { href, target: '_blank', rel: 'noreferrer noopener' }, ...text);
  function inline(text) {
    const out = [];
    let from = 0;
    for (const m of text.matchAll(INLINE)) {
      if (m.index > from) out.push(text.slice(from, m.index));
      if (m[1] !== undefined) out.push(onFile && FILE.test(m[1]) ? el('button', { type: 'button', className: 'file', textContent: m[1], onclick: () => onFile(m[1]) }) : el('code', { textContent: m[1] }));
      else if (m[2] !== undefined) out.push(el('strong', {}, ...inline(m[2])));
      else if (m[3] !== undefined) out.push(el('s', {}, ...inline(m[3])));
      else if (m[4] !== undefined || m[5] !== undefined) out.push(el('em', {}, ...inline(m[4] ?? m[5])));
      else if (m[6] !== undefined) out.push(link(inline(m[6]), m[7]));
      else out.push(link([m[8]], m[8]));
      from = m.index + m[0].length;
    }
    if (from < text.length) out.push(text.slice(from));
    return out;
  }
  const lines = (list) => list.flatMap((l, i) => [...(i ? [el('br')] : []), ...inline(l)]);

  function coloured(text, lang) {
    const parts = highlight(text, lang);
    return parts ? el('code', {}, ...parts.map((p) => (p.kind ? el('span', { className: p.kind, textContent: p.text }) : p.text))) : el('code', { textContent: text });
  }
  function code({ lang, text }) {
    const pre = lang === 'diff' ? el('pre', { className: 'diff' }, ...readDiff(text).map((l) => el('span', { className: l.kind }, ...l.parts.map((p) => (p.strong ? el('b', { textContent: p.text }) : p.text)), '\n'))) : el('pre', {}, coloured(text, lang));
    return el('div', { className: 'code' }, pre, codeTools(text));
  }
  function item({ done, of }) {
    // One paragraph is the item itself; more than that keeps its blocks.
    const [first, ...rest] = of;
    const own = first?.t === 'p' ? [...lines(first.lines), ...rest.map(block)] : of.map(block);
    if (done === null) return el('li', {}, ...own);
    return el('li', { className: 'task' }, el('input', { type: 'checkbox', checked: done, disabled: true }), ' ', ...own);
  }
  function block(b) {
    if (b.t === 'p') return el('p', {}, ...lines(b.lines));
    if (b.t === 'h') return el(`h${Math.min(6, b.level < 3 ? 3 : b.level + 1)}`, {}, ...inline(b.text));
    if (b.t === 'code') return code(b);
    if (b.t === 'rule') return el('hr');
    if (b.t === 'quote') return el('blockquote', {}, ...b.of.map(block));
    if (b.t === 'list') return el(b.ordered ? 'ol' : 'ul', b.ordered && b.start !== 1 ? { start: b.start } : {}, ...b.items.map(item));
    const row = (tag, list) => el('tr', {}, ...b.head.map((_, n) => el(tag, { className: b.right[n] ? 'num' : '' }, ...inline(list[n] ?? ''))));
    return el('div', { className: 'wide' }, el('table', {}, el('thead', {}, row('th', b.head)), el('tbody', {}, ...b.rows.map((r) => row('td', r)))));
  }
  return (text) => parse(text).map(block);
}
