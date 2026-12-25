// The simulated walkie of `walkie demo`: it sits where the S3's serial port would be and speaks the same protocol (protocol/frames.md), so
// everything on the PC's side is the real thing. Its keys are pressed on a page, its microphone is a line to type in, and its loudspeaker
// is the browser. It keeps to what the firmware does on each screen, without the parts that need hardware: Wi-Fi, pairing, sleep.
import { EventEmitter } from 'node:events';
import { crc32 } from 'node:zlib';
import { language, strings } from '../i18n.js';
import { FrameDecoder } from '../link/decoder.js';
import { encodeFrame, FLAG, TYPE } from '../link/frame.js';
import { BUTTON, CHIME, CMD, HELLO_FLAG, MENU_ITEM, MENU_KIND, parseMenu, parseUi, SETTINGS, UI_STATE } from '../link/messages.js';
import { NAMES, PAGE_NAMES, PAGES, valuesOf } from '../device/watch-settings.js';
import { COLS, wrapCells } from '../ui/lines.js';

const T = strings({
  ready: ['待命', 'Ready'],
  listening: ['聆听中', 'Listening'],
  hearing: ['识别中…', 'Hearing…'],
  confirm: ['确认', 'Got it'],
  error: ['出错了', 'Error'],
  allow: ['允许？', 'Allow?'],
  settings: ['手表设置', 'Settings'],
  status: ['设备状态', 'Status'],
  volume: ['音量', 'Volume'],
  lang: ['语言', 'Language'],
  code: ['手表上这里是二维码：', 'A QR code on the real watch:'],
  timer: ['计时器', 'Timer'],
  timeUp: ['时间到，按任意键', 'Time is up: any key'],
  off: ['关', 'Off'],
  made: ['这是模拟的手表', 'A simulated walkie'],
  footIdle: ['按住前键说话 侧键菜单', 'Hold front: talk  Side: menu'],
  footWork: ['侧键菜单 按住停止', 'Side: menu  Hold: stop'],
  footCancel: ['侧键取消', 'Side: cancel'],
  footNext: ['前键回一句 侧键翻页', 'Front: reply  Side: next'],
  footClose: ['前键回一句 侧键关闭', 'Front: reply  Side: close'],
  footAsk: ['前键允许 侧键拒绝', 'Front: allow  Side: deny'],
  footRisky: ['危险：前键按两下才允许', 'Risky: press front twice'],
  footArmed: ['再按一下前键就允许', 'Press front again to allow'],
  footMenu: ['侧键下移 前键选 长按侧键退', 'Side next  Front ok  Hold back'],
  footBack: ['按任意键返回', 'Any key: back'],
});
const BODY = 6;
const BIG = { lines: 4, cols: 20 }; // large answers, as in machine.h
const DAYS = strings({ names: [['周日', '周一', '周二', '周三', '周四', '周五', '周六'], ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']], half: [['上午', '下午'], ['am', 'pm']] });
const TIMERS = [1, 5, 10, 25, 0];
const UP_BYTES = 640; // 20 ms at 16 kHz
const ARMED_MS = 5000;

const u32 = (...values) => {
  const b = Buffer.alloc(values.length * 4);
  values.forEach((v, i) => b.writeUInt32LE(v >>> 0, i * 4));
  return b;
};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref?.());

// 'view' (view)       the screen has changed
// 'chime' (which)     one of its sounds (CHIME)
// 'hush'              the voice was cut short
export class DemoWatch extends EventEmitter {
  #decoder = new FrameDecoder();
  #port = null; // what the Link holds; a new one for each time it opens the port
  #seq = 0;
  #started = Date.now();
  #ui = { state: UI_STATE.IDLE };
  #uiAt = 0;
  #page = 0;
  #approval = null; // {id, tool, preview, risky, armed, page}
  #menu = null; // {id, title, items, at, texts}
  #own = null; // 'settings', 'status' or 'code'
  #code = null; // {title, text}: what the S3 would draw as a QR code
  #ownAt = 0;
  #alarms = []; // the reminders it would ring for by itself: [{at, text}]
  #ownPage = null; // of the settings: 'screen', 'sound' or 'clock', or null for the first
  #talking = false;
  #volume = 3;
  #prefs = [3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0]; // its own settings in the order of CMD SETTING; the picture follows the colour of the letters only
  #left = null; // {from, until}: how long the request on the screen waits, as the PC said
  #done = null; // the share of Claude's list that is done
  #stopwatch = null; // {had, from}: ms counted before, and since when it runs (0 while it is held)
  #timer = null; // {end, handle, up}
  #down = { bytes: 0, crc: 0, since: 0, end: null };

  // For startBridge: opens "the serial port".
  open = () => {
    const port = new EventEmitter();
    port.write = (buf) => {
      for (const f of this.#decoder.push(buf)) setImmediate(() => this.#port === port && this.#take(f));
      return true;
    };
    port.close = () => {
      if (this.#port === port) this.#port = null;
      port.emit('close');
    };
    this.#port = port;
    return port;
  };

  // ---- the person's side

  press(key, held = false) {
    if (this.#timer?.up) {
      this.#timer = null;
      return this.#show();
    }
    if (this.#talking) return;
    if (this.#approval) return this.#answer(key, held);
    if (this.#own) return this.#onOwn(key, held);
    if (this.#menu) return this.#onMenu(key, held);
    const { state } = this.#ui;
    if (key === 'front') {
      if (state === UI_STATE.IDLE) this.#button(BUTTON.REPEAT);
      else if (state === UI_STATE.REPLY) this.#button(BUTTON.REPLIES);
      return;
    }
    if (this.#down.bytes) this.#stopVoice();
    if (state === UI_STATE.CONFIRM) this.#button(BUTTON.CANCEL);
    else if (state === UI_STATE.WORKING && held) this.#button(BUTTON.STOP);
    else if (state === UI_STATE.IDLE || state === UI_STATE.WORKING) this.#button(BUTTON.MENU);
    else if (state === UI_STATE.REPLY && this.#page + 1 < this.#pages()) {
      this.#page++;
      this.#show();
    } else this.#button(BUTTON.DISMISS);
  }

  // The front key held while something is said. The sound itself is silence: demo.js knows the words.
  async talk(ms = 900) {
    if (this.#talking || !this.#port) return false;
    const reason = this.#approval;
    this.#talking = true;
    if (this.#menu) this.#menuRes(MENU_KIND.CLOSED);
    this.#menu = this.#own = null;
    if (this.#down.bytes) this.#stopVoice();
    this.#show();
    const chunks = Math.ceil(ms / 20);
    for (let i = 0; i < chunks; i++) {
      this.#send(TYPE.AUDIO_UP, Buffer.alloc(UP_BYTES));
      if (i % 5 === 4) await wait(100);
    }
    this.#talking = false;
    if (reason && reason === this.#approval) this.#verdict(false, true);
    this.#send(TYPE.AUDIO_UP, Buffer.alloc(0), FLAG.EOS | (reason ? FLAG.REASON : 0));
    this.#show();
    return true;
  }

  view() {
    const now = new Date();
    const half = this.#is('hour12');
    const time = this.#clock(now.getHours(), now.getMinutes());
    const out = { ink: this.#prefs[12], light: this.#is('brightness'), sounds: this.#is('sounds'), tune: this.#is('tune'), screen: 'idle', head: this.#ui.project ?? 'walkie', bar: ['navy', 'teal', 'purple', 'brown', 'grey', 'olive'][this.#ui.colour ?? 0] ?? 'navy', right: '86%', lines: [], rows: null, foot: '', big: '', small: '', note: '', elapsedFrom: null, timerEnd: this.#timer && !this.#timer.up ? this.#timer.end : null, timerMs: (this.#timer?.minutes ?? 0) * 60_000, busy: this.#ui.state === UI_STATE.WORKING };
    if (this.#talking) return { ...out, screen: 'listening', now: 'listening', head: T.listening, bar: 'green' };
    if (this.#approval) {
      const a = this.#approval;
      const lines = this.#wrap(a.preview);
      const pages = Math.max(1, Math.ceil(lines.length / (BODY - 1)));
      return { ...out, screen: 'approval', now: a.armed ? 'armed' : a.risky ? 'risky' : 'approval', edit: a.tool.startsWith('Edit'), left: this.#left, bar: a.risky ? 'red' : 'amber', head: `${T.allow} ${a.tool}`, right: pages > 1 ? `${a.page + 1}/${pages}` : out.right, lines: lines.slice(a.page * (BODY - 1), (a.page + 1) * (BODY - 1)), foot: a.armed ? T.footArmed : a.risky ? T.footRisky : T.footAsk };
    }
    if (this.#own === 'code') return { ...out, screen: 'text', now: 'reply', head: this.#code.title, lines: [T.code, ...this.#wrap(this.#code.text)].slice(0, BODY), foot: T.footBack };
    if (this.#own === 'status') return { ...out, screen: 'text', now: 'reply', head: T.status, lines: [T.made, 'walkie demo', process.version], foot: T.footBack };
    if (this.#own) {
      const all = this.#settings().map((r, i) => ({ ...r, on: i === this.#ownAt }));
      const from = Math.max(0, Math.min(this.#ownAt - 2, all.length - BODY));
      return { ...out, screen: 'menu', now: 'menu', head: this.#ownPage ? PAGE_NAMES[this.#ownPage] : T.settings, right: `${this.#ownAt + 1}/${all.length}`, rows: all.slice(from, from + BODY), foot: T.footMenu };
    }
    if (this.#menu) {
      const m = this.#menu;
      const from = Math.max(0, Math.min(m.at - m.texts - 2, m.items.length - BODY));
      const shown = [...m.items.slice(0, m.texts), ...m.items.slice(m.texts + from)].slice(0, BODY);
      return { ...out, screen: 'menu', now: 'menu', head: m.title || 'walkie', right: `${m.at - m.texts + 1}/${m.items.length - m.texts}`, rows: shown.map((i) => ({ label: i.label, detail: i.detail, mark: Boolean(i.flags & MENU_ITEM.MARK), text: Boolean(i.flags & MENU_ITEM.TEXT), on: i === m.items[m.at] })), foot: T.footMenu };
    }
    const { state, text = '', note = '', elapsedMs } = this.#ui;
    const lines = this.#wrap(text);
    if (state === UI_STATE.TRANSCRIBING) return { ...out, screen: 'big', now: 'hearing', big: T.hearing };
    if (state === UI_STATE.CONFIRM) return { ...out, screen: 'text', now: 'confirm', head: T.confirm, bar: 'amber', lines: lines.slice(0, BODY), foot: T.footCancel };
    if (state === UI_STATE.ERROR) return { ...out, screen: 'text', now: 'error', head: T.error, bar: 'red', lines: lines.slice(0, BODY) };
    if (state === UI_STATE.WORKING) return { ...out, screen: 'text', now: 'working', done: this.#done, lines: lines.slice(0, BODY), note, elapsedFrom: this.#uiAt - (elapsedMs ?? 0), foot: T.footWork };
    if (state === UI_STATE.REPLY) {
      const pages = this.#pages();
      if (this.#is('big')) {
        const large = this.#large();
        return { ...out, screen: 'text', now: 'reply', large: true, right: pages > 1 ? `${this.#page + 1}/${pages}` : out.right, lines: large.slice(this.#page * BIG.lines, (this.#page + 1) * BIG.lines), foot: this.#page + 1 < pages ? T.footNext : T.footClose };
      }
      return { ...out, screen: 'text', now: 'reply', right: pages > 1 ? `${this.#page + 1}/${pages}` : out.right, lines: lines.slice(this.#page * BODY, (this.#page + 1) * BODY), foot: this.#page + 1 < pages ? T.footNext : T.footClose };
    }
    return { ...out, screen: 'clock', now: 'idle', stopwatch: this.#stopwatch, big: time, face: this.#is('face'), hands: [now.getHours(), now.getMinutes()], date: `${now.getMonth() + 1}-${now.getDate()} ${DAYS.names[now.getDay()]}${half ? ` ${DAYS.half[now.getHours() < 12 ? 0 : 1]}` : ''}`, next: this.#next(now), small: this.#timer?.up ? T.timeUp : T.ready, alarm: Boolean(this.#timer?.up), note, foot: T.footIdle };
  }

  close() {
    clearTimeout(this.#timer?.handle);
    clearTimeout(this.#down.end);
    this.#port?.close();
  }

  // ---- its screens

  #wrap = (text) => String(text ?? '').split('\n').flatMap((l) => (l.trim() ? wrapCells(l, 64, COLS) : ['']));
  #large = () => String(this.#ui.text ?? '').split('\n').flatMap((l) => (l.trim() ? wrapCells(l, 64, BIG.cols) : ['']));
  #pages = () => Math.max(1, this.#is('big') ? Math.ceil(this.#large().length / BIG.lines) : Math.ceil(this.#wrap(this.#ui.text).length / BODY));
  // One of its own settings, by the name the PC has for it.
  #is = (name) => this.#prefs[SETTINGS[name][0] - 1];
  #next(now) {
    const r = this.#alarms.find((a) => a.at > now.getTime());
    if (!r || new Date(r.at).toDateString() !== now.toDateString()) return '';
    const at = new Date(r.at);
    return `${this.#clock(at.getHours(), at.getMinutes())} ${r.text}`;
  }
  #clock = (h, m) => `${this.#is('hour12') ? h % 12 || 12 : String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  #show() {
    this.emit('view', this.view());
  }

  #answer(key, held) {
    const a = this.#approval;
    if (key === 'side') {
      if (!held) return this.#verdict(false, false);
      a.page = (a.page + 1) % Math.max(1, Math.ceil(this.#wrap(a.preview).length / (BODY - 1)));
      return this.#show();
    }
    if (!a.risky || Date.now() - a.armed < ARMED_MS) return this.#verdict(true, false);
    a.armed = Date.now();
    setTimeout(() => {
      if (this.#approval !== a) return;
      a.armed = 0;
      this.#show();
    }, ARMED_MS).unref?.();
    this.#show();
  }

  #verdict(allow, reasonFollows) {
    const id = Buffer.alloc(2);
    id.writeUInt16LE(this.#approval.id);
    this.#approval = null;
    this.#send(TYPE.APPROVAL_RES, Buffer.concat([id, Buffer.from([allow ? 1 : 0, reasonFollows ? 1 : 0])]));
    this.#show();
  }

  #onMenu(key, held) {
    const m = this.#menu;
    if (key === 'side' && held) {
      this.#menuRes(MENU_KIND.BACK);
      this.#menu = null; // the S3 closes it, and walkie sends the one before it, if any
      return this.#show();
    }
    if (key === 'side') {
      m.at = m.at + 1 < m.items.length ? m.at + 1 : m.texts;
      return this.#show();
    }
    const { flags } = m.items[m.at];
    if (flags & (MENU_ITEM.SETTINGS | MENU_ITEM.INFO)) {
      this.#own = flags & MENU_ITEM.INFO ? 'status' : 'settings';
      this.#ownAt = 0;
      this.#ownPage = null;
      return this.#show();
    }
    this.#menuRes(MENU_KIND.PICK);
  }

  #menuRes(kind) {
    const b = Buffer.alloc(4);
    b.writeUInt16LE(this.#menu.id);
    b[2] = kind;
    b[3] = this.#menu.at;
    this.#send(TYPE.MENU_RES, b);
  }

  // One value on, around to the first after the last.
  #pref(name) {
    const at = SETTINGS[name][0] - 1;
    return { label: NAMES[name], detail: valuesOf(name)[this.#prefs[at]] ?? '', run: () => {
      this.#prefs[at] = (this.#prefs[at] + 1) % valuesOf(name).length;
      this.#page = 0;
      this.#device();
      if (name === 'sounds' || name === 'tune') {
        this.#show(); // the page has to know the new one before it plays it
        this.emit('chime', CHIME.DONE);
      }
    } };
  }

  #settings() {
    if (this.#ownPage) return PAGES[this.#ownPage].map((name) => this.#pref(name));
    const page = (name) => ({ label: PAGE_NAMES[name], detail: '>', run: () => {
      this.#ownPage = name;
      this.#ownAt = 0;
    } });
    return [
      { label: T.timer, detail: this.#timer ? `${Math.ceil((this.#timer.end - Date.now()) / 60_000)} min` : T.off, run: () => this.#setTimer(TIMERS[(TIMERS.indexOf(this.#timer?.minutes ?? 0) + 1) % TIMERS.length]) },
      { label: T.volume, detail: `${this.#volume + 1}/5`, run: () => this.#setVolume((this.#volume + 1) % 5) },
      this.#pref('brightness'),
      page('screen'),
      page('sound'),
      page('clock'),
      { label: T.lang, detail: language() === 'en' ? 'English' : '中文', run: () => this.#button(language() === 'en' ? BUTTON.LANG_ZH : BUTTON.LANG_EN) },
    ];
  }

  #onOwn(key, held) {
    if (this.#own === 'settings' && this.#ownPage && key === 'side' && held) {
      const was = PAGE_NAMES[this.#ownPage];
      this.#ownPage = null;
      this.#ownAt = this.#settings().findIndex((r) => r.label === was);
    } else if (this.#own === 'status' || this.#own === 'code' || (key === 'side' && held)) this.#own = null;
    else if (key === 'side') this.#ownAt = (this.#ownAt + 1) % this.#settings().length;
    else this.#settings()[this.#ownAt].run();
    this.#show();
  }

  #setVolume(v) {
    this.#volume = v;
    this.emit('volume', (v + 1) / 5);
    this.#device();
  }

  #setTimer(minutes) {
    clearTimeout(this.#timer?.handle);
    this.#timer = null;
    if (!minutes) return;
    const timer = { minutes, end: Date.now() + minutes * 60_000, up: false };
    timer.handle = setTimeout(() => {
      timer.up = true;
      this.emit('chime', CHIME.ASK);
      this.#show();
    }, minutes * 60_000);
    timer.handle.unref?.();
    this.#timer = timer;
  }

  // ---- the protocol

  #send(type, payload = Buffer.alloc(0), flags = 0) {
    const wire = encodeFrame({ type, flags, seq: this.#seq, payload });
    this.#seq = (this.#seq + 1) & 0xffff;
    this.#port?.emit('data', Buffer.from(wire));
  }
  #button = (which) => this.#send(TYPE.BUTTON, Buffer.from([which]));

  #device() {
    const b = Buffer.alloc(25);
    b[0] = 86;
    b[1] = 2; // over the cable
    b[3] = this.#volume;
    b[4] = language() === 'en' ? 1 : 0;
    b.writeUInt32LE(Date.now() - this.#started, 5);
    b.writeUInt32LE(180_000, 9);
    for (let i = 0; i < 7; i++) b[18 + i] = this.#prefs[2 * i] | (this.#prefs[2 * i + 1] << 4);
    this.#send(TYPE.DEVICE, b);
  }

  #hello(nonce) {
    const version = Buffer.from('demo');
    const b = Buffer.alloc(23);
    b[0] = 2;
    b.writeUInt16LE(16_000, 2);
    b.writeUInt16LE(24_000, 4);
    b.writeUInt32LE(1 << 21, 6);
    b.writeUInt32LE(Date.now() - this.#started, 10);
    b.writeUInt32LE(nonce, 14);
    b.writeUInt32LE(1, 18);
    b[22] = HELLO_FLAG.MENU;
    this.#approval = this.#menu = null;
    this.#send(TYPE.HELLO, Buffer.concat([b, version]));
    this.#send(TYPE.CREDIT, u32(1 << 20));
    this.#device();
  }

  #take(f) {
    const p = f.payload;
    switch (f.type) {
      case TYPE.HELLO:
        return this.#hello(p.readUInt32LE(1));
      case TYPE.PING:
        return this.#send(TYPE.PONG, Buffer.concat([p.subarray(0, 4), u32(Date.now() - this.#started, 0, 0)]));
      case TYPE.UI: {
        const view = parseUi(p);
        if (!view) return;
        if (view.state !== this.#ui.state || view.text !== this.#ui.text) this.#page = 0;
        if (view.state !== UI_STATE.WORKING) this.#done = null;
        this.#ui = view;
        this.#uiAt = Date.now();
        return this.#show();
      }
      case TYPE.APPROVAL_REQ: {
        const n = p[2] & 0x7f; // the top bit says that it takes two presses
        this.#approval = { id: p.readUInt16LE(0), tool: p.subarray(3, 3 + n).toString('utf8'), preview: p.subarray(3 + n).toString('utf8'), risky: (p[2] & 0x80) !== 0, armed: 0, page: 0 };
        this.#left = null;
        this.emit('chime', CHIME.ASK);
        return this.#show();
      }
      case TYPE.ALARMS: {
        this.#alarms = [];
        for (let i = 0; i + 5 <= p.length; i += 5 + p[i + 4]) this.#alarms.push({ at: p.readUInt32LE(i) * 1000, text: p.subarray(i + 5, i + 5 + p[i + 4]).toString('utf8') });
        return this.#show();
      }
      case TYPE.CODE:
        this.#code = { title: p.subarray(1, 1 + p[0]).toString('utf8'), text: p.subarray(1 + p[0]).toString('utf8') };
        this.#own = 'code';
        return this.#show();
      case TYPE.MENU: {
        const m = parseMenu(p);
        const texts = m ? m.items.filter((i) => i.flags & MENU_ITEM.TEXT).length : 0;
        this.#menu = m?.items.length ? { ...m, texts, at: Math.max(m.selected, texts) } : null;
        return this.#show();
      }
      case TYPE.AUDIO_DOWN:
        return this.#voice(p, Boolean(f.flags & FLAG.EOS));
      case TYPE.CMD:
        return this.#command(p[0], p[1]);
      default:
    }
  }

  #command(op, arg) {
    if (op === CMD.CHIME) this.emit('chime', arg);
    else if (op === CMD.STOP_AUDIO) this.#stopVoice();
    else if (op === CMD.VOLUME_STEP) this.#setVolume(Math.max(0, Math.min(4, this.#volume + (arg ? 1 : -1))));
    else if (op === CMD.ASK_LEFT) {
      this.#left = { from: Date.now(), until: Date.now() + arg * 3000 };
      this.#show();
    } else if (op === CMD.PROGRESS) {
      this.#done = arg > 100 ? null : arg / 100;
      this.#show();
    } else if (op === CMD.SETTING) {
      this.#prefs[(arg >> 4) - 1] = arg & 15;
      this.#device();
      this.#show();
    } else if (op === CMD.STOPWATCH) {
      const had = this.#stopwatch ? this.#stopwatch.had + (this.#stopwatch.from ? Date.now() - this.#stopwatch.from : 0) : 0;
      this.#stopwatch = arg === 0 ? null : { had, from: arg === 1 ? Date.now() : 0 };
      this.#show();
    } else if (op === CMD.OPEN) {
      if (this.#approval || this.#talking) return;
      this.#own = arg === 1 ? 'status' : 'settings';
      this.#ownAt = 0;
      this.#ownPage = null;
      this.#show();
    } else if (op === CMD.TIMER) {
      this.#setTimer(arg);
      this.#show();
    } else if (op === CMD.SET_LANG) this.#show();
  }

  // The voice plays for as long as its sound lasts, so that the bridge waits for it as it does for the S3.
  #voice(pcm, last) {
    const d = this.#down;
    if (!d.bytes) d.since = Date.now();
    d.bytes += pcm.length;
    d.crc = crc32(pcm, d.crc);
    if (pcm.length) this.#send(TYPE.CREDIT, u32(pcm.length));
    if (last) d.end = setTimeout(() => this.#played(0), Math.max(0, d.since + d.bytes / 48 - Date.now()));
  }
  #stopVoice() {
    this.emit('hush');
    this.#played(1);
  }
  #played(reason) {
    clearTimeout(this.#down.end);
    this.#send(TYPE.PLAYED, Buffer.concat([u32(this.#down.bytes, this.#down.crc, 0, 0), Buffer.from([reason])]));
    this.#down = { bytes: 0, crc: 0, since: 0, end: null };
  }
}
