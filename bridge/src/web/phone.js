// The page's door for a phone in the same network. It listens on one address of this PC, never on all of them, takes only visitors from
// a private network, and its link carries a secret after the '#', which a browser never sends in the address: the page reads it and shows it
// with every request. The home network is not encrypted by walkie (plain HTTP): whoever can listen in on it can read along, so
// this is off until they switch it on.
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';

const RECHECK_MS = 30_000;
const VIRTUAL = /vethernet|virtual|vmware|vbox|docker|wsl|hyper-v|loopback|tailscale|zerotier|tap|tun|vpn/i;

export const isPrivate = (address) => {
  const [a, b] = String(address).replace(/^::ffff:/, '').split('.').map(Number);
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
};

// The address other things in the home reach this PC at: a private IPv4 one, of a real adapter when there is one.
export function lanAddress(all = networkInterfaces()) {
  const found = Object.entries(all).flatMap(([name, list]) => (list ?? []).filter((i) => i.family === 'IPv4' && !i.internal && isPrivate(i.address)).map((i) => ({ name, address: i.address })));
  found.sort((a, b) => VIRTUAL.test(a.name) - VIRTUAL.test(b.name));
  return found[0]?.address ?? null;
}

// store: keeps the switch and the secret, so that a phone's bookmark works after a restart. `on` and `canType` are the settings of
// config.json, which a choice made on the page overrides.
export function createPhone({ port = 8788, on = false, canType = false, store, address = lanAddress, log = () => {} }) {
  let server = null;
  let at = null; // the address it listens on
  let bound = 0;
  let handler = null;
  let drop = () => {}; // ends the streams that are open
  let timer = null;
  let failed = null;
  const listeners = new Set();
  const changed = () => {
    for (const fn of listeners) fn();
  };

  const isOn = () => store.pref?.('phone') ?? on;
  const mayType = () => store.pref?.('phoneCanType') ?? canType;

  function secret() {
    let s = store.pref?.('phoneSecret');
    if (typeof s !== 'string' || s.length < 20) {
      s = randomBytes(18).toString('base64url');
      store.setPref?.('phoneSecret', s);
    }
    return s;
  }

  function stop() {
    if (!server) return Promise.resolve();
    const s = server;
    server = null;
    at = null;
    drop();
    return new Promise((resolve) => {
      s.close(() => resolve());
      s.closeAllConnections();
    });
  }

  function listen(where, p) {
    return new Promise((resolve, reject) => {
      const s = createServer((req, res) => {
        if (!isPrivate(req.socket.remoteAddress)) return req.socket.destroy();
        return handler(req, res);
      });
      s.once('error', reject);
      s.listen(p, where, () => {
        s.off('error', reject);
        s.on('error', (err) => log(`[phone] ${err.message}`));
        resolve(s);
      });
    });
  }

  // Brings the door to where it should be: closed, or open on the address this PC has now (it changes with the network).
  async function settle() {
    if (!handler) return;
    const want = isOn() ? address() : null;
    if (want === at && (server || !want)) return;
    await stop();
    failed = null;
    if (want) {
      try {
        server = await listen(want, port).catch(() => listen(want, 0));
        at = want;
        bound = server.address().port;
        log(`[phone] the page is open to phones in this network at http://${at}:${bound}/ (the link with its secret is on the page and on the S3's list)`);
      } catch (err) {
        failed = err.code ?? err.message;
        log(`[phone] cannot listen on ${want}: ${failed}`);
      }
    }
    changed();
  }

  let busy = Promise.resolve();
  const soon = () => (busy = busy.then(settle).catch((err) => log(`[phone] ${err.message}`)));

  return {
    host: () => (at ? `${at}:${bound}` : null),
    secret,
    canType: mayType,
    link: () => (at ? `http://${at}:${bound}/#${secret()}` : null),
    info: () => ({ on: Boolean(isOn()), canType: Boolean(mayType()), link: at ? `http://${at}:${bound}/#${secret()}` : null, problem: isOn() && !at ? (failed ?? 'no-network') : null }),
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    start(h, dropStreams) {
      handler = h;
      drop = dropStreams;
      timer = setInterval(soon, RECHECK_MS);
      timer.unref?.();
      return soon();
    },
    set({ on: next, canType: type, renew = false } = {}) {
      if (typeof next === 'boolean') store.setPref?.('phone', next);
      if (typeof type === 'boolean') store.setPref?.('phoneCanType', type);
      if (renew) {
        store.setPref?.('phoneSecret', randomBytes(18).toString('base64url')); // the old link stops at once
        drop();
      }
      return soon().then(changed);
    },
    async close() {
      clearInterval(timer);
      handler = null;
      await busy;
      await stop();
    },
  };
}
