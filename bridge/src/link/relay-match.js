// Whether walkie and this PC would meet on the relay once the cable is out. Each time the link comes up, the bridge asks walkie which
// relay host it holds (NET WIFI_LIST) and compares it with this PC's. Two that differ cannot meet away from the cable, and nothing
// else says so until the cable is pulled: the S3 shows 电脑没在线 and the bridge only keeps looking for USB.
import { askOnce } from './exchange.js';
import { TYPE } from './frame.js';
import { netWifiListPayload, parseNetReply } from './messages.js';

const WALKIE = 'node bridge/bin/walkie.js';

function mismatch(s3, pc) {
  const tail = 'so away from the cable they cannot meet';
  if (s3 === pc) return null;
  if (!pc) return `walkie holds the relay ${s3} but this PC has none, ${tail}: ${WALKIE} relay ${s3} --pc-only`;
  if (!s3) return `this PC uses the relay ${pc} but walkie holds none, ${tail}: stop walkie, then ${WALKIE} relay ${pc}`;
  return `walkie holds the relay ${s3} but this PC uses ${pc}, ${tail}: stop walkie, then ${WALKIE} relay ${pc}`;
}

// `relayHost()` is this PC's relay host now, or null. A mismatch is said once, and again only after the two have agreed in between.
// An S3 that does not answer (older firmware, or busy) is left alone.
export function watchRelayMatch({ link, relayHost, log, answerMs = 5000 }) {
  let said = null;
  const pick = (payload) => {
    const reply = parseNetReply(payload);
    return reply?.kind === 'list' ? reply : null;
  };
  link.on('hello', async () => {
    const reply = await askOnce(link, TYPE.NET, netWifiListPayload(), pick, answerMs);
    if (!reply) return;
    const text = mismatch(reply.host, relayHost() ?? null);
    if (text && text !== said) log(`[transport] ${text}`);
    said = text;
  });
}
