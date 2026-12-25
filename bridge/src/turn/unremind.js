// "取消喝水的提醒", "别再提醒我喝水了", "cancel the reminder to drink": the words of the reminder that is to go, '' when none are said, or null
// for a sentence that asks for something else.
const DROPS = [
  /^(?:请|帮我|把)*(?:取消|删掉|删除|去掉|关掉)(?:一下)?(?:那个|这个)?(.*?)(?:的|那个|这个)?提醒$/,
  /^(?:请|帮我)?把(.*?)(?:的|那个|这个)?提醒(?:取消|删掉|删除|去掉|关掉)$/,
  /^(?:以后)?(?:别|不用|不要|不必)(?:再)?提醒我(.*)$/,
  /^(?:please )?(?:cancel|delete|drop|remove) (?:all )?(?:the |my |that )?reminder(?:s)?(?: (?:to|about|for) (.+))?$/i,
  /^(?:please )?(?:cancel|delete|drop|remove) (?:the |my |that )?(.+?) reminder$/i,
  /^(?:please )?(?:stop reminding me|do(?:n't| not) remind me)(?: any ?more)?(?: (?:to|about) (.+))?$/i,
];

export function readUnremind(text) {
  const said = String(text ?? '').trim().replace(/[。.!！]+$/u, '').replace(/(?:了|吧)$/u, '').trim();
  // An alarm is a reminder with that name (when.js). Which one, when there are several, is asked with a list.
  if (/^(?:请|帮我|把)*(?:取消|删掉|删除|去掉|关掉)(?:一下)?(?:那个|这个|所有|全部)?(?:.{1,12}的)?闹(?:钟|铃)$|^(?:请|帮我)?把.{0,14}闹(?:钟|铃)(?:取消|删掉|删除|去掉|关掉)$/u.test(said)) return '闹钟';
  if (/^(?:please )?(?:cancel|delete|drop|remove|turn off) (?:the |my |that |all )*(?:\S+ (?:[ap]\.?m\.? )?)?alarms?$/i.test(said)) return 'alarm';
  for (const p of DROPS) {
    const m = p.exec(said);
    if (m) return (m[1] ?? '').replace(/^(?:所有|全部|all)$/i, '').trim();
  }
  return null;
}

const plain = (s) => String(s).toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, '');

// The reminders the words can mean: those whose text holds them, or is held by them. Without words, all of them.
export function meant(list, words) {
  const w = plain(words);
  if (!w) return list;
  const exact = list.filter((r) => plain(r.about) === w);
  return exact.length ? exact : list.filter((r) => plain(r.about) && (plain(r.about).includes(w) || w.includes(plain(r.about))));
}
