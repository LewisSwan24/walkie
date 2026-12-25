// messages.h: payloads the S3 builds and parses (protocol/frames.md). Integers are little endian.
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace proto {
const uint8_t PROTO_VERSION = 2;  // what the S3 says in HELLO; the PC's HELLO is still proto 1
enum : uint8_t { HELLO_PAIRED = 1, HELLO_ADPCM = 2, HELLO_RELIABLE = 4, HELLO_MENU = 8 };  // the flags byte of a proto 2 HELLO
enum : uint8_t { PAIR_SET = 1, PAIR_FORGET = 2, PAIR_OK = 3, PAIR_DENIED = 4 };
// NET (protocol/frames.md, "Network settings (plan 6)"): requests from the PC, replies from the S3.
enum : uint8_t { NET_WIFI_ADD = 1, NET_WIFI_REMOVE = 2, NET_WIFI_LIST = 3, NET_RELAY_SET = 4, NET_RELAY_CLEAR = 5, NET_WIPE = 6, NET_UNLOCK = 7, NET_OK = 0x80, NET_ERR = 0x81, NET_LIST = 0x82 };
enum : uint8_t { NETERR_BAD = 1, NETERR_FULL = 2, NETERR_UNKNOWN = 3, NETERR_STORE = 4 };
const size_t NET_SSID_MAX = 32, NET_PASS_MAX = 63, NET_HOST_MAX = 63, NET_NETWORKS_MAX = 4;
enum : uint8_t { CMD_SET_VOLUME = 1, CMD_SET_MIC_GAIN = 2, CMD_STOP_AUDIO = 3, CMD_BOOT_APP0 = 4, CMD_REBOOT = 5, CMD_SET_CODEC = 6, CMD_SET_LANG = 7, CMD_CHIME = 8, CMD_VOLUME_STEP = 9, CMD_NOTE_SEND = 10, CMD_NOTE_DROP = 11, CMD_QUIET = 12, CMD_TIMER = 13, CMD_SETTING = 14, CMD_ASK_LEFT = 15, CMD_PROGRESS = 16, CMD_STOPWATCH = 17, CMD_OPEN = 18 };
const uint32_t ASK_LEFT_UNIT_MS = 3000;  // of CMD_ASK_LEFT
enum : uint8_t { TEST_UP_PATTERN = 1, TEST_KEYS = 2, TEST_MIC_SOURCE = 3, TEST_MIC_PCM = 4, TEST_SNAP = 5, TEST_SELFTEST = 6 };
enum : uint8_t { UI_IDLE = 0, UI_TRANSCRIBING = 1, UI_CONFIRM = 2, UI_WORKING = 3, UI_REPLY = 4, UI_ERROR = 5 };
enum : uint8_t { BTN_CANCEL = 1, BTN_STOP = 2, BTN_DISMISS = 3, BTN_SWITCHING = 4, BTN_MENU = 5, BTN_LANG_ZH = 6, BTN_LANG_EN = 7, BTN_REPEAT = 8, BTN_REPLIES = 9, BTN_SHORTCUT = 10 };
enum : uint8_t { MENU_PICK = 1, MENU_BACK = 2, MENU_CLOSED = 3 };             // MENU_RES: what the keys did
enum : uint8_t { MI_SETTINGS = 1, MI_INFO = 2, MI_MARK = 4, MI_TEXT = 8 };  // a MENU item: opens the S3's own settings or status screens; has a dot; is a line to read above the rows
const size_t MENU_ITEMS_MAX = 24;
enum : uint8_t { KEY_FRONT = 1, KEY_SIDE = 2 };  // the bits of a TEST KEYS mask
const size_t KEY_STEPS_MAX = 16;
enum : uint8_t { PLAYED_FINISHED = 0, PLAYED_STOPPED = 1 };

struct Played {
  uint32_t bytes;
  uint32_t crc32;
  uint32_t underruns;
  uint32_t maxFill;
  uint8_t reason;
};
struct Command {
  uint8_t op;
  uint8_t arg;  // 0 for ops without one
};
struct TestOp {
  uint8_t op;
  const uint8_t* args;  // into the payload, valid only while the frame is
  size_t len;
};
struct KeyStep {
  uint16_t delayMs;  // after the step before it (the first: after the frame arrived)
  uint8_t mask;      // the keys held from then on
};
// UTF-8 text inside a payload. Not terminated, and not checked: whoever draws it must cope with bad bytes.
struct Text {
  const uint8_t* p;
  size_t n;
};
struct UiView {
  uint8_t state;
  Text project, text;
  bool hasElapsed;
  uint32_t elapsedMs;
  Text note;  // a line under the clock on Idle, or beside the project's name
  uint8_t colour;  // of the project's title line; 0 is the usual one
  bool keep;  // an answer of Claude's: worth keeping for when the PC is away
};
// A list to choose from, sent by the PC. No items: close the list on the screen.
struct MenuItem {
  uint8_t flags;  // MI_*
  Text label, detail;
};
struct MenuMsg {
  uint16_t id;
  uint8_t selected;
  Text title;
  MenuItem items[MENU_ITEMS_MAX];
  uint8_t count;
};
struct TimeMsg {
  uint32_t unixSec;
  int16_t offsetMin;  // of the PC's local time from UTC
};
struct PairMsg {
  uint8_t op;           // PAIR_SET or PAIR_FORGET
  const uint8_t* key;   // SET: the 32 key bytes, inside the payload; FORGET: null
};
struct NetMsg {
  uint8_t op;
  Text ssid, pass, host;  // only the ones the op carries are set; the others are empty
};
struct ApprovalReq {
  uint16_t id;
  bool risky;  // two presses of the front key
  Text tool, preview;
};

// Builders write the payload to out and return its length, or 0 when cap is too small.
// nonce: the one from the PC's HELLO being answered, or 0 for the HELLO sent at boot. nonceS: this S3's half of the session keys
// (0 at boot, when there is no session). flags: HELLO_PAIRED, HELLO_ADPCM.
size_t buildHello(uint16_t upRate, uint16_t downRate, uint32_t ringBytes, uint32_t uptimeMs, uint32_t nonce, uint32_t nonceS,
                  uint8_t flags, const char* version, uint8_t* out, size_t cap);
// op: PAIR_OK or PAIR_DENIED; answered: the PC's op it answers.
size_t buildPairReply(uint8_t op, uint8_t answered, uint8_t* out, size_t cap);
// NET replies. OK and ERR say which op they answer; LIST holds the SSIDs (never a password) and the relay host, empty when none is set.
size_t buildNetOk(uint8_t answered, uint8_t* out, size_t cap);
size_t buildNetErr(uint8_t answered, uint8_t reason, uint8_t* out, size_t cap);
size_t buildNetList(const Text* ssids, size_t count, Text host, uint8_t* out, size_t cap);
// creditTotal, and total: all the credit granted since the HELLO (credit.h). A bridge from before them reads what comes before.
size_t buildPong(uint32_t token, uint32_t uptimeMs, uint32_t badChunks, uint32_t seqGaps, uint32_t creditTotal, uint8_t* out, size_t cap);
size_t buildCredit(uint32_t bytes, uint32_t total, uint8_t* out, size_t cap);
// seq and flags of the AUDIO_UP frame that ended a take.
size_t buildTakeEnd(uint16_t seq, uint8_t flags, uint8_t* out, size_t cap);
size_t buildPlayed(const Played& p, uint8_t* out, size_t cap);
size_t buildButton(uint8_t event, uint8_t* out, size_t cap);
// DEVICE: how the S3 is, for the page on the PC. flags: DEV_CHARGING, DEV_USB. rssi is 0 without Wi-Fi.
enum : uint8_t { DEV_CHARGING = 1, DEV_USB = 2 };
struct Device {
  uint8_t battery, flags;
  int8_t rssi;
  uint8_t volume, lang;
  uint32_t uptimeMs, freeHeap;
  uint8_t notes;        // recorded while no PC was there
  uint32_t noteAgeSec;  // of the oldest
  uint8_t settings[7];  // two settings to a byte, the lower-numbered one in the low half (ui/settings.h, setByNumber)
};
size_t buildDevice(const Device& d, uint8_t* out, size_t cap);
// ALARMS: the reminders that are due next. False when a field runs past the end or there are too many.
const uint8_t ALARMS_MAX = 8;
struct AlarmsMsg {
  uint8_t count;
  struct { uint32_t unixSec; Text text; } items[ALARMS_MAX];
};
bool parseAlarms(const uint8_t* p, size_t n, AlarmsMsg& m);
// kind: MENU_*; index counts for MENU_PICK.
size_t buildMenuRes(uint16_t id, uint8_t kind, uint8_t index, uint8_t* out, size_t cap);
size_t buildApprovalRes(uint16_t id, bool allow, bool reasonFollows, uint8_t* out, size_t cap);
// One slice of the screen for TEST SNAP: RGB565 little endian, pixelBytes of them.
size_t buildSnapChunk(uint16_t index, uint16_t count, uint16_t width, uint16_t height, const uint8_t* pixels,
                      size_t pixelBytes, uint8_t* out, size_t cap);

// Parsers return false when the payload is too short for its op: SET_VOLUME and SET_MIC_GAIN need their
// argument byte; every other CMD op needs only the op byte.
bool parseHello(const uint8_t* p, size_t n, uint32_t& nonce);  // a HELLO from the PC
bool parsePing(const uint8_t* p, size_t n, uint32_t& token);
// A PAIR request from the PC: SET with exactly 32 key bytes, or FORGET with nothing after the op. False for anything else.
bool parsePair(const uint8_t* p, size_t n, PairMsg& m);
// A NET request from the PC, exactly as the op lays it out: SSID 1 to 32 bytes, password none or 8 to 63, host 1 to 63 of letters,
// digits, dots and hyphens (a host goes into an HTTP request line). False for anything else.
bool parseNet(const uint8_t* p, size_t n, NetMsg& m);
bool parseCmd(const uint8_t* p, size_t n, Command& c);
bool parseTest(const uint8_t* p, size_t n, TestOp& t);  // splits the op from its arguments; each op's own parser checks them
bool parseUpPattern(const uint8_t* args, size_t n, uint16_t& frames);
bool parseMicSource(const uint8_t* args, size_t n, bool& on);
// A key script: out holds up to cap steps, count is how many. False unless the length is exactly what the script announces.
bool parseKeys(const uint8_t* args, size_t n, KeyStep* out, size_t cap, size_t& count);
// UI and APPROVAL_REQ: false when a field runs past the end of the payload. A tag this version does not know is skipped.
bool parseUi(const uint8_t* p, size_t n, UiView& v);
bool parseApprovalReq(const uint8_t* p, size_t n, ApprovalReq& r);
// MENU: false when a field runs past the end or there are more than MENU_ITEMS_MAX items. A selected item beyond the last counts as the first.
bool parseMenu(const uint8_t* p, size_t n, MenuMsg& m);
// CODE: a title, then a text for a phone's camera, drawn as a QR code.
bool parseCode(const uint8_t* p, size_t n, Text& title, Text& text);
bool parseTime(const uint8_t* p, size_t n, TimeMsg& t);
}  // namespace proto
