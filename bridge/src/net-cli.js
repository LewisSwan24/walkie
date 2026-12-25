// `walkie wifi add|list|remove` and the relay host sent on to the S3: runNet with the console around it, and an exit code (0 done, 1
// it did not happen, 2 what was typed is wrong). A password is read at the terminal, asked twice, and never printed or kept.
import { pick } from './i18n.js';
import { runNet } from './net.js';
import {
  NET_ERR,
  NET_OP,
  netRelayClearPayload,
  netRelaySetPayload,
  netUnlockPayload,
  netWipePayload,
  netWifiAddPayload,
  netWifiListPayload,
  netWifiRemovePayload,
} from './link/messages.js';

const needKey = () => pick('Wi-Fi 和中继的设置只能加密发给手表，所以要先配对（node bridge/bin/walkie.js pair）', 'Wi-Fi and relay settings go to walkie sealed, so a pairing key comes first (node bridge/bin/walkie.js pair)');
const why = () => ({
  [NET_ERR.BAD]: pick('手表看不懂这个请求，没有照做', 'walkie refused the request as malformed'),
  [NET_ERR.FULL]: pick('手表已经记了 4 个 Wi-Fi，先拿掉一个（node bridge/bin/walkie.js wifi remove <ssid>）', 'walkie already holds 4 Wi-Fi networks: remove one first (node bridge/bin/walkie.js wifi remove <ssid>)'),
  [NET_ERR.UNKNOWN]: pick('手表没有记这个 Wi-Fi（node bridge/bin/walkie.js wifi list）', 'walkie holds no such network (node bridge/bin/walkie.js wifi list)'),
  [NET_ERR.STORE]: pick('手表存不下来，什么都没变', 'walkie could not save it, so nothing changed'),
});
const noAnswerYet = () => pick('手表没有回答。看看它现在记了什么：node bridge/bin/walkie.js wifi list', 'walkie did not answer. See what it holds with: node bridge/bin/walkie.js wifi list');
const noList = () => pick('手表没有回答，过几秒再试', 'walkie did not answer: try again in a few seconds'); // the list is the way to look, so it cannot point to itself

// Sends `request` and tells what came of it: { reply } to go on with, or { code } when it is over.
async function send({ request, master, openPort, run, err, noAnswer = noAnswerYet(), ...options }) {
  let result;
  try {
    result = await run({ openPort, master, request, ...options });
  } catch (e) {
    err(e.message);
    return { code: 1 };
  }
  if (result.reply === null) {
    err(noAnswer);
    return { code: 1 };
  }
  if (result.reply.kind === 'err') {
    err(why()[result.reply.reason] ?? pick(`手表拒绝了（原因 ${result.reply.reason}）`, `walkie refused (reason ${result.reply.reason})`));
    return { code: 1 };
  }
  return { reply: result.reply };
}

export async function wifiCommand({
  action,
  ssid = null,
  master,
  openPort,
  readSecret,
  run = runNet,
  say = console.log,
  err = console.error,
  ...options
}) {
  if (!master) {
    err(needKey());
    return 1;
  }
  let request;
  let open = false;
  if (action === 'add') {
    try {
      netWifiAddPayload(ssid, ''); // the SSID alone is checked first, so that nobody types a password for one that cannot be
    } catch (e) {
      err(`walkie: ${e.message}`);
      return 2;
    }
    let pass;
    try {
      pass = await readSecret(pick(`「${ssid}」的密码（输入时不显示，没有密码就直接回车）：`, `Wi-Fi password for "${ssid}" (typing is hidden; Enter with nothing for an open network): `));
      if (pass !== '' && pass !== (await readSecret(pick('再输一次：', 'Again: ')))) {
        err(pick('walkie: 两次输入的密码不一样，没有发出去', 'walkie: the two passwords differ: nothing was sent'));
        return 1;
      }
    } catch (e) {
      err(e.message);
      return 1;
    }
    try {
      request = netWifiAddPayload(ssid, pass);
    } catch (e) {
      err(`walkie: ${e.message}`);
      return 2;
    }
    open = pass === '';
  } else if (action === 'remove') {
    try {
      request = netWifiRemovePayload(ssid);
    } catch (e) {
      err(`walkie: ${e.message}`);
      return 2;
    }
  } else {
    request = netWifiListPayload();
  }
  const noAnswer = action === 'add' || action === 'remove' ? noAnswerYet() : noList();
  const { reply, code } = await send({ request, master, openPort, run, err, noAnswer, ...options });
  if (reply === undefined) return code;
  if (action === 'add') say(pick(`手表记住了「${ssid}」${open ? '（没有密码）' : ''}`, `walkie now holds "${ssid}"${open ? ' (an open network)' : ''}`));
  else if (action === 'remove') say(pick(`手表忘掉了「${ssid}」`, `walkie forgot "${ssid}"`));
  else {
    if (reply.ssids.length === 0) say(pick('手表还没有记住 Wi-Fi（node bridge/bin/walkie.js wifi add <ssid>）', 'walkie holds no Wi-Fi network (node bridge/bin/walkie.js wifi add <ssid>)'));
    else {
      say(pick('手表记住的 Wi-Fi，按这个顺序试：', 'Wi-Fi networks on walkie, tried in this order:'));
      reply.ssids.forEach((name, i) => say(`  ${i + 1}. ${name}`));
    }
    say(pick(`手表用的中继：${reply.host ?? '没有'}`, `relay on walkie: ${reply.host ?? 'none'}`));
  }
  return 0;
}

// `walkie unlock`: for a pattern that is forgotten. Only the PC that is paired can ask for it.
export async function unlockCommand({ master, openPort, run = runNet, say = console.log, err = console.error, ...options }) {
  if (!master) {
    err(needKey());
    return 1;
  }
  const { code } = await send({ request: netUnlockPayload(), master, openPort, run, err, noAnswer: noList(), ...options });
  if (code !== undefined) return code;
  say(pick('手表的按键锁打开了，并且已经关掉', 'the key lock on walkie is open and switched off'));
  return 0;
}

// `walkie lost`: the S3 is told to erase what ties it to this PC, when it can be reached, and this PC forgets its key either way, after
// which nothing that S3 sends is accepted here. `confirm` resolves to what they typed; `forget` removes the key on this PC.
export async function lostCommand({ master, openPort, confirm, forget, run = runNet, say = console.log, err = console.error, ...options }) {
  if (!master) {
    err(pick('这台电脑没有和手表配对过，没有东西要作废', 'no walkie is paired with this PC, so there is nothing to revoke'));
    return 1;
  }
  say(pick('现在连得上手表的话，会清掉手表里的配对密钥、Wi-Fi 密码、中继和设置。', 'This erases the pairing key, the Wi-Fi passwords, the relay and the settings on walkie, if it can be reached now.'));
  say(pick('连不上也会让这台电脑忘掉配对密钥。以后要再用，插上线重新配对。先关掉正在运行的 walkie，这里才连得上手表。', 'This PC forgets the pairing key in any case. To use walkie again, plug it in and pair it. Stop the bridge first, so that this can reach it.'));
  let typed;
  try {
    typed = await confirm(pick('输入 lost 继续：', 'Type "lost" to go on: '));
  } catch (e) {
    err(e.message);
    return 1;
  }
  if (typed.trim().toLowerCase() !== 'lost') {
    say(pick('什么都没变', 'nothing was changed'));
    return 1;
  }
  let wiped = false;
  try {
    const { reply } = await run({ openPort, master, request: netWipePayload(), ...options });
    wiped = reply?.kind === 'ok';
    if (!wiped) err(reply === null ? pick('手表没有回答', 'walkie did not answer') : pick('手表没能全部清掉，或者固件太旧，还不会清', 'walkie could not erase everything, or its firmware is too old for this'));
  } catch (e) {
    err(e.message);
  }
  try {
    forget();
  } catch (e) {
    err(pick(`这台电脑没能忘掉配对密钥：${e.message}`, `this PC could not forget the pairing key: ${e.message}`));
    return 1;
  }
  say(wiped ? pick('手表全部清掉了，这台电脑也忘掉了配对密钥', 'walkie has erased it all, and this PC has forgotten the pairing key') : pick('这台电脑忘掉了配对密钥，那只手表再也连不上这里。Wi-Fi 密码还在手表里，如果可能被别人捡到，就去改掉 Wi-Fi 密码。', 'This PC has forgotten the pairing key: that walkie can no longer reach it. The Wi-Fi passwords are still on walkie, so change them if somebody else may have it.'));
  return wiped ? 0 : 1;
}

// After `walkie relay <host>` or `--forget` has done its part on this PC: the same on the S3.
export async function relayPushCommand({ host, forget, master, openPort, run = runNet, say = console.log, err = console.error, ...options }) {
  if (!master) {
    err(needKey());
    return 1;
  }
  let request;
  try {
    request = forget ? netRelayClearPayload() : netRelaySetPayload(host);
  } catch (e) {
    err(`walkie: ${e.message}`);
    return 2;
  }
  const { code } = await send({ request, master, openPort, run, err, ...options });
  if (code !== undefined) return code;
  say(forget ? pick('手表不再用中继了', 'walkie no longer has a relay') : pick(`手表现在用中继 ${host}`, `walkie now uses the relay ${host}`));
  return 0;
}
