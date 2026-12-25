// "我要出门了", "I am going out": what decides whether walkie works out there, before they are out of the door. How long the watch lasts, whether it can
// reach this PC from elsewhere, whether the PC may go to sleep meanwhile, and what is still at work.
import { pick, strings } from '../i18n.js';
import { batteryText } from './glance.js';

const LOW = 30; // percent
const T = strings({
  title: ['出门', 'Going out'],
  low: ['电不多了，带上线。', 'That is not much: take the cable.'],
  relay: ['设了中继，手表连得上 Wi-Fi 的地方就能用。手机热点也行，要先把它存进手表。', "A relay is set, so it works wherever the watch has Wi-Fi. Your phone's hotspot will do, once the watch knows it."],
  near: ['没有设中继，拔了线就连不上。那时候可以录留言，回来再决定发不发。', 'No relay is set, so it works on the cable only. Out there you can leave a note on it, and decide about it when you are back.'],
  unpaired: ['手表还没有配对，拔了线就连不上。', 'The watch is not paired, so without the cable it cannot be reached.'],
  sleeps: ['电脑闲着的时候可能会睡，睡了就连不上。', 'When it is idle this PC may go to sleep, and then it cannot be reached.'],
  stay: ['别让电脑睡，直到我回来', 'Keep the PC awake until I am back'],
  staying: ['好，电脑不会自己睡。回来以后说「我回来了」，就改回平时的设置。', 'OK, the PC will not go to sleep by itself. Say "I am back" later, and the usual setting returns.'],
  lock: ['锁上电脑', 'Lock the PC'],
});
const names = (list) => list.slice(0, 3).join(pick('、', ', '));

// watch: device.state(). paired, relay: whether there is a key, and a relay. busy: names of projects. awake: desktop/awake.js, or null.
// tell(text): for the watch and the page. lock: locks the PC, or null when it was not the watch that asked. {voice, page?}
export function leaving({ watch, paired, relay, busy = [], awake = null, store, tell, lock = null }) {
  const mayStay = awake && awake.get() !== 'always';
  const voice = [
    batteryText(watch),
    watch.connected && Number.isInteger(watch.battery) && watch.battery < LOW && !watch.charging ? T.low : '',
    !paired ? T.unpaired : relay ? T.relay : T.near,
    paired && relay && mayStay ? T.sleeps : '',
    busy.length ? pick(`${names(busy)} 还在做事，做完了告诉你。`, `${names(busy)} still at work; you will hear when it is done.`) : '',
  ].filter(Boolean).join(pick('', ' '));
  const items = [
    // Kept as it was, so that coming back undoes it. A PC nobody can reach has no reason to stay awake for the watch, but Claude's work may be one.
    ...(mayStay && (relay || busy.length) ? [{
      label: T.stay,
      run: () => {
        store.setPref?.('awakeBefore', awake.get());
        awake.set('always');
        tell(T.staying);
      },
    }] : []),
    ...(lock ? [{ label: T.lock, run: lock }] : []),
  ];
  return { voice, ...(items.length && { page: () => ({ title: T.title, text: voice, items }) }) };
}

// "我回来了": the PC may sleep as before. True when that had been changed.
export function backAgain({ awake, store }) {
  const was = store.pref?.('awakeBefore');
  if (!was || !awake) return false;
  store.setPref?.('awakeBefore', '');
  if (awake.get() === 'always') awake.set(was); // unless they chose something else meanwhile
  return true;
}
