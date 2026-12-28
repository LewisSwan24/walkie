// What their Claude Code settings mean for a session of walkie's. In print mode Claude Code shows no trust dialog and uses the hooks, the
// `env` and the skills a repository brings, trusted or not (docs: permissions, "What runs before you trust a folder"). So for a folder
// nobody has trusted in a terminal, what it brings is left out. Everything here is only read.
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const BRINGS = ['.claude/settings.json', '.claude/settings.local.json', '.claude/skills', '.claude/commands'];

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

// The root of the repository `folder` is in, or null; for a worktree, that of the main checkout, as Claude Code does it.
function repoOf(folder) {
  for (let at = path.resolve(folder); ; at = path.dirname(at)) {
    const git = path.join(at, '.git');
    if (existsSync(git)) {
      if (statSync(git).isDirectory()) return at;
      const to = /^gitdir:\s*(.+?)\s*$/m.exec(readFileSync(git, 'utf8'))?.[1];
      const main = to && /^(.*)[\\/]\.git[\\/]worktrees[\\/][^\\/]+$/.exec(path.resolve(at, to))?.[1];
      return main ?? at;
    }
    if (path.dirname(at) === at) return null;
  }
}

// Where Claude Code keeps what is theirs: ~/.claude, or the folder they have named. `home` is another home folder than theirs, for the demo and tests.
export const claudeHome = ({ home, env = process.env } = {}) => (home ? path.join(home, '.claude') : env.CLAUDE_CONFIG_DIR || path.join(env.USERPROFILE || env.HOME || homedir(), '.claude'));

// {untrusted, hooksOff}. untrusted: it brings settings or skills, and nobody has said yes to it in a terminal. hooksOff: no hook runs, so
// perm/gate.js is not asked either.
export function theirSettings(folder, env = process.env) {
  const own = claudeHome({ env });
  const kept = Object.entries(json(env.CLAUDE_CONFIG_DIR ? path.join(own, '.claude.json') : `${own}.json`).projects ?? {});
  const trusted = new Set(kept.filter(([, p]) => p?.hasTrustDialogAccepted === true).map(([p]) => same(p)));
  let untrusted = false;
  try {
    if (BRINGS.some((f) => existsSync(path.join(folder, f)))) {
      const repo = repoOf(folder);
      const places = [folder, ...(repo ? [repo] : [])];
      if (!repo) for (let at = path.resolve(folder); path.dirname(at) !== at; at = path.dirname(at)) places.push(path.dirname(at));
      untrusted = !places.some((p) => trusted.has(same(p)));
    }
  } catch {
    untrusted = true;
  }
  const files = [path.join(own, 'settings.json'), ...(untrusted ? [] : BRINGS.slice(0, 2).map((f) => path.join(folder, f)))];
  return { untrusted, hooksOff: files.some((f) => json(f)?.disableAllHooks === true) };
}
