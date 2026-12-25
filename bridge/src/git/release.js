// "上次发布以后改了什么": the commits since the newest tag of the branch, and Claude to write them up. Making a tag or a release stays with them.
import { git } from './changes.js';
import { datedText, pick, plural, strings } from '../i18n.js';

const MOST = 200;
const SHOWN = 20;
const T = strings({
  title: ['上次发布以后', 'Since the last release'],
  noGit: ['这个项目没有用 Git。', 'This project does not use Git.'],
  noCommits: ['这个项目还没有提交。', 'This project has no commits yet.'],
  write: ['让 Claude 写发布说明', 'Have Claude write the notes'],
});

// {ok, tag, at, commits: [{hash, subject}], count, files}. tag is null when the branch has none: then it is all of its commits.
export async function sinceTag(folder, options) {
  try {
    await git(folder, ['rev-parse', '--git-dir'], options);
  } catch {
    return { ok: false };
  }
  const tag = (await git(folder, ['describe', '--tags', '--abbrev=0'], options).catch(() => '')).trim() || null;
  const range = tag ? `refs/tags/${tag}..HEAD` : 'HEAD';
  const [out, count, at, files] = await Promise.all([
    git(folder, ['log', '--no-merges', '--no-show-signature', `--max-count=${MOST}`, '--format=%h%x09%s', range], options).catch(() => ''),
    git(folder, ['rev-list', '--count', '--no-merges', range], options).catch(() => '0'),
    tag ? git(folder, ['log', '-1', '--no-show-signature', '--format=%cI', `refs/tags/${tag}`], options).catch(() => '') : '',
    tag ? git(folder, ['diff', '--name-only', `refs/tags/${tag}`, 'HEAD'], options).catch(() => '') : '',
  ]);
  const commits = out.split('\n').filter(Boolean).map((line) => {
    const [hash, ...subject] = line.split('\t');
    return { hash, subject: subject.join(' ') };
  });
  return { ok: true, tag, at: at.trim() || null, commits, count: Number(count) || 0, files: files.split('\n').filter(Boolean).length };
}

const day = (at) => datedText(new Date(at).toLocaleDateString(pick('zh-CN', 'en-GB'), { month: 'long', day: 'numeric' }));

export const notesFor = (tag) =>
  pick(
    `看一下${tag ? `标签 ${tag} 以后` : '这个项目到现在'}的提交和改动，写一份给使用者看的发布说明，分成新功能、改进和修好的问题，用词跟项目里已有的发布说明或更新日志一致。只写真的改了的，把草稿放在回答里，不要改文件，不要打标签，也不要发布。`,
    `Look at the commits and changes ${tag ? `since the tag ${tag}` : 'of this project so far'} and write release notes for the people who use it: what is new, what is better, what is fixed. Follow the style of earlier notes or the changelog if there are any. Write only what really changed. Put the draft in your answer: change no file, make no tag, release nothing.`,
  );

// {voice, page?} for `offer` in turn/turn.js. ask(text): sends it to Claude. tell(text): puts a text on the watch.
export function releaseText(r, { ask, tell }) {
  if (!r.ok) return { voice: T.noGit };
  if (!r.count) return { voice: r.tag ? pick(`${r.tag} 以后没有新的提交。`, `No commits since ${r.tag}.`) : T.noCommits };
  const voice = r.tag
    ? pick(`${r.tag}${r.at ? `（${day(r.at)}）` : ''}以后提交了 ${r.count} 次，改了 ${r.files} 个文件。最近一次：${r.commits[0].subject}。`, `${plural(r.count, 'commit')} since ${r.tag}${r.at ? ` of ${day(r.at)}` : ''}, in ${plural(r.files, 'file')}. The latest: ${r.commits[0].subject}.`)
    : pick(`还没有打过标签，一共提交了 ${r.count} 次。最近一次：${r.commits[0].subject}。`, `There is no tag yet, and ${plural(r.count, 'commit')}. The latest: ${r.commits[0].subject}.`);
  return { voice, page: () => ({ title: T.title, items: [{ label: T.write, run: () => ask(notesFor(r.tag)) }, ...r.commits.slice(0, SHOWN).map((c) => ({ label: c.subject, detail: c.hash, run: () => tell(`${c.hash}\n${c.subject}`) }))] }) };
}
