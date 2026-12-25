// walkie firmware for the M5StickS3. It runs from app1; on-the-beat keeps app0 (spec §6.7).
#include <M5Unified.h>
#include <esp_heap_caps.h>
#include <esp_ota_ops.h>
#include <atomic>
#include <freertos/queue.h>
#include "audio.h"
#include "crypto_mbedtls.h"
#include "netconf_nvs.h"
#include "netlink.h"
#include "proto/netstate.h"
#include "ui/offline.h"
#include "proto/frame.h"
#include "proto/messages.h"
#include "proto/selftest.h"
#include "screen.h"
#include "status.h"
#include "settings_nvs.h"
#include "ui/clock.h"
#include "ui/alarms.h"
#include "ui/gesture.h"
#include "ui/keyscript.h"
#include "ui/machine.h"
#include "ui/settings.h"
#include "ui/strings.h"
#include "usblink.h"
#include "version.h"

Status g_status;

namespace {
// The machine, the gesture detector and the key script belong to the UI loop alone. What the link RX task has for them
// comes through this queue.
ui::Machine machine;
ui::Gesture gesture;
ui::KeyScript keyScript;
ui::Clock wallClock;
ui::Alarms alarms;
ui::Dimmer dimmer;
ui::Raise raise;
ui::FaceDown faceDown;
bool langUnsent = false;   // the language was changed here while no PC listened: it goes to the PC, and the PC's does not come here
bool deviceDue = true;     // a DEVICE frame is to go out
// Set by the link RX task when the bridge (re)connects: a script the old bridge loaded is dropped by the UI loop.
std::atomic<bool> scriptReset{false};

enum Kind : uint8_t { K_UI, K_APPROVAL, K_KEYS, K_SNAP, K_PAIR, K_MENU, K_TIME, K_SET, K_CODE, K_UNLOCK, K_ALARMS };
struct Msg {
  uint8_t kind;
  uint16_t len;
  uint8_t data[proto::MAX_PAYLOAD];
};
QueueHandle_t inbox = nullptr;

void bootApp0() {
  const esp_partition_t* p0 =
      esp_partition_find_first(ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_APP_OTA_0, nullptr);
  esp_err_t e = p0 ? esp_ota_set_boot_partition(p0) : ESP_ERR_NOT_FOUND;
  usblink::logf("boot app0: %s", esp_err_to_name(e));
  if (e != ESP_OK) return;
  delay(300);  // lets the LOG frame out
  esp_restart();
}

// Runs on the link RX task. False when the UI loop is behind and there is no room.
bool post(Kind kind, const uint8_t* p, size_t n) {
  static Msg m;
  if (!inbox || n > sizeof m.data) return true;  // it would not fit the next time either
  m.kind = kind;
  m.len = (uint16_t)n;
  memcpy(m.data, p, n);
  if (xQueueSend(inbox, &m, 0) == pdTRUE) return true;
  usblink::logf("ui queue full: a frame was dropped");
  return false;
}

bool onUiFrame(const uint8_t* p, size_t n) { return post(K_UI, p, n); }
bool onApprovalFrame(const uint8_t* p, size_t n) { return post(K_APPROVAL, p, n); }

// Link RX task: the PC asks to set or forget the pairing key. The answer comes from a key press on the UI loop.
void onPairRequest(uint8_t op, const char* code) {
  uint8_t p[9] = {op};
  strncpy((char*)p + 1, code, sizeof p - 2);
  post(K_PAIR, p, sizeof p);
}

void onUnlock() {
  uint8_t none = 0;
  post(K_UNLOCK, &none, 1);
}
bool onAlarmsFrame(const uint8_t* p, size_t n) { return post(K_ALARMS, p, n); }
bool onCodeFrame(const uint8_t* p, size_t n) { return post(K_CODE, p, n); }
bool onMenuFrame(const uint8_t* p, size_t n) { return post(K_MENU, p, n); }
void onTime(const uint8_t* p, size_t n) { post(K_TIME, p, n); }

// Runs on the link RX task.
void command(uint8_t op, uint8_t arg) {
  switch (op) {
    case proto::CMD_SET_VOLUME:
      g_status.volume = arg;
      usblink::logf("volume %u", arg);
      break;
    case proto::CMD_SET_MIC_GAIN: {
      uint8_t gain = arg < 1 ? 1 : arg > 64 ? 64 : arg;  // the contract is 1 to 64
      g_status.micGain = gain;
      usblink::logf("mic gain %u from the next take", (unsigned)gain);
      break;
    }
    case proto::CMD_STOP_AUDIO:
      audio::stopFromPc();
      usblink::logf("stop audio");
      break;
    case proto::CMD_TIMER:
    case proto::CMD_STOPWATCH:
    case proto::CMD_OPEN:
    case proto::CMD_SETTING:
    case proto::CMD_ASK_LEFT:
    case proto::CMD_PROGRESS:
    case proto::CMD_SET_LANG:
    case proto::CMD_VOLUME_STEP: {
      uint8_t p[2] = {op, arg};
      post(K_SET, p, sizeof p);  // the settings belong to the UI loop
      break;
    }
    case proto::CMD_QUIET:
      g_status.quiet = arg != 0;
      break;
    case proto::CMD_NOTE_SEND:
      audio::sendNote();
      break;
    case proto::CMD_NOTE_DROP:
      audio::dropNote();
      break;
    case proto::CMD_CHIME:
      audio::chime(arg);
      break;
    case proto::CMD_SET_CODEC:
      audio::setUpCodec(arg);
      break;
    case proto::CMD_BOOT_APP0:
      bootApp0();
      break;
    case proto::CMD_REBOOT:
      usblink::logf("rebooting");
      delay(300);
      esp_restart();
      break;
    default:
      usblink::logf("command %u is not handled yet", op);
  }
}

// Runs on the link RX task.
void test(uint8_t op, const uint8_t* args, size_t len) {
  switch (op) {
    case proto::TEST_UP_PATTERN: {
      uint16_t frames = 0;
      if (proto::parseUpPattern(args, len, frames)) audio::requestPattern(frames);
      else usblink::logf("bad UP_PATTERN");
      break;
    }
    case proto::TEST_KEYS:
      post(K_KEYS, args, len);
      break;
    case proto::TEST_MIC_SOURCE: {
      bool on = false;
      if (proto::parseMicSource(args, len, on)) {
        audio::micSource(on);
        usblink::logf("mic source %s", on ? "test fifo" : "mic");
      } else {
        usblink::logf("bad MIC_SOURCE");
      }
      break;
    }
    case proto::TEST_MIC_PCM:
      if (len < 2 || len > 1000 || (len & 1)) {
        usblink::logf("bad MIC_PCM of %u bytes", (unsigned)len);
      } else if (audio::micPcm(args, len) < len) {
        usblink::logf("mic fifo full: part of a MIC_PCM was dropped");
      }
      break;
    case proto::TEST_SNAP:
      post(K_SNAP, args, len);
      break;
    case proto::TEST_SELFTEST: {
      // The mbedtls adapter against the RFC 5869 and NIST vectors, on this chip. It reads and writes no pairing key.
      uint8_t failed = proto::selfTest(mbedtlsCrypto());
      if (failed == 0) usblink::logf("selftest ok: hkdf gcm-seal gcm-open gcm-tamper session");
      else usblink::logf("selftest FAILED, mask 0x%02x (1 hkdf, 2 gcm-seal, 4 gcm-open, 8 gcm-tamper, 16 session)", (unsigned)failed);
      break;
    }
    default:
      usblink::logf("test %u is not handled", op);
  }
}

// Link RX task.
void onHello() {
  audio::onHello();
  scriptReset.store(true);
}

// UI loop: how loud the voice and the S3's own sounds are, less so at night when they asked for that.
bool night = false;
void applyVolumes() {
  const ui::Settings& s = machine.settings();
  g_status.volume = ui::speakerVolume(night ? ui::nightly(s) : s);
  g_status.chimeVolume = s.sounds == 0 ? 0 : night ? 50 : s.sounds == 1 ? 90 : 210;
}

// UI loop: the settings as they are now, put to work.
void applySettings(bool keep) {
  const ui::Settings& s = machine.settings();
  ui::setLang(s.lang);
  screen::turn(s.flip);
  applyVolumes();
  g_status.tune = s.tune;
  deviceDue = true;
  if (keep && !settings_nvs::save(s)) usblink::logf("the settings could not be stored");
}

void changeSetting(uint8_t op, uint8_t arg) {
  if (op == proto::CMD_TIMER) {
    machine.setTimer(arg, millis());
    return;
  }
  if (op == proto::CMD_OPEN) return machine.openFromPc(arg == 1, millis());
  if (op == proto::CMD_STOPWATCH) return machine.setStopwatch(arg, millis());
  if (op == proto::CMD_ASK_LEFT) return machine.setAskLeft(arg * proto::ASK_LEFT_UNIT_MS, millis());
  if (op == proto::CMD_PROGRESS) return machine.setProgress(arg);
  ui::Settings s = machine.settings();
  if (op == proto::CMD_SET_LANG) {
    if (langUnsent || arg > ui::LANG_EN || s.lang == arg) return;
    s.lang = arg;
  } else if (op == proto::CMD_SETTING) {
    if (!ui::setByNumber(s, arg >> 4, arg & 15)) return;
  } else if (arg == 1) {
    if (s.volume + 1 < ui::LEVELS) s.volume++;
  } else if (s.volume > 0) {
    s.volume--;
  }
  machine.setSettings(s);
  applySettings(true);
}

// UI loop.
void handle(const Msg& m, uint32_t now) {
  switch (m.kind) {
    case K_UI: {
      proto::UiView v;
      if (proto::parseUi(m.data, m.len, v)) machine.onUi(v, now);
      else usblink::logf("bad UI frame");
      break;
    }
    case K_APPROVAL: {
      proto::ApprovalReq r;
      if (proto::parseApprovalReq(m.data, m.len, r)) {
        if (!machine.approvalOpen() || machine.approvalId() != r.id) audio::chime(r.risky ? audio::CHIME_ERROR : audio::CHIME_ASK);
        machine.onApprovalReq(r, now);
        dimmer.touch(now);  // a locked screen does not change when one comes
      } else usblink::logf("bad APPROVAL_REQ frame");
      break;
    }
    case K_KEYS: {
      proto::KeyStep steps[proto::KEY_STEPS_MAX];
      size_t n = 0;
      if (proto::parseKeys(m.data, m.len, steps, proto::KEY_STEPS_MAX, n)) {
        keyScript.load(steps, n, now);
        usblink::logf("key script of %u steps", (unsigned)n);
      } else {
        usblink::logf("bad KEYS");
      }
      break;
    }
    case K_PAIR:
      if (m.len == 9) machine.onPairRequest(m.data[0], now, (const char*)m.data + 1);
      audio::chime(audio::CHIME_ASK);
      break;
    case K_MENU: {
      static proto::MenuMsg menu;
      if (proto::parseMenu(m.data, m.len, menu)) machine.onMenu(menu, now);
      else usblink::logf("bad MENU frame");
      break;
    }
    case K_CODE: {
      proto::Text title, text;
      if (proto::parseCode(m.data, m.len, title, text)) machine.onCode(title, text, now);
      else usblink::logf("bad CODE frame");
      break;
    }
    case K_ALARMS: {
      static proto::AlarmsMsg msg;
      if (proto::parseAlarms(m.data, m.len, msg)) alarms.set(msg);
      else usblink::logf("bad ALARMS frame");
      break;
    }
    case K_TIME: {
      proto::TimeMsg t;
      if (!proto::parseTime(m.data, m.len, t)) break;
      wallClock.set(t.unixSec, t.offsetMin, now);
      break;
    }
    case K_SET:
      if (m.len == 2) changeSetting(m.data[0], m.data[1]);
      break;
    case K_UNLOCK:
      machine.unlock();
      dimmer.touch(now);
      break;
    case K_SNAP:
      if (!screen::snapStart()) usblink::logf("snap: there is no canvas");
      break;
  }
}

// UI loop. Every action is logged, so a run of the keys can be read back from the LOG frames.
void carryOut(const ui::Action& a) {
  uint8_t p[16];
  size_t n;
  switch (a.act) {
    case ui::Act::PrepareTalk:
      usblink::logf("act prepare");
      audio::prepareTalk();
      break;
    case ui::Act::CommitTalk:
      usblink::logf("act commit reason=%u", a.arg);
      audio::commitTalk(a.arg == 1, a.arg == 2);
      break;
    case ui::Act::EndTalk:
      usblink::logf("act end");
      audio::endTalk();
      break;
    case ui::Act::StopAudio:
      usblink::logf("act stop audio");
      audio::requestStop();
      break;
    case ui::Act::SendMenu:
      usblink::logf("act menu id=%u kind=%u index=%u", a.id, a.arg, a.arg2);
      n = proto::buildMenuRes(a.id, a.arg, a.arg2, p, sizeof p);
      if (n) usblink::send(proto::T_MENU_RES, 0, p, (uint16_t)n);
      break;
    case ui::Act::SettingsChanged:
      usblink::logf("act setting %u", a.arg);
      applySettings(true);
      if ((ui::Row)a.arg == ui::Row::Language && !usblink::online()) langUnsent = true;
      if ((ui::Row)a.arg == ui::Row::Volume || (ui::Row)a.arg == ui::Row::Sounds || (ui::Row)a.arg == ui::Row::Tune) audio::chime(audio::CHIME_DONE);
      break;
    case ui::Act::Ring:
      dimmer.touch(millis());
      audio::chime(audio::CHIME_ASK, true);
      break;
    case ui::Act::SendButton:
      usblink::logf("act button %u", a.arg);
      n = proto::buildButton(a.arg, p, sizeof p);
      if (n) usblink::send(proto::T_BUTTON, 0, p, (uint16_t)n);
      break;
    case ui::Act::SendApproval:
      usblink::logf("act approval id=%u allow=%u reason=%u", a.id, a.arg, a.arg2);
      n = proto::buildApprovalRes(a.id, a.arg != 0, a.arg2 != 0, p, sizeof p);
      if (n) usblink::send(proto::T_APPROVAL_RES, 0, p, (uint16_t)n);
      break;
    case ui::Act::PairAnswer:
      usblink::logf("act pair answer %u", a.arg);
      usblink::pairAnswer(a.arg != 0);
      break;
    case ui::Act::BootApp0:
      usblink::logf("act boot app0");
      bootApp0();
      break;
  }
}

// One chunk of a snapshot per turn of the loop: 68 chunks in under a second. A chunk can still be lost on the way (gate H: about
// one snapshot in twenty, one frame in a thousand reaching the bridge damaged, at half the rate as often as at full speed, with the
// TX ring not full): the bridge asks again.
void sendSnapChunk() {
  static uint8_t buf[proto::MAX_PAYLOAD];
  size_t len = 0;
  if (screen::snapNext(buf, sizeof buf, len)) usblink::send(proto::T_TEST, 0, buf, (uint16_t)len);
}

// UI loop: how the S3 is, for the page on the PC. After a HELLO, after a change, and every 30 s.
void sendDevice(uint8_t battery, bool charging, uint32_t now) {
  static uint32_t last = 0;
  if (!usblink::online() || (!deviceDue && now - last < 30000)) return;
  last = now;
  deviceDue = false;
  const ui::Settings& s = machine.settings();
  proto::Device d = {battery, (uint8_t)((charging ? proto::DEV_CHARGING : 0) | (usblink::transport() == proto::TR_USB ? proto::DEV_USB : 0)),
                     (int8_t)netlink::rssi(), s.volume, s.lang, now, ESP.getFreeHeap(), g_status.notes.load(),
                     g_status.notes.load() ? (now - g_status.noteAt.load()) / 1000 : 0, {}};
  for (uint8_t i = 0; i < sizeof d.settings; i++) d.settings[i] = (uint8_t)(ui::byNumber(s, 2 * i + 1) | ui::byNumber(s, 2 * i + 2) << 4);
  uint8_t p[25];
  size_t n = proto::buildDevice(d, p, sizeof p);
  if (n) usblink::send(proto::T_DEVICE, 0, p, (uint16_t)n);
}

// "15:05", or "3:05 pm" with the 12-hour clock.
const char* clockText(const ui::Moment& m, char (&out)[16]) {
  unsigned h = (m.hour + 11) % 12 + 1;
  const char* half = ui::tr(m.hour < 12 ? ui::S::Morning : ui::S::Afternoon);
  if (!machine.settings().hour12) snprintf(out, sizeof out, "%02u:%02u", (unsigned)m.hour, (unsigned)m.minute);
  else if (ui::lang() == ui::LANG_EN) snprintf(out, sizeof out, "%u:%02u %s", h, (unsigned)m.minute, half);
  else snprintf(out, sizeof out, "%s%u:%02u", half, h, (unsigned)m.minute);
  return out;
}

// The lines of the status pages.
void infoLines(uint8_t page, uint8_t battery, bool charging, uint32_t now, screen::Extras& x) {
  using ui::S;
  using ui::tr;
  const size_t cap = sizeof x.info[0];
  if (page == 0) {
    snprintf(x.info[0], cap, "%s: %u%% %s", tr(S::Battery), (unsigned)battery, charging ? tr(S::Charging) : "");
    char up[32];
    snprintf(up, sizeof up, tr(S::Hour), (unsigned)(now / 3600000), (unsigned)(now / 60000 % 60));
    snprintf(x.info[1], cap, "%s: %s", tr(S::Uptime), up);
    snprintf(x.info[2], cap, "%s: %u KB", tr(S::Memory), (unsigned)(ESP.getFreeHeap() / 1024));
    snprintf(x.info[3], cap, "%s: walkie %s", tr(S::Firmware), WALKIE_VERSION);
  } else if (page == 1) {
    uint8_t t = usblink::online() ? usblink::transport() : (uint8_t)proto::TR_NONE;
    snprintf(x.info[0], cap, "%s: %s", tr(S::Way), tr(t == proto::TR_USB ? S::WayUsb : t == proto::TR_WSS ? S::WayRelay : S::WayNone));
    snprintf(x.info[1], cap, "%s", tr(usblink::paired() ? S::Sealed : S::Plain));
    bool wanted = netlink::wanted();
    if (netlink::wifiUp()) snprintf(x.info[2], cap, "%s: %s %d dBm", tr(S::Wifi), tr(S::Up), netlink::rssi() / 5 * 5);
    else snprintf(x.info[2], cap, "%s: %s", tr(S::Wifi), tr(wanted ? S::Down : S::NotSet));
    snprintf(x.info[3], cap, "%s: %s", tr(S::Relay), tr(!wanted ? S::NotSet : netlink::relayUp() ? S::Up : S::Down));
    snprintf(x.info[4], cap, "%s: %u", tr(S::Lost), (unsigned)g_status.rxBad.load());
  } else if (page == 2) {
    for (uint8_t i = 0; i < screen::INFO_LINES; i++) {
      uint32_t at = 0;
      const char* text = alarms.next(i, at);
      if (!text) {
        if (!i) snprintf(x.info[0], cap, "%s", tr(S::NothingNext));
        break;
      }
      ui::Moment m = wallClock.at(at), today = wallClock.read(now);
      char clockOf[16];
      if (m.day == today.day && m.month == today.month) snprintf(x.info[i], cap, "%s %s", clockText(m, clockOf), text);
      else snprintf(x.info[i], cap, "%u-%u %s %.*s", (unsigned)m.month, (unsigned)m.day, clockText(m, clockOf), (int)ui::ALARM_TEXT_CAP - 1, text);
    }
  } else {
    const char* s = tr(S::KeysHelp);
    for (uint8_t i = 0; i < screen::INFO_LINES && *s; i++) {
      const char* end = strchr(s, '\n');
      size_t n = end ? (size_t)(end - s) : strlen(s);
      snprintf(x.info[i], cap, "%.*s", (int)n, s);
      s += n + (end ? 1 : 0);
    }
  }
}

// The backlight and the wrist: dim, then dark, when nothing happens; lit by a key, a new screen, a reply, or turning the S3 up.
// Returns whether the screen was dark when a key went down, in which case the side key only wakes it.
// With little battery left and no charger it goes dark sooner and is lit less, whatever the settings say.
bool saving = false;
bool light(uint32_t now, bool keyDown, bool changed, bool playing, bool charging) {
  static uint32_t lastTilt = 0;
  static bool dark = false;
  const ui::Settings& s = machine.settings();
  bool wasDark = dark;
  if (keyDown || changed || playing) dimmer.touch(now);
  if ((s.raise || s.faceDown) && now - lastTilt >= 100) {
    lastTilt = now;
    float ax, ay, az;
    if (M5.Imu.getAccel(&ax, &ay, &az)) {
      if (s.flip) ax = -ax, ay = -ay;  // the wearer sees it the other way round
      if (raise.update(now, ax, ay, az) && s.raise) dimmer.touch(now);
      if (faceDown.update(now, az) && s.faceDown) machine.hush(now);
    }
  }
  ui::Screen on = machine.screen();
  bool keep = on == ui::Screen::Approval || on == ui::Screen::PairConfirm || on == ui::Screen::Listening || on == ui::Screen::Code || (machine.locked() && machine.approvalOpen());
  ui::Dimmer::Light l = dimmer.light(now, saving ? ui::savingSleepMs(s) : ui::sleepMs(s), keep);
  dark = l == ui::Dimmer::Dark;
  if (dark && !wasDark) machine.leaveLists();
  if (dark != wasDark) machine.setDark(dark, now);
  // On charge the clock can stay, faintly. It counts as dark all the same: a key only wakes it, and it locks.
  bool docked = s.dock && charging && (on == ui::Screen::Idle || on == ui::Screen::Offline || on == ui::Screen::Locked);
  screen::light(dark ? (docked ? 6 : 0) : l == ui::Dimmer::Dim ? 15 : night ? ui::screenLevel(ui::nightly(s)) : saving ? ui::savingLevel(s) : ui::screenLevel(s));
  return wasDark && keyDown;
}
}  // namespace

void setup() {
  auto cfg = M5.config();
  cfg.output_power = false;  // the StickS3 does not charge with the PM1 boost on
  M5.begin(cfg);
  esp_ota_mark_app_valid_cancel_rollback();
  M5.Display.setRotation(3);
  bool screenOk = screen::begin();
  machine.setSettings(settings_nvs::load());
  machine.lockAtStart();
  if (settings_nvs::firstStart()) machine.showKeys(millis());
  applySettings(false);
  screen::light(ui::screenLevel(machine.settings()));
  bool audioOk = audio::begin();
  inbox = xQueueCreate(4, sizeof(Msg));
  usblink::Handlers h = {};
  h.onHello = onHello;
  h.onAudioDown = audio::onAudioDown;
  h.onCommand = command;
  h.onTest = test;
  h.onUi = onUiFrame;
  h.onApprovalReq = onApprovalFrame;
  h.onPairRequest = onPairRequest;
  h.onMenu = onMenuFrame;
  h.onUnlock = onUnlock;
  h.onCode = onCodeFrame;
  h.onAlarms = onAlarmsFrame;
  h.onTime = onTime;
  h.creditTotal = audio::creditTotal;
  h.idle = audio::rxIdle;
  h.ringBytes = audioOk ? audio::RING_BYTES : 0;
  netconf::begin();  // before the link: a NET frame may be the first thing it hears
  usblink::begin(h);
  netlink::begin();  // after the link: it reports through it, and hands it what the relay sends
  if (!audioOk) usblink::logf("no PSRAM for the playback ring: replies cannot play");
  if (!screenOk) usblink::logf("no memory for the screen canvas: nothing will be drawn");
}

void loop() {
  static uint32_t lastBattery = 0;
  static uint8_t battery = 0;
  static bool charging = false, wasOnline = false, wakeOnly = false, keyWas = false, lowSaid = false;
  static ui::Screen shown = ui::Screen::Offline;
  M5.update();
  uint32_t now = millis();

  static Msg m;
  while (inbox && xQueueReceive(inbox, &m, 0) == pdTRUE) handle(m, now);

  if (scriptReset.exchange(false)) keyScript.load(nullptr, 0, now);
  uint8_t scripted = keyScript.mask(now);
  bool front = M5.BtnA.isPressed() || (scripted & proto::KEY_FRONT);
  bool side = M5.BtnB.isPressed() || (scripted & proto::KEY_SIDE);
  machine.tick(now, usblink::online(), audio::replyBusy());
  ui::Events ev = gesture.update(now, front, side);
  bool key = front || side;
  if (light(now, key && !keyWas, false, g_status.playing.load(), charging)) wakeOnly = true;
  keyWas = key;
  for (uint8_t i = 0; i < ev.n; i++) {
    bool sideKey = ev.ev[i] == ui::Ev::SideShort || ev.ev[i] == ui::Ev::SideHold;
    if (!(wakeOnly && (sideKey || machine.locked()))) machine.onGesture(ev.ev[i], now);
  }
  if (!key) wakeOnly = false;
  ui::Action a;
  while (machine.next(a)) carryOut(a);

  ui::Screen s = machine.screen();
  if (s != shown) {
    shown = s;
    usblink::logf("screen %s", ui::screenName(s));
    light(now, false, true, false, charging);
  }
  if (battery == 0 || now - lastBattery >= 5000) {
    lastBattery = now;
    int level = M5.Power.getBatteryLevel();
    battery = (uint8_t)(level < 0 ? 0 : level > 100 ? 100 : level);
    bool nowCharging = M5.Power.isCharging() == m5::Power_Class::is_charging;
    if (nowCharging != charging) deviceDue = true;
    charging = nowCharging;
    saving = battery > 0 && battery <= 15 && !charging;
    if (battery > 15 || charging) lowSaid = false;
    else if (battery > 0 && battery <= 10 && !lowSaid) {
      lowSaid = true;
      audio::chime(audio::CHIME_LOW);
    }
  }
  static uint8_t reason = 0xff;
  proto::LinkView link = {usblink::online(), netlink::wanted(), netlink::wifiUp(), netlink::relayUp()};
  if (proto::offlineReason(link) != reason) {
    reason = proto::offlineReason(link);
    usblink::logf("link %s", ui::offlineName(reason));
  }
  static uint8_t carrier = proto::TR_USB;
  if (usblink::transport() != carrier) {  // a HELLO on the other transport, or the relay gone: gate M watches for these
    carrier = usblink::transport();
    usblink::logf("transport %s", carrier == proto::TR_USB ? "usb" : carrier == proto::TR_WSS ? "relay" : "none");
  }
  static uint32_t lastHealth = 0;
  if (now - lastHealth >= 300000) {  // every 5 min: what gate N reads an hour of standby from
    lastHealth = now;
    proto::Health h = {battery, ESP.getFreeHeap(), ESP.getMinFreeHeap(),
                       (uint32_t)heap_caps_get_largest_free_block(MALLOC_CAP_INTERNAL | MALLOC_CAP_8BIT), netlink::rssi(),
                       ui::offlineName(reason)};
    char line[128];
    if (proto::healthLine(h, line, sizeof line)) usblink::logf("%s", line);
  }
  if (link.online != wasOnline) {
    wasOnline = link.online;
    deviceDue = true;
    if (wasOnline && langUnsent) {
      langUnsent = false;
      carryOut({ui::Act::SendButton, (uint8_t)(ui::lang() == ui::LANG_EN ? proto::BTN_LANG_EN : proto::BTN_LANG_ZH), 0, 0});
    }
  }
  sendDevice(battery, charging, now);
  char timeText[8] = "", dateText[24] = "";
  if (wallClock.known()) {
    if (const char* text = alarms.due(wallClock.unix(now), usblink::online())) {
      machine.onAlarm(text, now);
      dimmer.touch(now);
    }
    ui::Moment t = wallClock.read(now);
    bool half = machine.settings().hour12;
    if (ui::atNight(machine.settings(), t.hour) != night) {
      night = !night;
      applyVolumes();
    }
    snprintf(timeText, sizeof timeText, "%u:%02u", (unsigned)(half ? (t.hour + 11) % 12 + 1 : t.hour), (unsigned)t.minute);
    snprintf(dateText, sizeof dateText, "%u-%u %s%s%s", (unsigned)t.month, (unsigned)t.day, ui::weekday(t.weekday), half ? " " : "", half ? ui::tr(t.hour < 12 ? ui::S::Morning : ui::S::Afternoon) : "");
  }
  static ui::View view;
  static screen::Extras x;
  view = machine.view(now);
  memset(&x, 0, sizeof x);
  x.battery = battery;
  x.charging = charging;
  x.ink = machine.settings().ink;
  x.micLevel = g_status.micLevel.load();
  x.playing = g_status.playing.load();
  static char hint[64];
  uint8_t notes = g_status.notes.load();
  if (notes) {
    snprintf(hint, sizeof hint, ui::tr(ui::S::NotesKept), (unsigned)notes);
    x.offline = hint;
  } else x.offline = ui::offlineHint(link);
  static uint8_t notesTold = 0;
  if (notes != notesTold) {
    notesTold = notes;
    deviceDue = true;
  }
  x.noteLeft = g_status.noteLeft.load();
  x.time = timeText;
  x.date = dateText;
  static char next[64];
  next[0] = 0;
  if (view.face == 3 && (view.screen == ui::Screen::Idle || view.screen == ui::Screen::Offline)) {
    uint32_t at = 0;
    const char* text = alarms.next(0, at);
    if (text) {
      ui::Moment m = wallClock.at(at), today = wallClock.read(now);
      if (m.day == today.day && m.month == today.month) {
        char clockOf[16];
        snprintf(next, sizeof next, "%s %s", clockText(m, clockOf), text);
      }
    }
  }
  x.next = next;
  if (view.screen == ui::Screen::Info) infoLines(view.infoPage, battery, charging, now, x);
  screen::draw(view, x);
  sendSnapChunk();
  delay(10);
}
