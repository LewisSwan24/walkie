// The `remind` tool of walkie's MCP server: Claude sets a reminder that the user asked for in the middle of other work ("deploy it, and remind me
// in half an hour to look at the logs"). It only ever tells them something: it can start no work, and they hear at once that it was set.
import { pick } from '../i18n.js';
import { parseReminder } from './when.js';

const LONGEST_MIN = 7 * 24 * 60;
const MOST = 10; // set by Claude and still to come
const MAX_TEXT = 200;

// Once only: one that comes back is theirs to set.
function timeOf(words, now) {
  const r = parseReminder(/[a-z]/i.test(words) ? `remind me ${words}` : `${words}提醒我`, now);
  return r && r.every === null && !r.about ? r.at : null;
}

export function createClaudeReminds({ manager, reminders, tell, now = () => Date.now() }) {
  const mine = new Set(); // ids
  // What Claude reads back. `when`: the time in the user's words, read as it is when they say it to the watch; `minutes` from now otherwise.
  return (minutes, about, project = manager.project(), when = null) => {
    const text = String(about ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
    const n = Number(minutes);
    if (!text) return 'Not set: it needs a text.';
    const words = String(when ?? '').trim();
    const named = words ? timeOf(words, new Date(now())) : null;
    if (words && !named) return 'Not set: that time was not understood, or it is past. Give one day and time, such as "tomorrow at nine", or the minutes from now.';
    if (!named && !(n >= 1 && n <= LONGEST_MIN)) return `Not set: minutes must be 1 to ${LONGEST_MIN}.`;
    const there = new Set(reminders.list().map((r) => r.id));
    for (const id of mine) if (!there.has(id)) mine.delete(id);
    if (mine.size >= MOST) return `Not set: ${MOST} of yours are still to come. Tell the user instead.`;
    const at = named ?? new Date(now() + n * 60_000);
    try {
      mine.add(reminders.add(at, `${project}: ${text}`).id);
    } catch (err) {
      return `Not set: ${err.message}.`;
    }
    const time = `${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`;
    const later = at.toDateString() === new Date(now()).toDateString() ? time : pick(`${at.getMonth() + 1} 月 ${at.getDate()} 日周${'日一二三四五六'[at.getDay()]} ${time}`, `${time} on ${at.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}`);
    tell(pick(`Claude 设了一个提醒，${later}：${text}`, `Claude set a reminder for ${later}: ${text}`));
    return `Set for ${at.toString()}. The user has been told.`;
  };
}
