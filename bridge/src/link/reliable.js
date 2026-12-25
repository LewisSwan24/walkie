// Messages that must arrive (protocol/frames.md, "Messages that must arrive"): each goes out in a RELIABLE frame under a number and is
// sent again until the other end says ACK. One at a time, so they arrive in the order they were sent. The number is inside the frame's
// payload, so on a sealed link it is sealed, and a message sent again is sealed again under a new counter.
// firmware/lib/proto/src/proto/reliable.{h,cpp} is the S3's half of the same rules.
import { TYPE } from './frame.js';

export const FIRST_WAIT_MS = 200; // then 400, 800, and MAX_WAIT_MS from there on
export const MAX_WAIT_MS = 1000;
export const GIVE_UP_MS = 5000;

export const MUST_ARRIVE = Object.freeze({
  down: new Set([TYPE.UI, TYPE.APPROVAL_REQ, TYPE.CMD, TYPE.MENU, TYPE.TIME, TYPE.CODE, TYPE.ALARMS]),
  up: new Set([TYPE.BUTTON, TYPE.APPROVAL_RES, TYPE.PLAYED, TYPE.TAKE_END, TYPE.MENU_RES]),
});

export class ReliableSender {
  confirmed = 0; // messages the other end said ACK to
  again = 0; // copies sent after the first
  #transmit;
  #onGiveUp;
  #queue = []; // the first one is on its way, the others wait for its ACK
  #num = 0;
  #wait = 0;
  #since = 0;
  #timer = null;

  // `transmit({ num, type, payload })` puts one RELIABLE frame on the wire; `onGiveUp` gets a message that was never confirmed.
  constructor({ transmit, onGiveUp = () => {} }) {
    this.#transmit = transmit;
    this.#onGiveUp = onGiveUp;
  }

  get pending() {
    return this.#queue.length;
  }

  push(type, payload) {
    this.#num = (this.#num + 1) & 0xffff;
    this.#queue.push({ num: this.#num, type, payload });
    if (this.#queue.length === 1) this.#start();
  }

  ack(num) {
    if (this.#queue.length === 0 || this.#queue[0].num !== num) return; // an ACK for one that is settled already
    this.confirmed++;
    this.#queue.shift();
    this.#start();
  }

  // Forgets the messages `match` picks among those that have not gone out yet, and with `sent` the one on its way too.
  drop(match, { sent = false } = {}) {
    const head = this.#queue[0];
    this.#queue = this.#queue.filter((m) => (m === head && !sent) || !match(m));
    if (this.#queue[0] !== head) this.#start();
  }

  // The link is over: nothing in the queue is for the next one. The numbers go on.
  reset() {
    clearTimeout(this.#timer);
    this.#timer = null;
    this.#queue = [];
  }

  #start() {
    clearTimeout(this.#timer);
    this.#timer = null;
    if (this.#queue.length === 0) return;
    this.#wait = FIRST_WAIT_MS;
    this.#since = Date.now();
    this.#send();
  }

  #send() {
    this.#timer = setTimeout(() => this.#again(), this.#wait); // before the frame goes: transmit() may end the link, and with it this
    this.#wait = Math.min(MAX_WAIT_MS, this.#wait * 2);
    this.#transmit(this.#queue[0]);
  }

  #again() {
    if (Date.now() - this.#since < GIVE_UP_MS) {
      this.again++;
      this.#send();
      return;
    }
    const lost = this.#queue.shift();
    this.#start();
    this.#onGiveUp(lost);
  }
}

// Tells a new message from one that was sent again because its ACK was lost.
export class ReliableReceiver {
  taken = 0;
  repeats = 0; // copies of messages that had been taken
  #last = null;

  // True once for each message; every RELIABLE frame is answered with an ACK, whatever this says.
  take(num) {
    if (this.#last !== null) {
      const ahead = (num - this.#last) & 0xffff;
      if (ahead === 0 || ahead >= 0x8000) {
        this.repeats++;
        return false;
      }
    }
    this.#last = num;
    this.taken++;
    return true;
  }

  // A new handshake: the other end may be another one, whose numbers begin anywhere.
  reset() {
    this.#last = null;
  }
}
