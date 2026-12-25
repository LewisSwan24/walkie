// machine.h: what is on the screen and what the keys do about it (spec 6.2 and 6.3). Pure logic, compiled on the PC by
// firmware/host. It owns no hardware: gestures, frames from the PC and the clock go in; actions for the main loop to carry
// out come out, and view() says what to draw.
//
// Six screens come from the PC as UI frames (Idle to Error). The rest are the device's own and sit above them:
//   Locked > PairConfirm > SwitchConfirm > Listening > Approval > the S3's settings and status > Offline > the PC's list > the PC's screen.
// SwitchConfirm is above Offline so that the device can be switched back to app0 when the bridge is not running. PairConfirm is
// above both: `walkie pair` runs with the bridge not pinging, and a request for a key must be answered on the device. Settings and
// status are the S3's own and open with the side key when there is no PC to send a list.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include "proto/messages.h"
#include "ui/gesture.h"
#include "ui/lock.h"
#include "ui/settings.h"
#include "ui/text.h"
#include "ui/timer.h"

namespace ui {

const uint8_t COLS = 30;                           // a 240-pixel line in cells (text.h)
const uint8_t BODY_LINES = 6;                      // lines of text under the header
const uint8_t BIG_COLS = 20;                       // the same with large letters (Settings::big), on REPLY only
const uint8_t BIG_LINES = 4;
const uint8_t APPROVAL_LINES = BODY_LINES - 1;     // the hint line takes one
const size_t MAX_LINES = 64;                       // lines kept of a text, however long it is
const uint8_t KEPT = 5;                             // answers to be read again without the PC
const size_t TEXT_CAP = 1024;                      // bytes kept of a text
const uint32_t SWITCH_TIMEOUT_MS = 10000;
const uint32_t PAIR_TIMEOUT_MS = 30000;  // no answer is no
const uint32_t LIST_TIMEOUT_MS = 60000;  // a list, the settings or the status nobody touches goes away
const uint32_t LIST_ANSWER_MS = 1500;    // no list from the PC this long after it was asked for: the S3's own settings instead
const uint32_t ANSWER_GUARD_MS = 600;    // a side press this soon after an approval covered a list was meant for the list
const uint32_t ARMED_MS = 5000;          // the second press for a risky call has to come this soon after the first
const uint32_t ARM_GAP_MS = 300;         // and not sooner than this: a bounce is not a yes
const uint8_t INFO_PAGES = 4;            // device, connection, reminders, keys
const size_t LABEL_CAP = 100, DETAIL_CAP = 28;

enum class Screen : uint8_t {
  Idle = proto::UI_IDLE,
  Transcribing = proto::UI_TRANSCRIBING,
  Confirm = proto::UI_CONFIRM,
  Working = proto::UI_WORKING,
  Reply = proto::UI_REPLY,
  Error = proto::UI_ERROR,
  Approval = 6,
  Listening = 7,
  SwitchConfirm = 8,
  Offline = 9,
  PairConfirm = 10,
  Menu = 11,  // the PC's list, or the S3's settings
  Info = 12,
  Code = 13,  // a QR code from the PC
  Locked = 14,  // waiting for the pattern, or learning one
};

// For logs: "idle", "approval" and so on.
const char* screenName(Screen s);

enum class Act : uint8_t {
  PrepareTalk,   // the front key went down: the mic may start filling its pre-roll
  CommitTalk,    // the hold reached 300 ms: the take is on; arg 1 when it is a spoken reason for a denial, 2 for a note while offline
  EndTalk,       // the take is over, or was never committed (then it is dropped without a word)
  StopAudio,     // cut the reply that is playing
  SendButton,    // arg: proto::BTN_*
  SendApproval,  // id; arg 1 allow; arg2 1 when the spoken reason follows
  BootApp0,      // restart into app0
  PairAnswer,    // arg 1 yes, 0 no (also when the time ran out): tell the link
  SendMenu,      // id; arg: proto::MENU_*, arg2: the item picked
  SettingsChanged,  // arg: the ui::Row; settings() has the new value
  Ring,             // the timer: time is up
};
struct Action {
  Act act;
  uint8_t arg;
  uint8_t arg2;
  uint16_t id;
};

struct MenuRow {
  char label[LABEL_CAP];
  char detail[DETAIL_CAP];
  bool selected, mark, text;
};

const uint8_t NO_BAR = 255;

struct View {
  Screen screen;
  const char* project;  // sanitized
  const char* tool;     // Approval
  const char* text;     // the body lines index into this
  Line lines[BODY_LINES];  // what to draw of the body
  uint8_t nLines;
  bool big;             // Reply: large letters, BIG_LINES of them
  bool more;            // the text goes on beyond what is shown (not on Reply, which pages)
  uint8_t page, pages;  // Reply: from 0
  uint8_t colour;       // of the title line with the project's name
  uint8_t kept, keptAt;  // Reply, read without the PC: how many answers there are (0 while there is a PC), and which this is
  bool hasElapsed;
  uint32_t elapsedMs;   // Working: as of this call, counted on from the PC's last figure
  bool switching;       // SwitchConfirm after the front key: the device is about to restart
  bool noteTake;        // Listening: no PC is there, so the take is kept
  bool risky, armed;    // Approval: it takes two presses of the front key; the first has been made
  uint8_t pairOp;       // PairConfirm: proto::PAIR_SET or PAIR_FORGET
  uint32_t pairLeftMs;  // PairConfirm: until it counts as no
  const char* pairCode; // PairConfirm: the number to compare with the PC's, empty when there is none
  const char* note;     // Idle: a line from the PC
  const char* title;    // Menu
  MenuRow rows[BODY_LINES];  // Menu: the rows around the selected one
  uint8_t nRows;
  uint8_t menuAt, menuCount;  // Menu: the selected row, from 0, and how many there are to choose from
  bool waiting;         // Menu: a choice went out and the PC has not answered yet
  uint32_t timerLeftMs; // 0: no timer runs
  bool watchOn, watchHeld;  // the stopwatch
  uint32_t watchS;
  bool timerUp;
  const char* alarm;    // Idle, Offline: a reminder to show in place of "time is up"; empty for none
  uint8_t infoPage;     // Info: 0 device, 1 connection, 2 keys
  const char* code;     // Code: the text of the QR code
  uint8_t face;         // Idle, Offline and Locked: Settings::face
  Lock::Mode lock;      // Locked
  uint8_t lockKeys;     // Locked: how many of the six there are
  bool lockWrong, lockAsks;  // Locked: the last pattern was not it; an approval waits behind it
  uint32_t lockWaitMs;  // Locked: until it takes a pattern again
  uint8_t bar;          // Approval: how much of the time to answer is left; Working: how much of Claude's list is done; the clock: how much of the timer is left. In 1/240, NO_BAR for none
};

class Machine {
 public:
  Machine();

  // Laid face down: what is being said ends, and so does the timer's ringing. Nothing is answered by it.
  void hush(uint32_t now);
  void onGesture(Ev ev, uint32_t now);
  void onUi(const proto::UiView& v, uint32_t now);
  void onApprovalReq(const proto::ApprovalReq& r, uint32_t now);
  // A PAIR request (proto::PAIR_SET or PAIR_FORGET) from the link: front key yes, side key no, 30 s is no. The same request again
  // changes nothing; another op replaces it and starts the 30 s over.
  // `code`: the number both ends show for the offered key (kept here), or null.
  void onPairRequest(uint8_t op, uint32_t now, const char* code = nullptr);
  // A list from the PC; one without items closes the list on the screen.
  void onMenu(const proto::MenuMsg& m, uint32_t now);
  void onCode(const proto::Text& title, const proto::Text& text, uint32_t now);
  // Every loop: whether pings still arrive, and whether a reply is playing.
  // The screen goes dark: a list, the settings and the status close, so that the key that wakes it acts on nothing unseen.
  void leaveLists();
  void tick(uint32_t now, bool linkUp, bool speakerBusy);
  // The screen has gone dark or been lit: LOCK_AFTER_MS later it locks, when that is switched on.
  void setDark(bool dark, uint32_t now) {
    dark_ = dark;
    darkAt_ = now;
  }
  // At the start: whoever holds it has to show that they know the pattern.
  void lockAtStart() {
    if (settings_.lock) lock_.shut();
  }
  bool locked() const { return lock_.mode() == Lock::Shut; }
  // From the paired PC, for a pattern that is forgotten: the lock opens and is off.
  void unlock();

  bool next(Action& a);  // the actions in the order they were decided; false when there are none
  Screen screen() const;
  View view(uint32_t now) const;
  void setTimer(uint8_t minutes, uint32_t now) { timer_.set(minutes, now); }  // 0 stops it
  // They named the row instead of pressing it. Nothing opens over a question, a lock or their voice.
  void openFromPc(bool status, uint32_t now);
  void setStopwatch(uint8_t to, uint32_t now) { watch_.set(to, now); }
  const Settings& settings() const { return settings_; }
  void setSettings(const Settings& s);
  // The approval on the screen counts as a no after this long. It is only shown: the PC keeps the time.
  void setAskLeft(uint32_t ms, uint32_t now) { askMs_ = approval_ ? ms : 0; askAt_ = now; }
  // How much of Claude's to-do list is done, in percent; anything above 100 is no list.
  void setProgress(uint8_t percent) { progress_ = percent; }
  // What the keys do, on the screen before anything else.
  void showKeys(uint32_t now) {
    infoFromSettings_ = false;
    openOwn(Own::Info, now);
    infoPage_ = INFO_PAGES - 1;
  }
  // A reminder is due and no PC is there to say so.
  void onAlarm(const char* text, uint32_t now);
  bool approvalOpen() const { return approval_; }
  uint16_t approvalId() const { return approvalId_; }

 private:
  enum class Talk : uint8_t { Off, Prepared, Live };
  enum class Own : uint8_t { None, Settings, Info };
  struct Item {
    uint8_t flags;
    char label[LABEL_CAP];
    char detail[DETAIL_CAP];
  };

  bool canTalk() const;
  void push(Act act, uint8_t arg = 0, uint8_t arg2 = 0, uint16_t id = 0);
  void answer(bool allow, bool reasonFollows);
  void answerPair(bool yes);
  void dropTalk();
  void clearBase();
  void closeMenu(uint8_t kind);  // tells the PC, when a list was open
  void pick(uint32_t now);
  void openOwn(Own own, uint32_t now);
  void openSettings(uint8_t at, uint32_t now);  // the first page, at a row of it

  Screen base_;
  bool offline_;
  Talk talk_;
  bool reasonTake_, noteTake_;
  uint16_t reasonId_;
  bool speakerBusy_;

  bool approval_;
  // Whether an approval can be read and answered: not while no PC is there to hear the answer. One that comes just before the link is up waits for it.
  bool asks() const { return approval_ && !offline_; }
  uint32_t askMs_ = 0, askAt_ = 0;
  uint8_t progress_ = NO_BAR;
  uint16_t approvalId_;
  bool frontSawApproval_;  // the approval was on the screen when the front key went down
  uint16_t frontApprovalId_;
  char tool_[72];
  char preview_[TEXT_CAP];
  Line previewLines_[MAX_LINES];
  size_t nPreview_;
  uint8_t previewPage_;
  uint32_t approvalAt_;
  bool risky_, armed_;     // it takes two presses; the first has been made
  uint32_t armedAt_;
  bool approvalOverList_;  // it came while a list was on the screen

  char project_[72];
  uint8_t colour_ = 0;
  char note_[96];
  char text_[TEXT_CAP];
  Line lines_[MAX_LINES];
  size_t nLines_;
  uint8_t page_;
  size_t textLen_ = 0;
  // The last answers stay here when the PC goes, to be read again without it. In RAM only: a restart forgets them.
  struct Kept {
    char text[TEXT_CAP];
    size_t len;
    char project[sizeof(project_)];
  };
  Kept kept_[KEPT];
  uint8_t keptN_ = 0, keptNext_ = 0;  // how many there are, and where the next one goes
  uint8_t keptAt_ = 0;                // which one is read: 0 is the newest
  bool readKept_ = false;
  const Kept& kept(uint8_t back) const { return kept_[(keptNext_ + KEPT * 2 - 1 - back) % KEPT]; }
  void keep();
  void readKept(uint8_t back);
  void layOut();
  uint8_t replyLines() const { return settings_.big ? BIG_LINES : BODY_LINES; }
  bool hasElapsed_;
  uint32_t elapsedMs_, elapsedAt_;

  bool switchOpen_, switching_;
  uint32_t switchDeadline_;

  bool pairOpen_;
  uint8_t pairOp_;
  uint32_t pairDeadline_;
  bool frontSawPair_;  // the request was on the screen when the front key went down
  char pairCode_[12];
  Screen frontOn_;     // the screen the front key went down on

  bool menuOpen_, menuWait_;
  uint16_t menuId_;
  uint8_t menuSel_, menuCount_, menuText_;  // menuText_: the rows at the top that are only to be read
  uint32_t menuTouched_;
  char menuTitle_[40];
  Item items_[proto::MENU_ITEMS_MAX];
  bool asked_;         // the PC was asked for a list
  uint32_t askedAt_;

  bool codeOpen_;
  uint32_t codeAt_;
  char code_[200];

  Own own_;
  bool infoFromSettings_;
  Page ownPage_;  // of the settings, and ownSel_ the row on it
  uint8_t ownSel_, infoPage_;
  uint32_t ownTouched_;
  Settings settings_;
  Timer timer_;
  Stopwatch watch_;
  Timer bell_;               // rings for alarm_
  char alarm_[52] = "";      // a reminder that came due with no PC there; it stays on the clock until a key is pressed
  Lock lock_;
  bool dark_ = false;
  uint32_t darkAt_ = 0;
  bool frontHushed_ = false;  // this press of the front key was for the timer

  Action queue_[16];
  size_t head_, count_;
};

}  // namespace ui
