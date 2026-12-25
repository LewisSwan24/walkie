// "记住 Kubernetes 这个词", "remember the word Kubernetes", "忘掉 Kubernetes 这个词", "常用词有哪些": the words walkie listens for (speech/vocabulary.js),
// the same list as on the page.
import { strings } from '../i18n.js';

const LONGEST = 40;
const ADD = [
  /^(?:以后)?(?:请|帮我)?(?:记住|记一下|学会|认识一下)\s*[「“"]?(.+?)[」”"]?\s*(?:这个|这一个)(?:词|名字|单词|术语)$/u,
  /^(?:请|帮我)?(?:常用词|词表)(?:里)?(?:再)?加(?:上|一个|个)?\s*[:：,，]?\s*[「“"]?(.+?)[」”"]?$/u,
  /^(?:please )?(?:remember|learn) the (?:word|name|term) "?(\S+(?: \S+){0,2})"?$/iu,
];
const DROP = [/^(?:请|帮我)?(?:忘掉|忘了|删掉|去掉)\s*[「“"]?(.+?)[」”"]?\s*这个(?:词|名字|单词|术语)$/u, /^(?:please )?(?:forget|unlearn) the (?:word|name|term) "?(\S+(?: \S+){0,2})"?$/iu];
const LIST = /^(?:我的)?常用词(?:有哪些|有什么|列表)?$|^(?:你)?(?:记住了|学会了)(?:哪些|什么)词$|^(?:show |list )?(?:me )?(?:my|the) (?:usual )?words(?: you (?:know|listen for))?$|^(?:what|which) words do you (?:know|listen for)$/iu;
const T = strings({
  title: ['常用词', 'Words to listen for'],
  added: [(w) => `记住「${w}」了，以后听的时候会留意。`, (w) => `OK, I will listen for “${w}” from now on.`],
  had: [(w) => `「${w}」已经在常用词里了。`, (w) => `“${w}” is on the list already.`],
  gone: [(w) => `「${w}」不再留意了。`, (w) => `“${w}” is off the list.`],
  none: ['还没有常用词。说“记住某某这个词”就能加。', 'No words yet. Say “remember the word …” to add one.'],
  some: [(n) => `一共 ${n} 个常用词。`, (n) => `${n} words in all.`],
  ok: ['对', 'Right'],
  wrong: ['听错了，拿掉', 'Heard wrong, take it off'],
  drop: ['拿掉', 'Take it off'],
  back: ['留着', 'Keep it'],
});

// {add}, {drop}, {list: true} or null.
export function readLearnWord(text) {
  const said = String(text ?? '').trim().replace(/[。.!！?？]+$/u, '');
  if (LIST.test(said)) return { list: true };
  const of = (patterns) => patterns.map((p) => p.exec(said)?.[1]?.trim()).find((w) => w && Array.from(w).length <= LONGEST && !w.includes('=>'));
  const [add, drop] = [of(ADD), of(DROP)];
  return add ? { add } : drop ? { drop } : null;
}

// words: {list, set} of the vocabulary. {voice, page?}, or null when the word to forget is not one of them: then the sentence is Claude's.
export function learnWord({ add, drop }, words, tell) {
  const all = words.list();
  const same = (a, b) => a.toLowerCase() === b.toLowerCase();
  const remove = (line) => {
    words.set(words.list().filter((l) => l !== line));
    tell(T.gone(line));
  };
  if (add) {
    if (all.some((l) => same(l, add))) return { voice: T.had(add) };
    words.set([...all, add]);
    // It was heard by the very ear that is to learn it, so they look at the spelling.
    return { voice: T.added(add), page: () => ({ title: T.title, text: add, items: [{ label: T.ok, run: () => {} }, { label: T.wrong, run: () => remove(add) }] }) };
  }
  if (drop) {
    const line = all.find((l) => same(l, drop) || same(l.split(' => ').at(-1), drop));
    if (!line) return null;
    words.set(all.filter((l) => l !== line));
    return { voice: T.gone(line) };
  }
  if (!all.length) return { voice: T.none };
  const ask = (line) => ({ title: line, items: [{ label: T.back, run: () => {} }, { label: T.drop, run: () => remove(line) }] });
  return { voice: T.some(all.length), page: () => ({ title: T.title, items: all.map((line) => ({ label: line, open: () => ask(line) })) }) };
}
