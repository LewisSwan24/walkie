// The S3's Wi-Fi networks and relay host, from the page, over the link the bridge has anyway. The S3 takes these only over a sealed link
// (protocol/frames.md, "Network settings"), so without a pairing nothing is sent. A password goes to the S3 and is kept nowhere here.
import { strings } from '../i18n.js';
import { askOnce } from '../link/exchange.js';
import { TYPE } from '../link/frame.js';
import { NET_ERR, NET_OP, netRelayClearPayload, netRelaySetPayload, netWifiAddPayload, netWifiListPayload, netWifiRemovePayload, parseNetReply } from '../link/messages.js';

const T = strings({
  unpaired: ['还没有配对。插好线，先停掉 walkie，再运行 walkie pair', 'Not paired yet. Plug it in, stop walkie, then run walkie pair'],
  away: ['手表没连上', 'The walkie is not connected'],
  silent: ['手表没有回答，过几秒再试', 'The walkie did not answer. Try again in a few seconds'],
  bad: ['手表不接受这个名字或密码', 'The walkie does not take that name or password'],
  full: ['手表里已经有 4 个网络了，先去掉一个', 'The walkie holds 4 networks already. Remove one first'],
  unknown: ['手表里没有这个网络', 'The walkie has no such network'],
  store: ['手表没能存下来，什么都没有改', 'The walkie could not save it, so nothing changed'],
});
const WHY = { [NET_ERR.BAD]: 'bad', [NET_ERR.FULL]: 'full', [NET_ERR.UNKNOWN]: 'unknown', [NET_ERR.STORE]: 'store' };

export function createNet({ link, sealed, answerMs = 8000 }) {
  let tail = Promise.resolve(); // one request at a time: an answer does not say which request it is for

  function ask(request) {
    const op = request[0];
    const mine = tail.then(async () => {
      if (!sealed) throw new Error(T.unpaired);
      if (!link.ready) throw new Error(T.away);
      const reply = await askOnce(link, TYPE.NET, request, (payload) => {
        const r = parseNetReply(payload);
        return r && (r.kind === 'list' ? op === NET_OP.WIFI_LIST : r.answered === op) ? r : null;
      }, answerMs);
      if (!reply) throw new Error(T.silent);
      if (reply.kind === 'err') throw new Error(T[WHY[reply.reason] ?? 'store']);
      return reply;
    });
    tail = mine.catch(() => {});
    return mine;
  }

  return {
    // {networks: [ssid], host}
    async read() {
      const { networks, host } = await ask(netWifiListPayload());
      return { networks, host };
    },
    add: (ssid, pass) => ask(netWifiAddPayload(ssid, pass)),
    remove: (ssid) => ask(netWifiRemovePayload(ssid)),
    relay: (host) => ask(host ? netRelaySetPayload(host) : netRelayClearPayload()),
  };
}
