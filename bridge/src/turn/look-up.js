// "找一下之前说过的登录": what was said or answered before, out of walkie's own history. It has to name the past, or Claude would be the one
// to look for it in the code.
import { pick, plural, strings } from '../i18n.js';

const T = strings({
  title: ['找到的', 'Found'],
  all: ['每个项目里都没有找到。', 'Nothing like that in any project.'],
});
const PATTERNS = [
  /^(?:帮我)?(?:找一下|找找|查一下|搜一下|找|搜)(?:之前|以前|上次|历史(?:记录)?(?:里|中)?的?|昨天|前几天)(?:我|你|我们|Claude)?(?:说过的?|聊过的?|问过的?|回答过的?|说的|聊的|问的|回答的)?(?:关于)?[\s,，:：]*(.+?)(?:的(?:回答|内容|事情?|那个|那次))?[。.!！?？]*$/iu,
  /^(?:我|我们|你)?(?:之前|以前|上次|昨天|前天|前几天|上周|上个月|早些时候)(?:我|我们|你|Claude)?(?:是不是)?(?:有没有)?(?:问过|说过|聊过|提过|讲过|回答过)(?:你|我)?(?:关于)?([^,，。;；]{2,20}?)(?:的事情?|的问题|吗|没有|是怎么说的|怎么说的|来着)[?？。]*$/i,
  /^(?:did (?:i|we|you)|have (?:i|we|you)) (?:ever |already )?(?:ask(?:ed)?|sa(?:y|id)|talk(?:ed)?|discuss(?:ed)?|mention(?:ed)?)(?: you)?(?: anything)? ?(?:about |on )?([^,;]{3,40}?)(?: before| earlier| yesterday| last week)[.!?]*$/i,
  /^(?:please )?what did (?:you|we|i|claude) say (?:about|on) ([^,;]{3,40}?)(?: before| earlier| yesterday| last (?:time|week))?[.!?]*$/i,
  /^(?:please )?(?:find|look up|search for) (?:what (?:we|you|i|claude) said (?:before )?(?:about|on)|(?:the )?(?:old|earlier|previous) answers? (?:about|on)) (.+?)[.!?]*$/i,
  /^(?:please )?search (?:the |my )?history for (.+?)[.!?]*$/i,
];

// The words to look for, or null.
export function readLookUp(text) {
  const said = String(text ?? '').trim();
  for (const p of PATTERNS) {
    const words = p.exec(said)?.[1]?.trim();
    if (words) return words;
  }
  return null;
}

// history.find for the words as they are, then for each part of them. {voice, page} or {voice} when there is nothing.
export function lookUp({ history, words, project, read, when }) {
  const tries = [words, words.replace(/[的和跟与了，,、]|\b(?:the|a|an|and|of|in|to)\b/giu, ' ')];
  let found = [];
  for (const query of tries) {
    for (const where of [project, null]) {
      found = history.find({ query, project: where, limit: 60 }).filter((e) => e.kind === 'reply' || e.kind === 'said').slice(0, 12);
      if (found.length) break;
    }
    if (found.length) break;
  }
  if (!found.length) return { voice: T.all };
  const about = (e) => e.voice || e.text;
  const newest = found.find((e) => e.kind === 'reply') ?? found[0];
  return {
    voice: pick(`找到 ${found.length} 条。最近的回答：${about(newest).replace(/\s+/g, ' ').slice(0, 100)}`, `${plural(found.length, 'entry', 'entries')}. The latest: ${about(newest).replace(/\s+/g, ' ').slice(0, 140)}`),
    page: () => ({ title: T.title, items: found.map((e) => ({ label: about(e).replace(/\s+/g, ' '), detail: `${e.project === project ? '' : `${e.project} `}${when(e.at)}`, run: () => read(e) })) }),
  };
}
