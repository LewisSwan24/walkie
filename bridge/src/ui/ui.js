// The device's screen as the bridge sees it (spec 6.3): which of the six UI states is showing, and the approval over it. It sends
// UI and APPROVAL_REQ frames and turns the device's BUTTON and APPROVAL_RES frames into events:
//
//   'cancel' 'stop' 'dismiss' 'switching'          a key press that the bridge acts on (BUTTON)
//   'verdict' {id, allow, reasonFollows}           their answer to the approval on the screen (APPROVAL_RES)
//   'menu'                                          the side key asks for a list
//   'repeat' 'replies'                              a short press of the front key on the clock, and on an answer
//   'pick' {id, index} 'back' {id} 'closed' {id}    what the keys did to the list `id` (MENU_RES)
//   'language' 'zh' | 'en'                          they changed the language on the device
//
// The device takes any UI frame as the end of an approval, so while one is on the screen a screen change is kept back and sent
// when the approval is over. When the device (re)connects, the current screen is sent again: it knows nothing of what came before.
import { EventEmitter } from 'node:events';
import { TYPE } from '../link/frame.js';
import { BUTTON, MENU_KIND, UI_STATE, approvalReqPayload, codePayload, menuPayload, parseApprovalRes, parseButton, parseMenuRes, uiPayload } from '../link/messages.js';

const BUTTON_EVENT = new Map([
  [BUTTON.CANCEL, 'cancel'],
  [BUTTON.STOP, 'stop'],
  [BUTTON.DISMISS, 'dismiss'],
  [BUTTON.SWITCHING, 'switching'],
  [BUTTON.MENU, 'menu'],
  [BUTTON.REPEAT, 'repeat'],
  [BUTTON.REPLIES, 'replies'],
  [BUTTON.SHORTCUT, 'shortcut'],
]);

// colourOf(project): the colour of its title line, 0 for the usual one.
export function createUi({ link, log = () => {}, colourOf = () => 0 }) {
  const events = new EventEmitter();
  let base = { state: UI_STATE.IDLE }; // what the screen shows when nothing is over it
  let menus = false; // this S3 shows lists
  let approval = null; // {id, tool, preview, risk} while one is on the screen

  const sendBase = () => link.send(TYPE.UI, uiPayload({ ...base, colour: colourOf(base.project) }));
  const sendApproval = () => link.send(TYPE.APPROVAL_REQ, approvalReqPayload({ ...approval, risky: menus && Boolean(approval.risk), preview: approval.risk ? `${approval.risk}\n${approval.preview}` : approval.preview }));

  // `fields`: project, text, elapsedMs, note.
  function show(state, fields = {}) {
    base = { state, ...fields };
    if (!approval) sendBase();
  }

  function showApproval({ id, tool, preview, risk = '' }) {
    approval = { id, tool, preview, risk };
    sendApproval();
  }

  // The approval `id` is over, answered or not. The screen it covered goes out as it is now.
  function clearApproval(id) {
    if (!approval || approval.id !== id) return;
    approval = null;
    sendBase();
  }

  // A list on the screen: {id, title, selected, items: [{label, detail, flags}]}. Without items, the one on the screen is closed.
  // False when the S3 is from before lists.
  function menu(list) {
    if (!menus) return false;
    return link.send(TYPE.MENU, menuPayload(list));
  }

  // A QR code on the screen until a key is pressed, or for a minute.
  const code = (title, text) => menus && link.send(TYPE.CODE, codePayload({ title, text }));

  link.on('hello', (h) => (menus = h?.menu === true));
  link.on('down', () => (menus = false));
  link.on('hello', () => (approval ? sendApproval() : sendBase()));

  link.on('frame', (f) => {
    if (f.type === TYPE.BUTTON) {
      const button = parseButton(f.payload);
      const name = button && BUTTON_EVENT.get(button.event);
      if (button?.event === BUTTON.LANG_ZH || button?.event === BUTTON.LANG_EN) events.emit('language', button.event === BUTTON.LANG_EN ? 'en' : 'zh');
      else if (name) events.emit(name);
      else log(`ui: button ${button ? button.event : '(empty)'} is not one this bridge knows`);
    } else if (f.type === TYPE.APPROVAL_RES) {
      const res = parseApprovalRes(f.payload);
      if (res) events.emit('verdict', res);
      else log('ui: a short APPROVAL_RES was ignored');
    } else if (f.type === TYPE.MENU_RES) {
      const res = parseMenuRes(f.payload);
      if (res?.kind === MENU_KIND.PICK) events.emit('pick', { id: res.id, index: res.index });
      else if (res?.kind === MENU_KIND.BACK) events.emit('back', { id: res.id });
      else if (res) events.emit('closed', { id: res.id });
    }
  });

  return {
    show,
    // The screen as it is, sent again.
    redraw: () => approval || sendBase(),
    menu,
    code,
    hasMenus: () => menus,
    approval: showApproval,
    approvalClear: clearApproval,
    current: () => ({ base: { ...base }, approval: approval ? { ...approval } : null }),
    on: (name, listener) => events.on(name, listener),
  };
}
