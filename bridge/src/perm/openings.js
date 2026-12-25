// What reaches in and what goes out, as it stands now: the link, the relay, phones, rules that answer by themselves, news to a phone and
// the hooks. And one step that only ever makes it tighter, so that it may be taken from the wrist, the page or by voice alike.
import { pick, plural, strings } from '../i18n.js';

const T = strings({
  title: ['安全情况', 'What is open'],
  link: ['手表的连接', 'Link to the watch'],
  sealed: ['已加密', 'sealed'],
  plain: ['没有配对', 'not paired'],
  relay: ['在外面用的中继', 'Relay for use outside'],
  phone: ['手机打开页面', 'The page on a phone'],
  phoneRead: ['能看', 'can read'],
  phoneType: ['能看也能打字', 'can read and type'],
  rules: ['自动允许的规则', 'Rules that allow by themselves'],
  push: ['发消息到手机', 'News to a phone'],
  hooks: ['电脑上的其他对话', 'Other sessions on this PC'],
  hooksOn: ['会告诉手表', 'tell the watch'],
  off: ['关', 'off'],
  tighten: ['全部收紧', 'Tighten all'],
  tight: ['已经是最紧的了。', 'It is as tight as it gets already.'],
});

// rules, phone, push: as main.js makes them; phone may be null. sealed: there is a pairing key. relay(): its host or null. hooks(): installed.
export function createOpenings({ rules, phone = null, push, sealed, relay = () => null, hooks = () => false, log = () => {} }) {
  function list() {
    const r = rules.all();
    const p = phone?.info() ?? { on: false, canType: false };
    const live = rules.active() ? r.allow.length : 0;
    const news = push.get().host;
    return [
      { id: 'link', name: T.link, say: sealed ? T.sealed : T.plain, open: false },
      { id: 'relay', name: T.relay, say: relay() ?? T.off, open: false },
      { id: 'phone', name: T.phone, say: p.on ? (p.canType ? T.phoneType : T.phoneRead) : T.off, open: Boolean(p.on) },
      { id: 'rules', name: T.rules, say: live ? pick(`${live} 条`, String(live)) : T.off, open: live > 0 },
      { id: 'push', name: T.push, say: news || T.off, open: false }, // one way out, to an address of theirs
      { id: 'hooks', name: T.hooks, say: hooks() ? T.hooksOn : T.off, open: false },
    ];
  }
  // Phones out, with a link that no longer works, and every call asked about again. Nothing here opens anything.
  function tighten() {
    const open = list().filter((o) => o.open);
    if (!open.length) return T.tight;
    if (open.some((o) => o.id === 'phone')) phone.set({ on: false, canType: false, renew: true });
    if (open.some((o) => o.id === 'rules')) rules.pause();
    log(`[safety] tightened: ${open.map((o) => o.id).join(', ')}`);
    return pick(`关掉了：${open.map((o) => o.name).join('、')}。`, `Closed: ${open.map((o) => o.name.toLowerCase()).join(', ')}.`);
  }
  return {
    list,
    tighten,
    say() {
      const open = list().filter((o) => o.open);
      return open.length ? pick(`有 ${open.length} 项开着：${open.map((o) => `${o.name}，${o.say}`).join('；')}。`, `${plural(open.length, 'thing')} open: ${open.map((o) => `${o.name.toLowerCase()}, ${o.say}`).join('; ')}.`) : T.tight;
    },
    // announce(text): says what was done.
    page: (announce) => () => ({
      title: T.title,
      items: [...list().map((o) => ({ label: o.name, detail: o.say, mark: o.open })), ...(list().some((o) => o.open) ? [{ label: T.tighten, run: () => announce(tighten()) }] : [])],
    }),
  };
}
