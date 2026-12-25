// "不对，我说的是登录页": the sentence before was heard wrong. What they did say takes its place, and the word that was misheard can be kept.
import { pick, strings } from '../i18n.js';
import { misheard } from '../web/heard.js';

export const CORRECT_MS = 3 * 60_000; // after that it is a remark like any other
const SAID = [
  /^(?:不对|不是|错了|不不)?[\s,，。.、!！]*(?:你)?(?:听错了)?[\s,，。.、!！]*我(?:刚才|刚刚)?(?:说的|讲的)是[\s:：,，]*(.{2,}?)[。.!！]*$/s,
  /^(?:不对|不是|错了)?[\s,，。.、!！]*(?:你)?听错了[\s,，。.、!！]*(?:应该)?是[\s:：,，]*(.{2,}?)[。.!！]*$/s,
  /^(?:(?:no|wrong|sorry)[\s,.!]+(?:you misheard(?: me)?[\s,.!]+)?|you misheard(?: me)?[\s,.!]+)i (?:actually )?said[\s:,]+(.{3,}?)[.!]*$/is,
  /^(?:no|wrong)[\s,.!]*(?:you misheard(?: me)?|that(?:'s| is) not what i said)[\s,.!]*(?:it(?:'s| is| was)[\s:,]+)?(.{3,}?)[.!]*$/is,
];

export function readCorrection(text) {
  const said = String(text ?? '').trim();
  if (/(?:吗|么)?[?？]$|吗$/.test(said)) return null; // a question about it
  return SAID.map((p) => p.exec(said)?.[1]?.trim()).find(Boolean) ?? null;
}

const T = strings({
  title: ['记住这个词？', 'Remember this word?'],
  rule: [(a, b) => `听到「${a}」就当成「${b}」`, (a, b) => `Hear "${a}" as "${b}"`],
  keep: ['记住', 'Remember it'],
  not: ['不用', 'No need'],
});

// What Claude is told when it has answered the wrong sentence already.
export const meantText = (text) => pick(`刚才那句听错了，我说的是：${text}`, `That was misheard. What I said was: ${text}`);

// The list that offers to keep the word, or null when nothing can be learnt. learn(rule): keeps it.
export function ruleOffer(before, after, learn) {
  const rule = misheard(before, after);
  if (!rule || Array.from(rule.heard).length > Array.from(before.trim()).length * 0.7) return null; // another sentence altogether teaches nothing
  return () => ({ title: T.title, text: T.rule(rule.heard, rule.meant), items: [{ label: T.keep, run: () => learn(rule) }, { label: T.not, run: () => {} }] });
}
