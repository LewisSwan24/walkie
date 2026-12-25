// "我教过你什么", "what did I teach you": their own sayings and words, to use a saying or to forget one. They are taught by voice (intent/sayings.js,
// learn-word.js) or on the page, and by voice nobody could see them again.
import { pick, plural, strings } from '../i18n.js';

const T = strings({
  title: ['你教的', 'What you taught'],
  none: ['还没教过。说「以后我说上线，就是运行部署」，或者「记住 Vercel 这个词」。', 'Nothing yet. Say “when I say ship it, it means run the deploy”, or “learn the word Vercel”.'],
  use: ['现在就用', 'Use it now'],
  forget: ['忘掉', 'Forget it'],
  back: ['留着', 'Keep it'],
  word: ['常用词', 'a word'],
  gone: [(say) => `忘掉“${say}”了。`, (say) => `“${say}” is forgotten.`],
});

// sayings: {list, forget}. words: {list, set}. run(what it stands for): as if they had said it. tell(text): says what was done.
export function taught({ sayings, words, run, tell }) {
  const said = sayings?.list() ?? [];
  const learned = words?.list() ?? [];
  if (!said.length && !learned.length) return { voice: T.none };
  const ask = (label, text, more, drop) => ({
    label,
    detail: text,
    open: () => ({ title: label, text, items: [...more, { label: T.back, run: () => {} }, { label: T.forget, run: () => (drop(), tell(T.gone(label))) }] }),
  });
  const parts = [said.length ? pick(`${said.length} 个说法`, plural(said.length, 'saying')) : '', learned.length ? pick(`${learned.length} 个词`, plural(learned.length, 'word')) : ''].filter(Boolean);
  return {
    voice: `${pick(`你教过 ${parts.join('、')}`, `You taught me ${parts.join(' and ')}`)}${said.length ? pick(`，比如“${said[0].say}”就是“${said[0].does}”`, `, such as “${said[0].say}” for “${said[0].does}”`) : ''}${pick('。', '.')}`,
    page: () => ({
      title: T.title,
      all: true,
      items: [
        ...said.map((s) => ask(s.say, s.does, [{ label: T.use, run: () => run(s.does) }], () => sayings.forget(s.say))),
        ...learned.map((line) => ask(line, T.word, [], () => words.set(words.list().filter((l) => l !== line)))),
      ],
    }),
  };
}
