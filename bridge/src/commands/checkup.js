// `walkie checkup`: the check-up of the folder it is run in. `--staged` looks only at what `git add` was given and is quiet when there is nothing, for a
// pre-commit hook. It ends with 1 when something has to be put right. walkie does not have to run for it.
import { projectScripts } from '../config/scripts.js';
import { UsageError } from '../dev/args.js';
import { checkup } from '../git/checkup.js';
import { GRAVE, placeOf, preflight, saysOf } from '../git/preflight.js';
import { pick } from '../i18n.js';
import { git, readChanges } from '../git/changes.js';
import { hasRemote } from '../turn/next-steps.js';
import { nextLine } from '../turn/what-next.js';
import { readFlags } from './flags.js';

const MARK = { good: '✓', look: '·', bad: '!' };

export function parseCheckup(argv) {
  const { words, flags } = readFlags('checkup', argv, { plain: ['staged', 'json'] });
  if (words.length) throw new UsageError('walkie checkup takes --staged and --json');
  return { command: 'checkup', staged: Boolean(flags.staged), json: Boolean(flags.json) };
}

export async function checkupCommand({ staged, json }, { folder = process.cwd(), say = console.log, err = console.error } = {}) {
  const noGit = () => {
    err(pick('walkie: 这个文件夹不在 Git 里', 'walkie: this folder is not in a Git repository'));
    return 2;
  };
  if (staged) {
    const top = (await git(folder, ['rev-parse', '--show-toplevel']).catch(() => '')).trim();
    if (!top) return noGit();
    const { found } = await preflight(top, { staged: true });
    if (json) say(JSON.stringify(found));
    else for (const f of found) err(`${GRAVE.has(f.kind) ? '!' : '·'} ${placeOf(f)}: ${saysOf(f)}`);
    return found.some((f) => GRAVE.has(f.kind)) ? 1 : 0;
  }
  const { ok, rows } = await checkup(folder, { scripts: projectScripts(folder) });
  if (!ok) return noGit();
  if (json) say(JSON.stringify(rows.map(({ id, state, label, detail }) => ({ id, state, label, detail }))));
  else {
    for (const r of rows) say(`${MARK[r.state]} ${r.label}: ${r.detail}`);
    const next = nextLine(rows, { changes: await readChanges(folder), canPush: hasRemote(folder) });
    if (next) say(`\n${pick('接下来：', 'Next: ')}${next}`);
  }
  return rows.some((r) => r.state === 'bad') ? 1 : 0;
}
