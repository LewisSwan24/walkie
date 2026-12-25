// What the bridge knows and tells about the S3 itself: the time for its clock, the language both sides speak, its sounds, and the
// battery and signal it reports (DEVICE frames). An S3 from before these (its HELLO does not say MENU) is told nothing.
import { EventEmitter } from 'node:events';
import { newerFirmware } from './firmware.js';
import { createBattery } from './battery.js';
import { language, setLanguage, pick } from '../i18n.js';
import { TYPE } from '../link/frame.js';
import { alarmsPayload, CMD, parseDevice, timePayload, SETTINGS } from '../link/messages.js';

const HOUR = 3_600_000;

// store: the state store, which keeps the language they chose. ui: createUi, whose 'language' is a choice made on the S3.
// Events: 'state' (state() after a change), 'language' (the new one).
export function createDevice({ link, ui, store, quiet = null, now = () => new Date(), log = () => {} }) {
  const events = new EventEmitter();
  const battery = createBattery({ now: () => now().getTime() });
  let info = null; // the last DEVICE frame
  let timerEnds = 0; // of the timer that was set from here; the S3 does not tell of one that was set on it by hand
  let hello = null; // the walkie that is connected
  let alarms = [];
  let able = false; // it takes TIME, SET_LANG and CHIME

  const sendTime = () => able && link.send(TYPE.TIME, timePayload(now()));
  const sendAlarms = () => info?.settings && link.send(TYPE.ALARMS, alarmsPayload(alarms));
  const sendQuiet = () => able && quiet && link.cmd(CMD.QUIET, quiet.active() ? 1 : 0);
  quiet?.onChange(sendQuiet);
  const sendLanguage = () => able && link.cmd(CMD.SET_LANG, language() === 'en' ? 1 : 0);
  const timer = setInterval(sendTime, HOUR); // its crystal drifts, and the PC's clock may be put forward an hour
  timer.unref?.();
  const changed = () => events.emit('state', state());

  function state() {
    return { connected: hello !== null, version: hello?.version ?? null, newer: hello ? newerFirmware(hello.version) : null, ...(info ? { ...info, minutesLeft: battery.left() } : {}) };
  }

  // Sets the language of both sides and keeps it for the next start.
  function speak(lang) {
    if (lang === language()) return;
    setLanguage(lang);
    store.setPref?.('language', lang);
    log(`[device] the language is now ${lang}`);
    events.emit('language', lang);
  }

  link.on('hello', (h) => {
    hello = h;
    able = h?.menu === true;
    sendTime();
    sendLanguage();
    sendQuiet();
    changed();
  });
  link.on('down', () => {
    hello = null;
    able = false;
    info = null;
    changed();
  });
  link.on('frame', (f) => {
    if (f.type !== TYPE.DEVICE) return;
    const d = parseDevice(f.payload);
    if (!d) return;
    battery.take(d);
    const first = !info;
    info = { ...d, at: now().getTime() };
    if (first) sendAlarms();
    changed();
  });
  ui.on('language', speak);

  return {
    state,
    on: (name, fn) => events.on(name, fn),
    // The language, chosen at the PC.
    setLanguage(lang) {
      speak(lang);
      sendLanguage();
    },
    chime: (which) => able && !quiet?.active() && link.cmd(CMD.CHIME, which),
    // For a walkie they are looking for, whatever the hour.
    ring(which) {
      if (!able) return;
      if (quiet?.active()) link.cmd(CMD.QUIET, 0);
      link.cmd(CMD.CHIME, which);
      if (quiet?.active()) setTimeout(sendQuiet, 900).unref?.();
    },
    // A timer on the S3 itself, which goes on without this PC; 0 stops it. False when it cannot take one now.
    timer(minutes) {
      if (!able) return false;
      link.cmd(CMD.TIMER, minutes);
      timerEnds = minutes ? Date.now() + minutes * 60_000 : 0;
      return true;
    },
    // Milliseconds left of it, 0 when none was set from here or it is over.
    timerLeft: () => Math.max(0, timerEnds - Date.now()),
    // The stopwatch on it: 0 clears, 1 starts or goes on, 2 holds. False when it has none.
    stopwatch(to) {
      if (!info?.settings) return false;
      link.cmd(CMD.STOPWATCH, to);
      return true;
    },
    // The reminders it is to ring for by itself, [{at, text}], kept here and sent again to one that has just connected.
    alarms(list) {
      alarms = list;
      sendAlarms();
    },
    // One of the S3's own settings (SETTINGS). It answers with a DEVICE that has the new value.
    setting(name, value) {
      if (!Object.hasOwn(SETTINGS, name)) throw new Error('there is no such setting');
      if (!info?.settings) throw new Error(pick('手表没连上，或者固件太旧', 'the walkie is not connected, or its firmware is too old'));
      link.cmd(CMD.SETTING, (SETTINGS[name][0] << 4) | value);
    },
    // Opens the S3's own settings or its status on it: 'settings' or 'status'. False when it cannot.
    openOwn(what) {
      if (info?.settings?.ink === undefined) return false; // older than this
      link.cmd(CMD.OPEN, what === 'status' ? 1 : 0);
      return true;
    },
    // What the S3 draws as a thin line: the time an approval has left, and how much of Claude's list is done (null: no list). An S3 that
    // does not report its settings is older than both.
    askLeft: (ms) => info?.settings && link.cmd(CMD.ASK_LEFT, Math.min(255, Math.floor(ms / 3000))),
    progress: (todo) => info?.settings && link.cmd(CMD.PROGRESS, todo?.total ? Math.round((100 * todo.done) / todo.total) : 255),
    // To one of its steps, 0 to 4. It only takes one step at a time, and says in a DEVICE where it stands.
    volume(to) {
      if (!able || info?.volume === undefined) return;
      const up = to > info.volume ? 1 : 0;
      // Its inbox is short, so they do not all go at once.
      for (let n = Math.abs(to - info.volume) - 1; n >= 0; n--) setTimeout(() => able && link.cmd(CMD.VOLUME_STEP, up), n * 80).unref?.();
    },
    louder: () => able && link.cmd(CMD.VOLUME_STEP, 1),
    quieter: () => able && link.cmd(CMD.VOLUME_STEP, 0),
    close: () => clearInterval(timer),
  };
}
