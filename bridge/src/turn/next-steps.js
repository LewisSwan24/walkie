// What usually comes after a piece of work, as choices under an answer that asked nothing itself: put right what the tests found, run them when files
// changed after they last ran, commit when they pass, push what was committed. Each is a sentence sent to Claude, so running and committing ask for their yes as always.
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pick } from '../i18n.js';

export const RUN_TESTS = 'run-tests';

// did: {edited, committed, tests} of the turn (claude/tests.js). canPush(): whether the project has a remote. canTest(): whether the project has tests to run.
// canCommit(): whether it is in Git, for the projects that have none.
export function nextSteps({ edited = false, committed = false, tests = null }, { canTest = () => false, canPush = () => false, canCommit = () => false } = {}) {
  const step = (zh, en, id = null) => [{ id, label: pick(zh, en), text: pick(zh, en) }];
  if (tests?.failed) return step('把没过的测试修好', 'Fix the failing tests');
  if (committed) return canPush() ? [...step('推送', 'Push it'), ...step('推送，再开一个 PR', 'Push it and open a pull request')] : [];
  if (!edited) return [];
  if (tests && !tests.stale) return step('提交这次改动', 'Commit this change');
  return canTest() ? step('跑一遍测试', 'Run the tests', RUN_TESTS) : canCommit() ? step('提交这次改动', 'Commit this change') : [];
}

// Whether a folder is the top of a repository, or of a worktree of one.
export const hasGit = (folder) => existsSync(path.join(folder, '.git'));

// Whether the repository of a folder knows a remote. In a worktree `.git` is a file that names the place.
export function hasRemote(folder) {
  try {
    let git = path.join(folder, '.git');
    if (statSync(git).isFile()) git = path.resolve(folder, /^gitdir: (.+?)(?:[\\/]worktrees[\\/][^\\/]+)?\s*$/.exec(readFileSync(git, 'utf8'))?.[1] ?? '');
    return /^\[remote "/m.test(readFileSync(path.join(git, 'config'), 'utf8'));
  } catch {
    return false;
  }
}

// Whether a list of scripts ({name}) has tests in it.
export const hasTests = (scripts) => (scripts ?? []).some((s) => /^(?:test|tests|check|verify)$/.test(s.name));
