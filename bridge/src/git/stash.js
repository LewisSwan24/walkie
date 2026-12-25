// "有没有收起来的改动": the changes that were put away with git stash, which nothing else reminds anybody of. Walkie only names them. What is in one, and
// whether it is still of use, is for Claude to say; taking it out needs a yes.
import { datedText, pick, plural, strings } from '../i18n.js';
import { git } from './changes.js';

const SHOWN = 15;
const T = strings({
  title: ['收起来的改动', 'Changes put away'],
  none: ['没有收起来的改动。', 'No changes are put away.'],
  noGit: ['这个项目没有用 Git。', 'This project does not use Git.'],
});

// [{ref, at, about, branch, files}], the newest first, or null for a folder without git.
export async function readStashes(folder, options) {
  let out;
  try {
    out = await git(folder, ['stash', 'list', '--format=%gd%x00%cI%x00%gs'], options);
  } catch {
    return null;
  }
  const rows = out.split('\n').filter(Boolean).map((line, n) => {
    const [, at, says = ''] = line.split('\0');
    // "WIP on main: 1a2b3c4 the commit before" when nothing was said, "On main: what they said" otherwise.
    const [, , branch, about] = /^(WIP on|On) ([^:]+): (.*)$/s.exec(says) ?? [null, '', '', says];
    return { ref: `stash@{${n}}`, at, branch, about: says.startsWith('WIP on') ? about.replace(/^[0-9a-f]{4,40} /, '') : about, named: !says.startsWith('WIP on') };
  });
  return Promise.all(rows.map(async (r, n) => ({ ...r, files: n < SHOWN ? (await git(folder, ['stash', 'show', '--name-only', '--include-untracked', r.ref], options).catch(() => '')).split('\n').filter(Boolean) : [] })));
}

const day = (at) => datedText(new Date(at).toLocaleDateString(pick('zh-CN', 'en-GB'), { month: 'long', day: 'numeric' }));

// {voice, page?} for `offer` in turn/turn.js. ask(text): sends it to Claude.
export function stashText(list, { ask }) {
  if (!list) return { voice: T.noGit };
  if (!list.length) return { voice: T.none };
  const old = list.at(-1);
  const voice = list.length === 1
    ? pick(`有一份收起来的改动，${day(old.at)}在 ${old.branch || '某个分支'} 上收的，${old.files.length} 个文件。`, `One set of changes is put away, from ${day(old.at)} on ${old.branch || 'some branch'}: ${plural(old.files.length, 'file')}.`)
    : pick(`有 ${list.length} 份收起来的改动，最早的是 ${day(old.at)}。`, `${list.length} sets of changes are put away, the oldest from ${day(old.at)}.`);
  const look = (s) => pick(
    `看一下 ${s.ref} 里收起来的改动（${day(s.at)}，${s.branch}）：里面改了什么，现在的代码里是不是已经有了，还值不值得留。只看，不要取出来，也不要删。`,
    `Look at the changes put away in ${s.ref} (${day(s.at)}, ${s.branch}): what they do, whether the code has them by now, and whether they are worth keeping. Only look: do not apply it and do not drop it.`,
  );
  return { voice, page: () => ({ title: T.title, items: list.slice(0, SHOWN).map((s) => ({ label: s.named ? s.about : s.files.map((f) => f.split('/').at(-1)).join(pick('、', ', ')) || s.about, detail: day(s.at), run: () => ask(look(s)) })) }) };
}
