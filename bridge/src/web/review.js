// Comments on the lines of a diff, gathered and sent to Claude as one message, the way a pull request is reviewed. They are kept in this browser until
// they are sent or thrown away, so they outlast a reload. Sending them is a sentence to Claude like any other: what it changes is asked about.
import { readDiff } from './diff.js';

const QUOTED = 200; // of a line
const LONGEST = 2000; // of a comment

// The lines of a diff with the number each has in the file as it is now; one that was taken out has the number of the line that follows it.
export function numbered(text) {
  let at = 1; // a file that is new comes without a hunk's head
  return readDiff(text).map((line) => {
    const all = line.parts.map((p) => p.text).join('');
    const head = /^@@ -\d+(?:,\d+)? \+(\d+)/.exec(all);
    if (head) {
      at = Number(head[1]);
      return { ...line, line: 0, text: all };
    }
    if (all.startsWith('\\')) return { ...line, line: 0, text: all }; // "\ No newline at end of file"
    const here = { ...line, line: at, text: all };
    if (!all.startsWith('-')) at++; // by its sign: what was taken out may itself begin with dashes
    return here;
  });
}

// comments: [{file, line, text, note}] as one message. says: {intro, gone}, in the page's language.
export function asMessage(comments, { intro, gone }) {
  const sorted = [...comments].sort((a, b) => (a.file === b.file ? a.line - b.line : a.file < b.file ? -1 : 1));
  const each = sorted.map((c, i) => {
    const code = c.text.slice(1).trim().slice(0, QUOTED);
    const fence = '`'.repeat(Math.max(0, ...[...code.matchAll(/`+/g)].map((m) => m[0].length)) + 1);
    const pad = /^`|`$/.test(code) ? ' ' : '';
    return `${i + 1}. \`${c.file}:${c.line}\`${c.text.startsWith('-') ? ` ${gone}` : ''}${code ? `\n   ${fence}${pad}${code}${pad}${fence}` : ''}\n   ${c.note.replace(/\n/g, '\n   ')}`;
  });
  return `${intro}\n\n${each.join('\n')}`;
}

// bar: where the count and the buttons go. project(): whose comments these are. send(text): to Claude; may reject. store: localStorage, or the like.
export function createReview({ bar, el, w, project, send, doing, store }) {
  const key = () => `walkie-review-${project()}`;
  const read = () => {
    try {
      const list = JSON.parse(store.getItem(key()) ?? '[]');
      return Array.isArray(list) ? list.filter((c) => c && [c.file, c.text, c.note].every((t) => typeof t === 'string') && Number.isInteger(c.line)) : [];
    } catch {
      return [];
    }
  };
  const drawn = new Set(); // what shows the comments of a file, to be drawn again when they go
  function write(list) {
    if (list.length) store.setItem(key(), JSON.stringify(list));
    else store.removeItem(key());
    draw();
  }
  const same = (a, b) => a.file === b.file && a.line === b.line && a.text === b.text;

  function draw() {
    const list = read();
    bar.hidden = !list.length;
    bar.replaceChildren(
      el('span', { textContent: w('reviewCount', { n: list.length }) }),
      el('button', { type: 'button', className: 'primary', textContent: w('reviewSend'), onclick: doing(async () => {
        await send(asMessage(list, { intro: w('reviewIntro'), gone: w('reviewGone') }));
        write([]);
        for (const again of drawn) again();
      }) }),
      el('button', { type: 'button', className: 'quiet', textContent: w('reviewDrop'), onclick: () => {
        write([]);
        for (const again of drawn) again();
      } }),
    );
  }

  // The diff of one file as nodes for a <pre>, each line of which takes a comment.
  function lines(file, text) {
    return numbered(text).map((l) => {
      const code = el('span', { className: `${l.kind}${l.line ? ' says' : ''}` }, ...l.parts.map((p) => (p.strong ? el('b', { textContent: p.text }) : p.text)), '\n');
      if (!l.line) return code;
      const mine = { file, line: l.line, text: l.text };
      const under = el('span', { className: 'note' });
      const row = el('span', { className: 'line' }, code, under);

      function show() {
        const had = read().find((c) => same(c, mine));
        under.replaceChildren(...(had ? [el('button', { type: 'button', className: 'quiet', textContent: had.note, title: w('reviewChange'), onclick: () => edit(had.note) })] : []));
      }
      function edit(note = '') {
        if (under.querySelector('textarea')) return;
        const field = el('textarea', { value: note, maxLength: LONGEST, rows: 2, ariaLabel: w('reviewNote', { line: l.line }), placeholder: w('reviewHint') });
        const keep = () => {
          const rest = read().filter((c) => !same(c, mine));
          write(field.value.trim() ? [...rest, { ...mine, note: field.value.trim() }] : rest);
          show();
          code.focus();
        };
        field.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') show(), code.focus();
          else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) e.preventDefault(), keep();
        });
        under.replaceChildren(field, el('span', { className: 'row' }, el('button', { type: 'button', className: 'quiet', textContent: w('save'), onclick: keep }), el('button', { type: 'button', className: 'quiet', textContent: w('cancel'), onclick: show })));
        field.focus();
      }
      code.tabIndex = 0;
      code.setAttribute('role', 'button');
      code.setAttribute('aria-label', `${l.line}: ${l.text}`);
      code.addEventListener('click', () => String(getSelection()) || edit(read().find((c) => same(c, mine))?.note)); // choosing text to copy is no click
      code.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), edit(read().find((c) => same(c, mine))?.note)));
      show();
      drawn.add(show);
      return row;
    });
  }
  return {
    draw,
    lines,
    // The list of changes is drawn anew: what was shown before is gone.
    begin() {
      drawn.clear();
      draw();
    },
  };
}
