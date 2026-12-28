// What their Claude Code settings mean for a session of walkie's. In print mode Claude Code shows no trust dialog and uses the hooks, the
// `env` and the skills a repository brings, trusted or not (docs: permissions, "What runs before you trust a folder"). So for a folder
// nobody has trusted in a terminal, what it brings is left out. Everything here is only read.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const SETTINGS = ['.claude/settings.json', '.claude/settings.local.json'];
const SKILLS = ['.claude/skills', '.claude/commands']; // these count from any folder of the repository: above this one at once, below it when Claude works there
const MOST_FOLDERS = 3000;

function json(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}
// One folder can be written in two ways: Windows has short names (RUNNER~1), and git writes the long one into a worktree.
function real(p) {
  try {
    return realpathSync.native(p);
  } catch {
    return path.resolve(p); // gone, or not to be read
  }
}
const same = (p) => real(p).replaceAll('\\', '/').replace(/\/$/, '').toLowerCase();

// Where the repository `folder` is in begins, or null: {top, repo}. For a worktree `repo` is the main checkout, whose trust counts for it.
function repoOf(folder) {
  for (let at = path.resolve(folder); ; at = path.dirname(at)) {
    const git = path.join(at, '.git');
    if (existsSync(git)) {
      if (statSync(git).isDirectory()) return { top: at, repo: at };
      const to = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(git, 'utf8'))?.[1];
      const main = to && /^(.*)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/.exec(path.resolve(at, to))?.[1];
      return { top: at, repo: main ?? at };
    }
    if (path.dirname(at) === at) return null;
  }
}

// Whether there are skills or commands in a folder below `top`. A repository is asked for its files, those not added too unless its own
// .gitignore leaves them out; anything else is looked through, and one too large for that counts as having some.
function deeper(top, isRepo) {
  if (isRepo) {
    try {
      // A committed link has no files below it, and .Claude/Skills is the same folder on Windows and macOS.
      const some = (...which) => execFileSync('git', ['-c', 'core.fsmonitor=false', 'ls-files', ...which, '-z', '--', ':(icase,glob)**/.claude', ':(icase,glob)**/.claude/**'], { cwd: top, windowsHide: true, timeout: 5000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).toString().split('\0').some((f) => /(?:^|\/)\.claude(?:$|\/(?:skills|commands)(?:$|\/))/i.test(f));
      return some('--recurse-submodules') || some('--others', '--exclude-per-directory=.gitignore');
    } catch {
      // no git: looked through like any folder
    }
  }
  const left = [top];
  for (let n = 0; left.length; n++) {
    if (n === MOST_FOLDERS) return true;
    const at = left.pop();
    if (SKILLS.some((s) => existsSync(path.join(at, s)))) return true;
    let inside = [];
    try {
      inside = readdirSync(at, { withFileTypes: true });
    } catch {
      // not ours to read, and not Claude's either
    }
    for (const e of inside) if (e.isDirectory() && e.name !== '.git' && e.name !== 'node_modules') left.push(path.join(at, e.name));
  }
  return false;
}

// Where Claude Code keeps what is theirs: ~/.claude, or the folder they have named. `home` is another home folder than theirs, for the demo and tests.
export const claudeHome = ({ home, env = process.env } = {}) => (home ? path.join(home, '.claude') : env.CLAUDE_CONFIG_DIR || path.join(env.USERPROFILE || env.HOME || homedir(), '.claude'));

// {untrusted, hooksOff}. untrusted: it or its repository brings settings or skills, and nobody has said yes to it in a terminal. hooksOff: no hook runs, so
// perm/gate.js is not asked either.
export function theirSettings(folder, env = process.env) {
  const own = claudeHome({ env });
  const kept = Object.entries(json(env.CLAUDE_CONFIG_DIR ? path.join(own, '.claude.json') : `${own}.json`).projects ?? {});
  const trusted = new Set(kept.filter(([, p]) => p?.hasTrustDialogAccepted === true).map(([p]) => same(p)));
  let untrusted = false;
  try {
    const found = repoOf(folder);
    const above = []; // the folders over this one, to the top of the repository, or all of them without one
    for (let at = path.resolve(folder); at !== found?.top && path.dirname(at) !== at; at = path.dirname(at)) above.push(path.dirname(at));
    const places = found ? [folder, found.repo] : [folder, ...above];
    if (!places.some((p) => trusted.has(same(p)))) {
      const theirs = [path.dirname(own), env.USERPROFILE || env.HOME || homedir()].map(same); // ~/.claude/skills are their own
      untrusted =
        SETTINGS.some((f) => existsSync(path.join(folder, f))) ||
        [folder, ...above, ...(found ? [found.repo] : [])].some((at) => !theirs.includes(same(at)) && SKILLS.some((s) => existsSync(path.join(at, s)))) ||
        deeper(folder, Boolean(found));
    }
  } catch {
    untrusted = true;
  }
  const files = [path.join(own, 'settings.json'), ...(untrusted ? [] : SETTINGS.map((f) => path.join(folder, f)))];
  return { untrusted, hooksOff: files.some((f) => json(f)?.disableAllHooks === true) };
}
