// `walkie branch`: what the branch of this folder has over the main one, whether the two would clash, and what was left half done or put away. It changes
// nothing, and ends with 1 when there are clashes, for a script. walkie does not have to run for it.
import { UsageError } from '../dev/args.js';
import { againstLine, readAgainst } from '../git/against.js';
import { midwayLine, readMidway } from '../git/midway.js';
import { readStashes, stashText } from '../git/stash.js';
import { pick } from '../i18n.js';
import { readFlags } from './flags.js';

export function parseBranch(argv) {
  const { words, flags } = readFlags('branch', argv, { plain: ['files', 'json'] });
  if (words.length) throw new UsageError('walkie branch takes --files and --json');
  return { command: 'branch', files: Boolean(flags.files), json: Boolean(flags.json) };
}

export async function branchCommand({ files, json }, { folder = process.cwd(), say = console.log, err = console.error } = {}) {
  const [against, half, stashes] = await Promise.all([readAgainst(folder), readMidway(folder), readStashes(folder)]);
  if (!against.ok && against.why === 'no-git') {
    err(`walkie: ${againstLine(against)}`);
    return 2;
  }
  const clash = Boolean(against.clash?.length || half.files.length);
  if (json) {
    say(JSON.stringify({ against, half: { what: half.what, files: half.files }, stashes: stashes ?? [] }));
    return clash ? 1 : 0;
  }
  say(againstLine(against));
  for (const f of against.clash ?? []) say(`  ! ${f}`);
  if (half.what || half.files.length) {
    say(midwayLine(half));
    for (const f of half.files) say(`  ! ${f}`);
  }
  if (stashes?.length) say(stashText(stashes, { ask: () => {} }).voice);
  if (files) for (const f of against.files ?? []) say(`  ${f.added === null ? pick('不是文本', 'not text') : `+${f.added} -${f.removed}`}  ${f.file}`);
  return clash ? 1 : 0;
}
