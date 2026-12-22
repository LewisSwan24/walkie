// Two checks of the link on the real S3 that need nobody at it, for tools/hw-usb.mjs. Both run with the Link of the checkout that was
// built (tools/link-check.mjs loads it), so that each firmware is tested with its own bridge.
//   opens: opens the port again and again and counts the opens in which a frame arrived cut short. The USB tail fault does that to one of
//          the first frames, in about one open in thirty.
//   drops: presses keys with TEST KEYS while this side throws away one in ten of the frames that carry screens, approvals, answers and
//          key presses, both ways, and counts what the bridge got. With a bridge that has them, also the end of a take and lost credit.
// `kit` is what the checkout provides: { Link, TakeCollector, tone, frame, messages }.
import { EventEmitter } from 'node:events';
import { crc32 } from 'node:zlib';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(check, ms) {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end) await sleep(5);
  return Boolean(check());
}

// Hands on every chunk between two 0x00 of a stream that comes in pieces of any size.
function chunker(onChunk) {
  let part = [];
  return (buf) => {
    for (const b of buf) {
      if (b !== 0) part.push(b);
      else if (part.length) {
        const chunk = part;
        part = [];
        onChunk(chunk);
      }
    }
  };
}

async function helloFrom(link, ms) {
  const hello = new Promise((resolve) => link.once('hello', resolve));
  await link.start();
  return Promise.race([hello, sleep(ms).then(() => null)]);
}

// ---- opens

// What a chunk that is no valid frame looks like: 'cut' when it is shorter than its own header says, 'text' when it is something the S3
// printed (a log line of a library, the boot banner), and 'damaged' for the rest.
export function badChunk(chunk) {
  if (chunk.slice(0, 4).every((b) => (b >= 0x20 && b < 0x7f) || b === 0x0d || b === 0x0a)) return 'text';
  const out = [];
  for (let i = 0; i < chunk.length; ) {
    const code = chunk[i++];
    for (let k = 1; k < code && i < chunk.length; k++) out.push(chunk[i++]);
    if (code < 0xff && i < chunk.length) out.push(0);
  }
  if (out.length < 6) return 'cut';
  const payload = out[4] | (out[5] << 8);
  return payload <= 1024 && out.length < 8 + payload ? 'cut' : 'damaged';
}

// Resolves with { opens, cut, damaged, silent }: how many opens had a frame cut short, had another damaged one, or got no HELLO.
export async function checkOpens(kit, openPort, { opens = 200, watchMs = 300, settleMs = 700 } = {}) {
  const r = { opens, cut: 0, damaged: 0, silent: 0 };
  for (let i = 0; i < opens; i++) {
    const seen = new Set();
    const link = new kit.Link({
      openPort: async () => {
        const port = await openPort();
        port.on('data', chunker((chunk) => kit.frame.decodeChunk(Uint8Array.from(chunk)) || seen.add(badChunk(chunk))));
        return port;
      },
    });
    if (await helloFrom(link, 3000)) await sleep(watchMs);
    else r.silent++;
    link.close();
    if (seen.has('cut')) r.cut++;
    if (seen.has('damaged')) r.damaged++;
    await sleep(settleMs); // the port needs a moment before it is opened again
  }
  return r;
}

// ---- drops

// A port with frames missing: `drop(dir, frame)` true throws one away. What is no frame goes through as it is.
export function droppingPort(port, { decodeChunk }, drop) {
  const out = new EventEmitter();
  const frameOf = (chunk) => (chunk.length ? decodeChunk(Uint8Array.from(chunk)) : null);
  port.on('data', chunker((chunk) => {
    const f = frameOf(chunk);
    if (!f || !drop('up', f)) out.emit('data', Buffer.from([0, ...chunk, 0]));
  }));
  port.on('close', () => out.emit('close'));
  port.on('error', (err) => out.emit('error', err));
  out.write = (wire) => {
    const f = frameOf([...wire].filter((b) => b !== 0));
    return f && drop('down', f) ? true : port.write(wire);
  };
  out.close = () => port.close();
  return out;
}

const ONE_IN = 10;

// Resolves with { presses, arrived, missing, twice, wrong, dropped, down, resends, ends, credit }. `resends` is the bridge's own count of
// messages, or null with a bridge from before RELIABLE frames; then ends and credit are not tried.
export async function checkDrops(kit, openPort, { presses = 40, waitMs = 6000, seed = 1 } = {}) {
  const { TYPE, FLAG } = kit.frame;
  const { BUTTON, KEY, UI_STATE, approvalReqPayload, parseApprovalRes, parseButton, testKeysPayload, uiPayload } = kit.messages;
  const resends = TYPE.RELIABLE !== undefined;
  const lossy = new Set([TYPE.UI, TYPE.APPROVAL_REQ, TYPE.APPROVAL_RES, TYPE.BUTTON, ...(resends ? [TYPE.RELIABLE, TYPE.ACK] : [])]);
  const r = { presses, arrived: 0, missing: 0, twice: 0, wrong: 0, dropped: 0, down: 0, resends: null, ends: null, credit: null };
  let state = seed >>> 0;
  let random = true;
  let rule = () => false; // what the scenes at the end throw away
  const drop = (dir, f) => {
    let gone = rule(dir, f);
    if (random && lossy.has(f.type)) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      gone = (state >>> 8) % ONE_IN === 0;
    }
    if (gone) r.dropped++;
    return gone;
  };
  const link = new kit.Link({ openPort: async () => droppingPort(await openPort(), kit.frame, drop) });
  const got = []; // what the bridge was told, in words
  let screen = null;
  link.on('down', () => r.down++);
  link.on('log', (l) => {
    if (l.startsWith('screen ')) screen = l.slice(7);
  });
  link.on('frame', (f) => {
    if (f.type === TYPE.BUTTON) got.push(`button ${parseButton(f.payload)?.event}`);
    if (f.type === TYPE.APPROVAL_RES) {
      const a = parseApprovalRes(f.payload);
      got.push(`approval ${a?.id} ${a?.allow ? 'allow' : 'deny'}`);
    }
  });
  try {
    if (!(await helloFrom(link, 6000))) throw new Error('walkie did not answer HELLO');
    const show = (view) => link.send(TYPE.UI, uiPayload({ project: 'link check', ...view }));
    const tap = (mask) => link.send(TYPE.TEST, testKeysPayload([{ delayMs: 0, mask }, { delayMs: 150, mask: 0 }]));
    const times = (list, what) => list.filter((x) => x === what).length;
    const patience = resends ? waitMs : 700; // nothing comes later without resending
    show({ state: UI_STATE.IDLE });
    await sleep(300);
    const expected = [];
    for (let i = 1; i <= presses; i++) {
      const approval = i % 2 === 1;
      const allow = i % 4 === 1;
      if (approval) link.send(TYPE.APPROVAL_REQ, approvalReqPayload({ id: i, tool: 'link check', preview: `press ${i} of ${presses}: it presses the keys itself` }));
      else show({ state: UI_STATE.CONFIRM, text: `press ${i} of ${presses}` });
      const want = approval ? `approval ${i} ${allow ? 'allow' : 'deny'}` : `button ${BUTTON.CANCEL}`;
      expected.push(want);
      if (await waitFor(() => screen === (approval ? 'approval' : 'confirm'), patience)) {
        tap(approval && allow ? KEY.FRONT : KEY.SIDE);
        await waitFor(() => times(got, want) >= times(expected, want), patience);
      }
      show({ state: UI_STATE.IDLE });
      await waitFor(() => screen === 'idle', patience);
    }
    await sleep(resends ? 1200 : 200); // a second copy of the last one would have come by now
    for (const what of new Set([...expected, ...got])) {
      const [n, have] = [times(expected, what), times(got, what)];
      if (n === 0) r.wrong += have;
      else {
        r.arrived += Math.min(n, have);
        r.missing += Math.max(0, n - have);
        r.twice += Math.max(0, have - n);
      }
    }
    random = false;
    if (resends) {
      r.resends = { ...link.messages };
      r.ends = await takeEnds();
      r.credit = await lostCredit();
    }
    return { ...r }; // before close(), which is a 'down' of its own
  } finally {
    link.close();
  }

  // Three takes whose last frame is thrown away: how many ended all the same, one frame short.
  async function takeEnds() {
    const takes = new kit.TakeCollector();
    const ended = [];
    const onUp = (f) => {
      const pcm = takes.push(f);
      if (pcm) ended.push(pcm.length);
    };
    link.on('audio-up', onUp);
    rule = (dir, f) => dir === 'up' && f.type === TYPE.AUDIO_UP && (f.flags & FLAG.EOS) !== 0;
    for (let i = 1; i <= 3; i++) {
      link.testUpPattern(10);
      await waitFor(() => ended.length >= i, 2500);
    }
    rule = () => false;
    link.off('audio-up', onUp);
    return ended.filter((n) => n === 9 * 640).length;
  }

  // Two quiet seconds of sound with every third CREDIT thrown away: more than the whole window is lost on the way.
  async function lostCredit() {
    let n = 0;
    rule = (dir, f) => dir === 'up' && f.type === TYPE.CREDIT && ++n % 3 === 0;
    const pcm = kit.tone(523.25, 2);
    try {
      const p = await link.playAudio(pcm);
      return p.reason === 0 && p.bytes === pcm.length && p.crc32 === crc32(pcm) ? 'played' : `${p.bytes} of ${pcm.length} bytes, reason ${p.reason}`;
    } catch (err) {
      return err.message;
    } finally {
      rule = () => false;
    }
  }
}

// What is wrong with a run of checkDrops on a build that sends messages again; an empty list is a pass.
export function dropFaults(r) {
  if (!r.resends) return ['this bridge does not send messages again'];
  const bad = [];
  if (r.arrived !== r.presses || r.missing || r.twice || r.wrong) bad.push(`${r.arrived} of ${r.presses} arrived, ${r.missing} missing, ${r.twice} twice, ${r.wrong} not asked for`);
  if (r.dropped === 0) bad.push('no frame was dropped, so nothing was tested');
  if (r.resends.confirmed === 0 || r.resends.taken === 0) bad.push('the S3 did not use the new messages');
  if (r.ends !== 3) bad.push(`${r.ends} of 3 takes ended without their last frame`);
  if (r.credit !== 'played') bad.push(`with CREDIT lost, the sound: ${r.credit}`);
  if (r.down) bad.push(`the link went down ${r.down} times`);
  return bad;
}
