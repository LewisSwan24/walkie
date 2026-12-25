// "声音大一点然后继续", "mute, then show the notes": two or three things walkie does itself, said in one breath. Each part has to be a sentence walkie knows
// by itself, or the whole of it is Claude's; only after a setting of the watch may the rest be work for Claude ("静音，然后跑测试").
const BETWEEN = /\s*[,，、。;；]?\s*(?:然后再?|接着|之后再?|，再|,再|再(?=\p{Script=Han}{2}))\s*[,，]?\s*|\s*,?\s*\b(?:and then|then)\b\s*,?\s*|\s+and\s+/iu;
const SETTINGS = new Set(['louder', 'quieter', 'volume', 'mute', 'unmute', 'faster', 'slower', 'brighter', 'dimmer', 'watch_setting', 'hush']);
const ALONE = new Set(['to_claude', 'switch_project', 'remind', 'memo', 'queue', 'saying', 'dictate', 'show_pc', 'lock_pc', 'copy']); // their words run on to the end, or they want a hand on the watch

// know(text): what walkie makes of a sentence, or null. [action, ...], or null when it is one thing or not all of it is known.
export function readTwo(transcript, know) {
  const said = String(transcript ?? '').trim().replace(/^先/u, '');
  if (said.length > 80) return null;
  const parts = said.split(BETWEEN).map((s) => s?.trim()).filter(Boolean);
  if (parts.length < 2 || parts.length > 3) return null;
  const known = parts.map((p) => know(p));
  if (known.some((a) => a && ALONE.has(a.intent))) return null;
  if (known.every(Boolean)) return known;
  if (/\sand\s/i.test(said) && !/\bthen\b/i.test(said)) return null; // "mute and unmute buttons"
  if (parts.length === 2 && known[0] && SETTINGS.has(known[0].intent) && parts[1].length > 2) return [known[0], { intent: 'to_claude', project: null, text: parts[1] }];
  return null;
}
