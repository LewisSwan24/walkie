// "晚安", "good night": quiet until the morning, and what is still open, in two or three sentences. The morning is the time of the brief when there is one,
// the end of their quiet hours, or eight; an early reminder brings it forward, because nothing rings in quiet hours. It stops nothing that is running.
import { pick, plural } from '../i18n.js';

const HOUR = 3_600_000;
const EARLY = 5; // a reminder before this hour is one of the night
const time = (d) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;

// The next time it is `at` ("7:30") after now.
function next(at, now) {
  const [h, m] = at.split(':').map(Number);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m);
  return d > now ? d : new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, h, m);
}

// reminders: [{at, about}] in order. busy, dirty: names of projects. waiting: how much is lined up. {until, voice}
export function goodNight({ now = new Date(), wake = '8:00', reminders = [], busy = [], dirty = [], waiting = 0 }) {
  const day = now.getHours() >= 8 && now.getHours() < 17; // someone who sleeps by day
  const usual = day ? new Date(now.getTime() + 8 * HOUR) : next(wake, now);
  const due = reminders.map((r) => ({ ...r, at: new Date(r.at) })).filter((r) => r.at > now && r.at <= new Date(usual.getTime() + 12 * HOUR)).sort((a, b) => a.at - b.at);
  const first = due.find((r) => day || r.at.getHours() >= EARLY);
  const until = first && first.at < usual ? first.at : usual;
  const silent = due.filter((r) => r.at < until).length;
  const names = (list) => list.slice(0, 3).join(pick('、', ', '));
  const about = first?.about ? pick(`，${first.about}`, `: ${first.about}`) : '';
  return {
    until,
    voice: [
      pick(`晚安。到 ${time(until)} 都不出声。`, `Good night. Quiet until ${time(until)}.`),
      first ? pick(`醒来后第一个提醒是 ${time(first.at)}${about}。`, `The first reminder is at ${time(first.at)}${about}.`) : '',
      silent ? pick(`夜里还有 ${silent} 个提醒，只会显示，不出声。`, `${plural(silent, 'reminder')} before then will show and make no sound.`) : '',
      busy.length ? pick(`${names(busy)} 还在做事${waiting ? `，后面排着 ${waiting} 件` : ''}。`, `${names(busy)} still at work${waiting ? `, with ${waiting} more in line` : ''}.`) : '',
      dirty.length ? pick(`${names(dirty)} 有没提交的改动。`, `Not committed: ${names(dirty)}.`) : '',
    ].filter(Boolean).join(pick('', ' ')),
  };
}
