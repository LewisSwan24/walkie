// `walkie doctor`: everything walkie needs, looked at in turn, with what to do about what is missing.
import { loadConfig } from '../config/config.js';
import { UsageError } from '../dev/args.js';
import { pick } from '../i18n.js';
import { checkClaude, checkConfig, checkGh, checkGit, checkKeys, checkNode, checkPair, checkPort, checkProjects, checkRelay, checkRules, checkS3, checkVoice } from './checks.js';

export function parseDoctor(argv) {
  if (argv.length) throw new UsageError(`${argv[0]} is not something walkie doctor takes`);
  return { command: 'doctor' };
}

const MARK = new Map([[true, '[ok]'], [false, '[!!]'], [null, '[  ]']]);

export function show(check, say) {
  say(`${MARK.get(check.ok)} ${check.name}: ${check.say}`);
  if (check.ok !== true && check.fix) say(`     ${pick('怎么办：', 'What to do: ')}${check.fix}`);
}

export async function doctorCommand({ say = console.log } = {}) {
  let config = null;
  try {
    config = loadConfig();
  } catch {
    // checkConfig says why
  }
  const checks = [checkNode, checkConfig, () => checkClaude(config?.claude.command), checkKeys, checkProjects, checkS3, checkPair, checkRelay, () => checkPort(config?.web.port ?? 8787), checkRules, checkVoice, checkGit, checkGh];
  let failed = 0;
  // All at the same time, shown in their order: some of them start a program or ask the network.
  for (const running of checks.map((check) => Promise.resolve().then(check).catch((err) => ({ name: '?', ok: false, say: err.message })))) {
    const result = await running;
    if (result.ok === false) failed++;
    show(result, say);
  }
  say(failed ? pick(`有 ${failed} 处要先弄好。`, `${failed} to put right first.`) : pick('都好了，可以运行 walkie。', 'All good: run walkie.'));
  return failed ? 1 : 0;
}
