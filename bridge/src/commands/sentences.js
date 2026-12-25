// `walkie sentences [words]`: what can be said to the watch, on the terminal; with words, only what has to do with them.
import { examples, findExamples } from '../intent/examples.js';
import { pick } from '../i18n.js';

export const parseSentences = (argv) => ({ command: 'sentences', words: argv.filter((w) => !w.startsWith('-')).join(' ').trim().toLowerCase() });

export function sentencesCommand({ words }, { say = console.log, colour = Boolean(process.stdout.isTTY) && !process.env.NO_COLOR } = {}) {
  const bold = (s) => (colour ? `\x1b[1m${s}\x1b[0m` : s);
  const has = (g, i) => !words || words.split(/\s+/).every((w) => `${g.title} ${i.say} ${i.about}`.toLowerCase().includes(w));
  const found = examples().map((g) => ({ title: g.title, items: g.items.filter((i) => has(g, i)) })).filter((g) => g.items.length);
  // "怎么取消提醒" is no part of a line, but the watch finds what it is about, and so does this.
  const near = found.length ? [] : findExamples(words);
  if (near.length) {
    for (const i of near) say(pick(`  「${i.say}」  ${i.about}`, `  "${i.say}"  ${i.about}`));
    return 0;
  }
  if (!found.length) {
    say(pick(`没有和「${words}」有关的说法。别的话都会直接交给 Claude。`, `Nothing that has to do with "${words}". Anything else you say goes to Claude.`));
    return 1;
  }
  for (const [n, g] of found.entries()) {
    say(`${n ? '\n' : ''}${bold(g.title)}`);
    for (const i of g.items) say(pick(`  「${i.say}」  ${i.about}`, `  "${i.say}"  ${i.about}`));
  }
  return 0;
}
