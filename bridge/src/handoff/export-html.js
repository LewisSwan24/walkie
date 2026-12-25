// A conversation as one web page that needs nothing else: to open, print or send to somebody. The same renderer as the page (web/markdown.js), with
// elements written out as text. Everything that was said is escaped, and the page's own policy lets it run no script and load nothing.
import { language, pick } from '../i18n.js';
import { createMarkdown } from '../web/markdown.js';
import { fileName, partsOf } from './export.js';

const escape = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const VOID = new Set(['br', 'hr', 'input']);
const NAMES = { className: 'class', href: 'href', target: 'target', rel: 'rel', type: 'type', start: 'start' };
class Html {
  constructor(text) {
    this.text = text;
  }
}
const put = (child) => (child instanceof Html ? child.text : escape(child));
function el(tag, props = {}, ...children) {
  const about = Object.entries(NAMES).filter(([prop]) => props[prop] !== undefined && props[prop] !== '').map(([prop, name]) => ` ${name}="${escape(props[prop])}"`);
  for (const flag of ['checked', 'disabled']) if (props[flag]) about.push(` ${flag}`);
  const open = `<${tag}${about.join('')}>`;
  if (VOID.has(tag)) return new Html(open);
  const inside = props.textContent !== undefined ? escape(props.textContent) : children.filter((c) => c !== null && c !== undefined).map(put).join('');
  return new Html(`${open}${inside}</${tag}>`);
}
const markdown = createMarkdown({ el });

const STYLE = `
:root { --paper: #f5f5f7; --surface: #fff; --tile: #f0f0f3; --ink: #2c2c2e; --muted: #636366; --line: #8a8a8e; --soft: #d6d6da; --accent: #0066cc; --good: #1d6b34; --bad: #b3261e; }
@media (prefers-color-scheme: dark) { :root { --paper: #111113; --surface: #1c1c1f; --tile: #2a2a2e; --ink: #f5f5f5; --muted: #a8a8b0; --line: #77777f; --soft: #3a3a40; --accent: #f5f5f5; --good: #8fd6a3; --bad: #ff8a80; } }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 800px; padding: 32px 16px 64px; background: var(--paper); color: var(--ink); font: 400 15px/1.6 "Lexend", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif; overflow-wrap: anywhere; }
h1 { margin: 0; font: 700 28px/1.25 "Shantell Sans", "ZCOOL KuaiLe", "Noto Sans SC", "Microsoft YaHei", sans-serif; }
h3, h4, h5, h6 { margin: 16px 0 4px; font-size: 16px; }
p { margin: 8px 0; }
a { color: var(--accent); }
.when { margin: 0 0 4px; color: var(--muted); font-size: 13px; }
article { margin: 16px 0; padding: 12px 16px; border: 1px solid var(--soft); border-radius: 12px; background: var(--surface); }
article.you { margin-left: 48px; background: var(--tile); white-space: pre-wrap; }
details { margin: 8px 0; color: var(--muted); font-size: 13px; }
code, pre { font-family: "Geist Mono", "Cascadia Mono", Consolas, Menlo, "Noto Sans SC", monospace; font-size: 13px; }
pre { margin: 8px 0; padding: 12px; border-radius: 8px; background: var(--tile); overflow-x: auto; }
p code, li code { padding: 1px 4px; border-radius: 4px; background: var(--tile); }
.c-note { color: var(--muted); font-style: italic; } .c-text { color: var(--accent); } .c-word { font-weight: 600; }
.diff b { font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }
.plus { color: var(--good); } .minus { color: var(--bad); } .at { color: var(--muted); }
blockquote { margin: 8px 0; padding-left: 12px; border-left: 2px solid var(--line); color: var(--muted); }
.wide { overflow-x: auto; } table { border-collapse: collapse; } th, td { padding: 4px 12px 4px 0; border-bottom: 1px solid var(--soft); text-align: left; } .num { text-align: right; }
li.task { list-style: none; }
@media print { body { padding: 0; } article { break-inside: avoid; } }
`;

// Returns {name, text}: a file name and the page.
export function exportHtml(jsonl, project) {
  const { first, parts } = partsOf(jsonl);
  const as = {
    you: (p) => `<p class="when">${escape(p.title)}</p><article class="you">${escape(p.text)}</article>`,
    claude: (p) => `<p class="when">Claude</p><article>${markdown(p.text).map(put).join('')}</article>`,
    steps: (p) => `<details><summary>${escape(p.title)}</summary><ul>${p.steps.map((s) => `<li><code>${escape(s)}</code></li>`).join('')}</ul></details>`,
  };
  const text = `<!doctype html>
<html lang="${language() === 'en' ? 'en' : 'zh-CN'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escape(project)}</title>
<style>${STYLE}</style>
</head>
<body>
<h1>${escape(project)}</h1>
<p class="when">${escape(pick('用 walkie 和 Claude Code 的一段对话', 'A conversation with Claude Code, by way of walkie'))}</p>
${parts.map((p) => as[p.who](p)).join('\n')}
</body>
</html>
`;
  return { name: fileName(project, first, 'html'), text };
}
