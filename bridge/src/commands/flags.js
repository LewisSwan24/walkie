// The options of a walkie command: `--name value` for the ones in `valued`, `--name` alone for the ones in `plain`, a list for the ones
// in `many`, which may come more than once, and the words.
import { UsageError } from '../dev/args.js';

export function readFlags(command, argv, { valued = [], plain = [], many = [] } = {}) {
  const words = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const word = argv[i];
    if (!word.startsWith('--')) {
      words.push(word);
      continue;
    }
    const name = word.slice(2);
    if (plain.includes(name)) flags[name] = true;
    else if (many.includes(name)) {
      if (i + 1 >= argv.length) throw new UsageError(`--${name} needs a value`);
      (flags[name] ??= []).push(argv[++i]);
    } else if (valued.includes(name)) {
      if (i + 1 >= argv.length) throw new UsageError(`--${name} needs a value`);
      flags[name] = argv[++i];
    } else throw new UsageError(`${word} is not something walkie ${command} takes`);
  }
  return { words, flags };
}
