// "合并到一半了吗": a merge, rebase, cherry-pick or revert that was begun and not ended, with the files that are still in conflict. Going on with it, and
// giving it up, are for Claude with a yes.
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { pick, plural, strings } from '../i18n.js';
import { git, readChanges } from './changes.js';

const SHOWN = 20;
const T = strings({
  title: ['做到一半', 'Half done'],
  noGit: ['这个项目没有用 Git。', 'This project does not use Git.'],
  none: ['没有做到一半的合并，也没有冲突。', 'Nothing is half done, and nothing is in conflict.'],
  merge: ['合并', 'merge'],
  rebase: ['变基', 'rebase'],
  pick: ['摘取提交', 'cherry-pick'],
  revert: ['撤回提交', 'revert'],
  solve: ['让 Claude 解决冲突', 'Have Claude solve them'],
  goOn: ['让 Claude 接着做完', 'Have Claude finish it'],
  giveUp: ['放弃，回到开始之前', 'Give it up'],
});
const SIGNS = [['rebase', 'rebase-merge'], ['rebase', 'rebase-apply'], ['merge', 'MERGE_HEAD'], ['pick', 'CHERRY_PICK_HEAD'], ['revert', 'REVERT_HEAD']];

// {ok, what: 'merge' | 'rebase' | 'pick' | 'revert' | null, files: [the ones in conflict]}
export async function readMidway(folder, options) {
  const c = await readChanges(folder, options);
  if (!c.ok) return { ok: false, what: null, files: [] };
  let what = null;
  for (const [kind, name] of SIGNS) {
    const place = (await git(folder, ['rev-parse', '--git-path', name], options).catch(() => '')).trim();
    if (place && (await stat(path.resolve(folder, place)).then(() => true, () => false))) {
      what = kind;
      break;
    }
  }
  return { ok: true, what, files: c.files.filter((f) => f.kind === 'conflict').map((f) => f.path) };
}

export function midwayLine(r) {
  if (!r.ok) return T.noGit;
  if (!r.what && !r.files.length) return T.none;
  const name = r.what ? T[r.what] : '';
  const named = r.files.slice(0, 3).map((f) => f.split('/').at(-1)).join(pick('、', ', '));
  return [
    name ? pick(`${name}做到一半。`, `A ${name} is half done.`) : '',
    r.files.length ? pick(`${r.files.length} 个文件还在冲突：${named}${r.files.length > 3 ? ' 等' : ''}。`, `${plural(r.files.length, 'file')} in conflict: ${named}${r.files.length > 3 ? ' and more' : ''}.`) : pick('冲突都解决了，还没有结束。', 'No conflicts are left, but it has not been ended.'),
  ].filter(Boolean).join(pick('', ' '));
}

// What Claude can be asked to do about it: [{label, text}].
export function midwayAsks(r) {
  if (!r.ok || (!r.what && !r.files.length)) return [];
  const name = r.what ? T[r.what] : '';
  const solve = pick('有文件还在冲突。逐个看懂两边的意图再合起来，拿不准的先问我。都解决了就跑一遍测试，不要自己提交。', 'Some files are in conflict. For each one, understand what both sides meant and bring them together, and ask me where you are not sure. Run the tests when they are all solved. Do not commit.');
  const asks = [r.files.length ? { label: T.solve, text: solve } : { label: T.goOn, text: pick(`${name}做到一半，冲突已经没有了。检查一遍合起来的内容，跑一遍测试，没问题就把它做完。不要推送。`, `A ${name} is half done and no conflicts are left. Check what was brought together, run the tests, and finish it if all is well. Do not push.`) }];
  if (r.what) asks.push({ label: T.giveUp, text: pick(`放弃做到一半的${name}，回到开始之前的样子。先告诉我会丢掉哪些已经解决的内容，我同意了再做。`, `Give up the ${name} that is half done and go back to how it was before. First tell me which solved conflicts would be lost, and do it only when I agree.`) });
  return asks;
}

// {voice, page?} for `offer` in turn/turn.js. ask(text): sends it to Claude. tell(text): puts a text on the watch.
export function midwayText(r, { ask, tell }) {
  const voice = midwayLine(r);
  const asks = midwayAsks(r);
  if (!asks.length) return { voice };
  return { voice, page: () => ({ title: T.title, items: [...asks.map((a) => ({ label: a.label, run: () => ask(a.text) })), ...r.files.slice(0, SHOWN).map((f) => ({ label: f.split('/').at(-1), run: () => tell(f) }))] }) };
}
