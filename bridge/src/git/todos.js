// "代码里有哪些 TODO": the notes that people leave in code for later, as a list. Picking one gives it to Claude to do.
import { pick, plural, strings } from '../i18n.js';
import { git } from './changes.js';
import { rowsOf } from './grep.js';

const MARKS = ['TODO', 'FIXME', 'HACK', 'XXX'];
// Where a comment or a line begins with one: the word inside a sentence or a string is no note.
const MARK = new RegExp(`(?:^|//+|#+|/\\*+|\\*|<!--|--|;|%)\\s*(?:[-*] )?(${MARKS.join('|')})(?:\\([^)]*\\))?(?:\\s*[:：]\\s*|\\s+|$)(.*)$`);
const SHOWN = 20;
const T = strings({
  title: ['留下的 TODO', 'Left for later'],
  none: ['代码里没有留下 TODO。', 'There are no TODO notes in the code.'],
  noGit: ['这个项目没有用 Git，我找不了。', 'This project does not use Git, so I cannot look.'],
});

// [{file, line, mark, text}], what is broken (FIXME) first. Whole words in capitals only, so that a function called todo is none.
export async function readTodos(folder, options) {
  let out;
  try {
    out = await git(folder, ['grep', '-n', '-I', '-z', '-w', '--untracked', '--fixed-strings', '--max-count=20', ...MARKS.flatMap((m) => ['-e', m]), '--', '.'], { timeout: 10_000, ...options });
  } catch (err) {
    if (err.code === 1) return []; // none
    throw err;
  }
  const all = rowsOf(out).flatMap(({ file, line, text }) => {
    const m = MARK.exec(text);
    const words = m?.[2].replace(/\s*(?:\*\/|-->|#?\})\s*$/, '').trim();
    return m ? [{ file, line, mark: m[1], text: words ? words.slice(0, 160) : file }] : [];
  });
  return [...all.filter((t) => t.mark === 'FIXME'), ...all.filter((t) => t.mark !== 'FIXME')];
}

export function todosText(list) {
  if (!list.length) return T.none;
  const broken = list.filter((t) => t.mark === 'FIXME').length;
  const files = new Set(list.map((t) => t.file)).size;
  return pick(
    `有 ${list.length} 处，在 ${files} 个文件里${broken ? `，其中 ${broken} 处写着要修` : ''}。`,
    `${plural(list.length, 'note')} in ${plural(files, 'file')}${broken ? `, ${broken} of them marked FIXME` : ''}.`,
  );
}

// ask(text): sends it to Claude.
export function createTodos({ folderOf, ask }) {
  // {voice, page?} for `offer` in turn/turn.js.
  return async function look(project) {
    let list;
    try {
      list = await readTodos(folderOf(project));
    } catch {
      return { voice: T.noGit };
    }
    if (!list.length) return { voice: T.none };
    return {
      voice: todosText(list),
      page: () => ({
        title: T.title,
        items: list.slice(0, SHOWN).map((t) => ({
          label: t.text,
          detail: `${t.file.split('/').at(-1)}:${t.line}`,
          run: () => ask(pick(`${t.file} 第 ${t.line} 行有一条 ${t.mark}：「${t.text}」。看一下前后的代码，把它做完，然后删掉这条注释。`, `Line ${t.line} of ${t.file} has a ${t.mark}: "${t.text}". Look at the code around it, do it, and take the note out.`)),
        })),
      }),
    };
  };
}
