#include "ui/machine.h"
#include <stdio.h>
#include <string.h>
#include "ui/strings.h"

namespace ui {
namespace {
// Counts of lines that fit in a view, however many the text has.
size_t atMost(size_t n, size_t cap) { return n < cap ? n : cap; }
}  // namespace

const char* screenName(Screen s) {
  switch (s) {
    case Screen::Idle: return "idle";
    case Screen::Transcribing: return "transcribing";
    case Screen::Confirm: return "confirm";
    case Screen::Working: return "working";
    case Screen::Reply: return "reply";
    case Screen::Error: return "error";
    case Screen::Approval: return "approval";
    case Screen::Listening: return "listening";
    case Screen::SwitchConfirm: return "switch-confirm";
    case Screen::Offline: return "offline";
    case Screen::PairConfirm: return "pair-confirm";
    case Screen::Menu: return "menu";
    case Screen::Info: return "info";
    case Screen::Code: return "code";
    case Screen::Locked: return "locked";
  }
  return "?";
}

Machine::Machine()
    : base_(Screen::Idle),
      offline_(true),
      talk_(Talk::Off),
      reasonTake_(false),
      noteTake_(false),
      reasonId_(0),
      speakerBusy_(false),
      approval_(false),
      approvalId_(0),
      frontSawApproval_(false),
      frontApprovalId_(0),
      nPreview_(0),
      previewPage_(0),
      approvalAt_(0),
      risky_(false),
      armed_(false),
      armedAt_(0),
      approvalOverList_(false),
      nLines_(0),
      page_(0),
      hasElapsed_(false),
      elapsedMs_(0),
      elapsedAt_(0),
      switchOpen_(false),
      switching_(false),
      switchDeadline_(0),
      pairOpen_(false),
      pairOp_(0),
      pairDeadline_(0),
      frontSawPair_(false),
      frontOn_(Screen::Idle),
      menuOpen_(false),
      menuWait_(false),
      menuId_(0),
      menuSel_(0),
      menuCount_(0),
      menuText_(0),
      menuTouched_(0),
      asked_(false),
      askedAt_(0),
      codeOpen_(false),
      codeAt_(0),
      own_(Own::None),
      infoFromSettings_(false),
      ownPage_(Page::Top),
      ownSel_(0),
      infoPage_(0),
      ownTouched_(0),
      settings_(defaultSettings()),
      head_(0),
      count_(0) {
  tool_[0] = preview_[0] = project_[0] = text_[0] = note_[0] = pairCode_[0] = menuTitle_[0] = code_[0] = 0;
}

void Machine::push(Act act, uint8_t arg, uint8_t arg2, uint16_t id) {
  const size_t cap = sizeof(queue_) / sizeof(queue_[0]);
  if (count_ == cap) return;  // the loop drains the queue every turn; a full one means it stopped, and the newest is lost
  queue_[(head_ + count_) % cap] = Action{act, arg, arg2, id};
  count_++;
}

bool Machine::next(Action& a) {
  if (count_ == 0) return false;
  a = queue_[head_];
  head_ = (head_ + 1) % (sizeof(queue_) / sizeof(queue_[0]));
  count_--;
  return true;
}

Screen Machine::screen() const {
  if (lock_.mode() != Lock::Open) return Screen::Locked;
  if (pairOpen_) return Screen::PairConfirm;
  if (switchOpen_) return Screen::SwitchConfirm;
  if (talk_ == Talk::Live) return Screen::Listening;
  if (asks()) return Screen::Approval;
  if (codeOpen_) return Screen::Code;
  if (own_ == Own::Settings) return Screen::Menu;
  if (own_ == Own::Info) return Screen::Info;
  if (offline_) return readKept_ ? Screen::Reply : Screen::Offline;
  if (menuOpen_) return Screen::Menu;
  return base_;
}

bool Machine::canTalk() const {
  if (switchOpen_ || pairOpen_) return false;
  if (offline_) return true;  // it is kept as a note until a PC is there
  if (approval_) return true;  // a front hold is the spoken reason
  return base_ == Screen::Idle || base_ == Screen::Working || base_ == Screen::Reply || base_ == Screen::Error;
}

void Machine::answer(bool allow, bool reasonFollows) {
  push(Act::SendApproval, allow ? 1 : 0, reasonFollows ? 1 : 0, approvalId_);
  approval_ = false;
}

void Machine::answerPair(bool yes) {
  push(Act::PairAnswer, yes ? 1 : 0);
  pairOpen_ = false;
}

void Machine::dropTalk() {
  if (talk_ != Talk::Off) push(Act::EndTalk);
  talk_ = Talk::Off;
}

void Machine::closeMenu(uint8_t kind) {
  if (menuOpen_) push(Act::SendMenu, kind, 0, menuId_);
  menuOpen_ = menuWait_ = false;
}

void Machine::leaveLists() {
  closeMenu(proto::MENU_CLOSED);
  own_ = Own::None;
  asked_ = codeOpen_ = false;
}

void Machine::openOwn(Own own, uint32_t now) {
  own_ = own;
  ownTouched_ = now;
  infoPage_ = 0;
  asked_ = false;
}

void Machine::openSettings(uint8_t at, uint32_t now) {
  ownPage_ = Page::Top;
  ownSel_ = at;
  openOwn(Own::Settings, now);
}

void Machine::openFromPc(bool status, uint32_t now) {
  if (lock_.mode() != Lock::Open || pairOpen_ || switchOpen_ || approval_ || codeOpen_ || talk_ != Talk::Off) return;
  if (status) {
    infoFromSettings_ = false;
    openOwn(Own::Info, now);
  } else {
    openSettings(1, now);
  }
}

// The front key on a list: the S3's own rows are carried out here, the PC's go to the PC.
void Machine::pick(uint32_t now) {
  if (own_ == Own::Settings) {
    ownTouched_ = now;
    Row row = rowAt(ownPage_, ownSel_);
    if (pageOf(row) != Page::Top) {
      ownPage_ = pageOf(row);
      ownSel_ = 0;
    } else if (row == Row::Status) {
      infoFromSettings_ = true;
      openOwn(Own::Info, now);
    } else if (row == Row::Timer) {
      timer_.next(now);
    } else if (row == Row::Stopwatch) {
      watch_.next(now);
    } else if (row == Row::Lock) {
      if (settings_.lock) {
        settings_.lock = 0;
        settings_.code = 0;
        push(Act::SettingsChanged, (uint8_t)row);
      } else {
        dropTalk();
        lock_.learn(now);
      }
    } else if (nextValue(settings_, row)) {
      if (row == Row::Big) layOut();
      push(Act::SettingsChanged, (uint8_t)row);
      if (row == Row::Language) push(Act::SendButton, settings_.lang == LANG_EN ? proto::BTN_LANG_EN : proto::BTN_LANG_ZH);
    }
    return;
  }
  if (menuWait_ || menuCount_ <= menuText_) return;
  menuTouched_ = now;
  const Item& item = items_[menuSel_];
  if (item.flags & proto::MI_SETTINGS) {
    openSettings(1, now);
  } else if (item.flags & proto::MI_INFO) {
    infoFromSettings_ = false;
    openOwn(Own::Info, now);
  } else {
    menuWait_ = true;
    push(Act::SendMenu, proto::MENU_PICK, menuSel_, menuId_);
  }
}

void Machine::keep() {
  if (keptN_ && !strcmp(kept(0).text, text_) && !strcmp(kept(0).project, project_)) return;  // the same screen sent again
  Kept& k = kept_[keptNext_];
  memcpy(k.text, text_, sizeof k.text);
  memcpy(k.project, project_, sizeof k.project);
  k.len = textLen_;
  keptNext_ = (uint8_t)((keptNext_ + 1) % KEPT);
  if (keptN_ < KEPT) keptN_++;
}

void Machine::readKept(uint8_t back) {
  if (back >= keptN_) return;
  const Kept& k = kept(back);
  memcpy(text_, k.text, sizeof text_);
  memcpy(project_, k.project, sizeof project_);
  textLen_ = k.len;
  keptAt_ = back;
  base_ = Screen::Reply;
  readKept_ = true;
  layOut();
}

void Machine::clearBase() {
  readKept_ = false;
  base_ = Screen::Idle;
  project_[0] = text_[0] = note_[0] = 0;
  colour_ = 0;
  nLines_ = 0;
  page_ = 0;
  hasElapsed_ = false;
}

void Machine::unlock() {
  lock_.open();
  if (!settings_.lock) return;
  settings_.lock = 0;
  settings_.code = 0;
  push(Act::SettingsChanged, (uint8_t)Row::Lock);
}

void Machine::hush(uint32_t now) {
  if (timer_.up(now)) timer_.hush();
  bell_.hush();
  if (speakerBusy_) push(Act::StopAudio);
}

void Machine::onGesture(Ev ev, uint32_t now) {
  if (ev == Ev::FrontDown) frontHushed_ = timer_.up(now) || (alarm_[0] && lock_.mode() == Lock::Open && screen() == Screen::Offline);
  if (alarm_[0]) {  // it is silent from the first key on, and gone once it could be read
    bell_.hush();
    bool read = lock_.mode() == Lock::Open && (screen() == Screen::Offline || screen() == Screen::Idle);
    if (read && ev != Ev::FrontDown) {
      alarm_[0] = 0;
      return;
    }
  }
  if (timer_.up(now)) {  // any key says that they heard it, and the side key does nothing more on a screen with nothing to answer
    timer_.hush();
    if (ev == Ev::SideShort && (screen() == Screen::Idle || screen() == Screen::Offline || screen() == Screen::Working)) return;
    if (ev == Ev::SideShort && lock_.mode() != Lock::Open) return;
  }
  if (lock_.mode() != Lock::Open) {  // nothing else is done with a key until it is open
    if (ev == Ev::FrontShort && frontHushed_) return;
    Lock::Result r = lock_.key(ev, settings_.code, now);
    if (r == Lock::Learned) {
      settings_.lock = 1;
      settings_.code = lock_.learned();
      ownTouched_ = now;
      push(Act::SettingsChanged, (uint8_t)Row::Lock);
    } else if (r == Lock::Opened) {
      frontSawApproval_ = frontSawPair_ = false;
      if (approval_) {  // a press too many of the pattern is not an answer to what it uncovers
        approvalOverList_ = true;
        approvalAt_ = now;
      }
    }
    return;
  }
  switch (ev) {
    case Ev::FrontDown:
      // A front press answers an approval only if the approval was there when the press began: one that began earlier was
      // meant for something else, and an allow is not undone.
      frontSawApproval_ = asks();
      frontApprovalId_ = approvalId_;
      frontSawPair_ = pairOpen_;
      frontOn_ = screen();
      if (talk_ == Talk::Off && canTalk()) {
        talk_ = Talk::Prepared;
        push(Act::PrepareTalk);
      }
      break;

    case Ev::FrontShort:
      if (talk_ == Talk::Prepared) dropTalk();
      if (pairOpen_) {
        if (frontSawPair_) answerPair(true);  // a press that began before the request was not meant for it
      } else if (switchOpen_) {
        if (!switching_) {
          switching_ = true;
          push(Act::SendButton, proto::BTN_SWITCHING);
          push(Act::BootApp0);
        }
      } else if (asks()) {
        if (frontSawApproval_ && frontApprovalId_ == approvalId_) {
          if (!risky_) {
            answer(true, false);
          } else if (!armed_) {
            armed_ = true;
            armedAt_ = now;
          } else if (now - armedAt_ >= ARM_GAP_MS) {
            answer(true, false);
          }
        }
      } else if (screen() != frontOn_) {
        // the press began on another screen: it was not meant for this one
      } else if (codeOpen_) {
        codeOpen_ = false;
      } else if (screen() == Screen::Menu) {
        pick(now);
      } else if (own_ == Own::Info) {
        openOwn(infoFromSettings_ ? Own::Settings : Own::None, now);
      } else if (screen() == Screen::Idle) {
        if (!frontHushed_) push(Act::SendButton, proto::BTN_REPEAT);
      } else if (screen() == Screen::Offline) {
        readKept(0);
      } else if (readKept_) {
        if (keptAt_ + 1 < keptN_) readKept((uint8_t)(keptAt_ + 1));
        else clearBase();
      } else if (screen() == Screen::Reply) {
        push(Act::SendButton, proto::BTN_REPLIES);
      }
      break;

    case Ev::TalkStart:
      if (talk_ == Talk::Prepared) {
        talk_ = Talk::Live;
        closeMenu(proto::MENU_CLOSED);  // they have something to say: the list is over
        own_ = Own::None;
        asked_ = codeOpen_ = false;
        noteTake_ = offline_;
        reasonTake_ = !noteTake_ && approval_ && frontSawApproval_ && frontApprovalId_ == approvalId_;
        reasonId_ = approvalId_;
        push(Act::CommitTalk, noteTake_ ? 2 : reasonTake_ ? 1 : 0);
      }
      break;

    case Ev::TalkEnd:
      if (talk_ != Talk::Off) {
        bool wasReason = talk_ == Talk::Live && reasonTake_;
        talk_ = Talk::Off;
        push(Act::EndTalk);
        if (wasReason) {
          push(Act::SendApproval, 0, 1, reasonId_);
          if (approval_ && approvalId_ == reasonId_) approval_ = false;
        }
      }
      break;

    case Ev::SideShort:
      if (pairOpen_) {
        answerPair(false);
      } else if (switchOpen_) {
        if (!switching_) switchOpen_ = false;
      } else if (asks()) {
        if (!approvalOverList_ || now - approvalAt_ >= ANSWER_GUARD_MS) answer(false, false);
      } else if (codeOpen_) {
        codeOpen_ = false;
      } else if (own_ == Own::Settings) {
        ownTouched_ = now;
        ownSel_ = (uint8_t)((ownSel_ + 1) % rowCount(ownPage_));
      } else if (own_ == Own::Info) {
        ownTouched_ = now;
        infoPage_ = (uint8_t)((infoPage_ + 1) % INFO_PAGES);
      } else if (readKept_) {
        size_t lines = replyLines();
        if ((size_t)(page_ + 1) * lines < nLines_) page_++;
        else clearBase();
      } else if (offline_) {
        openSettings(0, now);
      } else if (menuOpen_) {
        menuTouched_ = now;
        if (!menuWait_ && menuCount_ > menuText_) menuSel_ = menuSel_ + 1 < menuCount_ ? (uint8_t)(menuSel_ + 1) : menuText_;
      } else if (base_ == Screen::Confirm) {
        push(Act::SendButton, proto::BTN_CANCEL);
      } else if (speakerBusy_) {
        push(Act::StopAudio);
      } else if (base_ == Screen::Reply) {
        size_t lines = replyLines(), pages = nLines_ ? (nLines_ + lines - 1) / lines : 1;
        if ((size_t)page_ + 1 < pages)
          page_++;
        else
          push(Act::SendButton, proto::BTN_DISMISS);
      } else if (base_ == Screen::Error) {
        push(Act::SendButton, proto::BTN_DISMISS);
      } else if (base_ == Screen::Idle || base_ == Screen::Working) {
        push(Act::SendButton, proto::BTN_MENU);
        asked_ = true;
        askedAt_ = now;
      }
      break;

    case Ev::SideHold:
      if (switchOpen_ || pairOpen_) break;
      if (asks()) {
        size_t pages = nPreview_ ? (nPreview_ + APPROVAL_LINES - 1) / APPROVAL_LINES : 1;
        previewPage_ = (uint8_t)((previewPage_ + 1) % pages);
      } else if (codeOpen_) {
        codeOpen_ = false;
      } else if (own_ == Own::Info && infoFromSettings_) {
        openOwn(Own::Settings, now);
      } else if (own_ == Own::Settings && ownPage_ != Page::Top) {
        Page was = ownPage_;
        uint8_t at = 0;
        while (pageOf(rowAt(Page::Top, at)) != was) at++;
        openSettings(at, now);
      } else if (own_ != Own::None) {
        own_ = Own::None;
      } else if (readKept_) {
        clearBase();
      } else if (offline_) {
        // nothing to go back from
      } else if (menuOpen_) {
        closeMenu(proto::MENU_BACK);
      } else if (base_ == Screen::Working) {
        push(Act::SendButton, proto::BTN_STOP);
      } else if (base_ == Screen::Idle && !speakerBusy_) {
        push(Act::SendButton, proto::BTN_SHORTCUT);
      }
      break;

    case Ev::ChordStart:
      dropTalk();
      break;

    case Ev::ChordHold:
      if (!switchOpen_ && !pairOpen_) {
        switchOpen_ = true;
        switching_ = false;
        switchDeadline_ = now + SWITCH_TIMEOUT_MS;
      }
      break;

    case Ev::None:
      break;
  }
}

void Machine::onAlarm(const char* text, uint32_t now) {
  strncpy(alarm_, text, sizeof alarm_ - 1);
  alarm_[sizeof alarm_ - 1] = 0;
  if (!alarm_[0]) strncpy(alarm_, tr(S::TimeUp), sizeof alarm_ - 1);
  bell_.ringNow(now);
}

void Machine::setSettings(const Settings& s) {
  bool other = s.big != settings_.big;
  settings_ = s;
  if (other) layOut();
}

// The lines of the text, for the letters it is shown in.
void Machine::layOut() {
  nLines_ = wrap(text_, textLen_, base_ == Screen::Reply && settings_.big ? BIG_COLS : COLS, lines_, MAX_LINES);
  page_ = 0;
}

void Machine::onUi(const proto::UiView& v, uint32_t now) {
  if (v.state > proto::UI_ERROR) return;
  base_ = (Screen)v.state;
  approval_ = false;  // a UI frame from the bridge means that the approval is over
  if (base_ != Screen::Working) progress_ = NO_BAR;
  sanitize(v.note.p, v.note.n, note_, sizeof(note_));
  sanitize(v.project.p, v.project.n, project_, sizeof(project_));
  colour_ = v.colour;
  size_t n = sanitize(v.text.p, v.text.n, text_, sizeof(text_));
  textLen_ = n;
  layOut();
  if (base_ == Screen::Reply && n && v.keep) keep();
  hasElapsed_ = v.hasElapsed;
  elapsedMs_ = v.elapsedMs;
  elapsedAt_ = now;
}

void Machine::onApprovalReq(const proto::ApprovalReq& r, uint32_t now) {
  approvalOverList_ = !approval_ && (own_ != Own::None || menuOpen_ || codeOpen_);
  approvalAt_ = now;
  previewPage_ = 0;
  approval_ = true;
  if (approvalId_ != r.id) askMs_ = 0;
  if (approvalId_ != r.id || !risky_) armed_ = false;  // the same request sent again keeps the first press
  risky_ = r.risky;
  approvalId_ = r.id;
  sanitize(r.tool.p, r.tool.n, tool_, sizeof(tool_));
  size_t n = sanitize(r.preview.p, r.preview.n, preview_, sizeof(preview_));
  nPreview_ = wrap(preview_, n, COLS, previewLines_, MAX_LINES);
}

void Machine::onMenu(const proto::MenuMsg& m, uint32_t now) {
  asked_ = false;
  menuWait_ = false;
  menuOpen_ = m.count > 0;
  menuId_ = m.id;
  menuSel_ = m.selected;
  menuCount_ = m.count;
  menuTouched_ = now;
  sanitize(m.title.p, m.title.n, menuTitle_, sizeof(menuTitle_));
  for (uint8_t i = 0; i < m.count; i++) {
    items_[i].flags = m.items[i].flags;
    sanitize(m.items[i].label.p, m.items[i].label.n, items_[i].label, LABEL_CAP);
    sanitize(m.items[i].detail.p, m.items[i].detail.n, items_[i].detail, DETAIL_CAP);
  }
  menuText_ = 0;
  while (menuText_ < menuCount_ && menuText_ < BODY_LINES - 2 && (items_[menuText_].flags & proto::MI_TEXT)) menuText_++;
  if (menuSel_ < menuText_ && menuText_ < menuCount_) menuSel_ = menuText_;
}

void Machine::onCode(const proto::Text& title, const proto::Text& text, uint32_t now) {
  if (text.n >= sizeof(code_)) return;  // a code cut short leads nowhere
  sanitize(title.p, title.n, menuTitle_, sizeof(menuTitle_));
  sanitize(text.p, text.n, code_, sizeof(code_));
  codeOpen_ = true;
  codeAt_ = now;
}

void Machine::onPairRequest(uint8_t op, uint32_t now, const char* code) {
  strncpy(pairCode_, code ? code : "", sizeof(pairCode_) - 1);
  pairCode_[sizeof(pairCode_) - 1] = 0;
  if (pairOpen_ && pairOp_ == op) return;
  dropTalk();
  pairOpen_ = true;
  pairOp_ = op;
  pairDeadline_ = now + PAIR_TIMEOUT_MS;
  frontSawPair_ = false;
}

void Machine::tick(uint32_t now, bool linkUp, bool speakerBusy) {
  speakerBusy_ = speakerBusy;
  if (!linkUp) {
    if (!offline_) {
      offline_ = true;
      if (talk_ == Talk::Live && !reasonTake_) noteTake_ = true;  // they talk on, and the audio task keeps it (audio.cpp)
      else dropTalk();
      approval_ = false;
      clearBase();  // whatever the old bridge showed means nothing to the next one
      menuOpen_ = menuWait_ = asked_ = codeOpen_ = false;
    }
  } else {
    if (readKept_) clearBase();
    offline_ = false;
  }
  if (switchOpen_ && !switching_ && (int32_t)(now - switchDeadline_) >= 0) switchOpen_ = false;
  if (pairOpen_ && (int32_t)(now - pairDeadline_) >= 0) answerPair(false);
  if (asked_ && now - askedAt_ >= LIST_ANSWER_MS) {  // a bridge from before lists
    openSettings(0, now);
  }
  if (timer_.rings(now) || bell_.rings(now)) push(Act::Ring);
  lock_.tick(now);
  if (settings_.lock && dark_ && lock_.mode() == Lock::Open && talk_ == Talk::Off && now - darkAt_ >= LOCK_AFTER_MS) {
    leaveLists();
    if (!switching_) switchOpen_ = false;
    armed_ = false;
    lock_.shut();
  }
  if (armed_ && now - armedAt_ >= ARMED_MS) armed_ = false;
  if (codeOpen_ && now - codeAt_ >= LIST_TIMEOUT_MS) codeOpen_ = false;
  if (menuWait_ && now - menuTouched_ >= 2 * LIST_ANSWER_MS) menuWait_ = false;
  if (menuOpen_ && own_ == Own::None && now - menuTouched_ >= LIST_TIMEOUT_MS) closeMenu(proto::MENU_CLOSED);
  if (own_ != Own::None && now - ownTouched_ >= LIST_TIMEOUT_MS) {
    own_ = Own::None;
    menuTouched_ = now;
  }
}

namespace {
// The label of the selected row moves to its end and back when it is longer than its place. It stands still for a moment at both ends.
void roll(MenuRow& row, uint32_t sinceMs) {
  const uint32_t START_MS = 1000, STEP_MS = 220, END_MS = 1500;
  size_t right = cells(row.detail, strlen(row.detail));
  size_t room = COLS - 1 - (right ? right + 1 : 0);
  size_t len = strlen(row.label), wide = cells(row.label, len);
  if (right + 2 > COLS || wide <= room) return;
  auto next = [&](size_t at) {
    do at++; while (at < len && ((uint8_t)row.label[at] & 0xC0) == 0x80);
    return at;
  };
  uint32_t steps = 0;
  for (size_t at = 0; at < len && cells(row.label + at, len - at) > room; at = next(at)) steps++;
  uint32_t t = sinceMs % (START_MS + steps * STEP_MS + END_MS);
  uint32_t go = t < START_MS ? 0 : (t - START_MS) / STEP_MS + 1;
  size_t from = 0;
  for (uint32_t i = 0; i < go && i < steps; i++) from = next(from);
  memmove(row.label, row.label + from, len - from + 1);
}
}  // namespace

View Machine::view(uint32_t now) const {
  View v;
  v.screen = screen();
  v.project = project_;
  v.colour = colour_;
  v.tool = tool_;
  v.text = text_;
  v.nLines = 0;
  v.more = false;
  v.page = 0;
  v.kept = readKept_ ? keptN_ : 0;
  v.keptAt = keptAt_;
  v.pages = 1;
  v.hasElapsed = false;
  v.elapsedMs = 0;
  v.switching = switching_;
  v.noteTake = noteTake_;
  v.risky = risky_;
  v.armed = risky_ && armed_;
  v.pairOp = pairOp_;
  v.pairCode = pairCode_;
  v.note = note_;
  v.title = menuTitle_;
  v.code = code_;
  v.face = settings_.face;
  v.bar = NO_BAR;
  if (v.screen == Screen::Approval && askMs_) v.bar = now - askAt_ >= askMs_ ? 0 : (uint8_t)((uint64_t)(askMs_ - (now - askAt_)) * 240 / askMs_);
  if (v.screen == Screen::Working && progress_ <= 100) v.bar = (uint8_t)(progress_ * 240 / 100);
  v.lock = lock_.mode();
  v.lockKeys = lock_.entered();
  v.lockWrong = lock_.wrong();
  v.lockAsks = approval_ && lock_.mode() == Lock::Shut;
  v.lockWaitMs = lock_.waitMs(now);
  v.nRows = v.menuAt = v.menuCount = 0;
  v.waiting = menuWait_ && own_ == Own::None;
  v.infoPage = infoPage_;
  v.timerLeftMs = timer_.leftMs(now);
  if (v.timerLeftMs && (v.screen == Screen::Idle || v.screen == Screen::Offline || v.screen == Screen::Locked)) v.bar = (uint8_t)((uint64_t)v.timerLeftMs * 240 / ((uint32_t)timer_.minutes() * 60000));
  v.watchOn = watch_.on();
  v.watchHeld = watch_.held();
  v.watchS = watch_.ms(now) / 1000;
  v.timerUp = timer_.up(now) || (alarm_[0] && v.screen != Screen::Locked) || bell_.up(now);
  v.alarm = v.screen == Screen::Locked ? "" : alarm_;  // not for everyone to read
  v.pairLeftMs = pairOpen_ && (int32_t)(pairDeadline_ - now) > 0 ? pairDeadline_ - now : 0;
  const Line* from = lines_;
  size_t total = nLines_, show = BODY_LINES;
  v.big = false;
  if (v.screen == Screen::Approval) {
    v.text = preview_;
    from = previewLines_;
    total = nPreview_;
    show = APPROVAL_LINES;
    v.pages = (uint8_t)(total ? (total + APPROVAL_LINES - 1) / APPROVAL_LINES : 1);
    v.page = previewPage_;
    size_t start = (size_t)previewPage_ * APPROVAL_LINES;
    from += start;
    total = total > start ? total - start : 0;
  }
  if (v.screen == Screen::Menu) {
    bool own = own_ == Own::Settings;
    v.title = !own ? menuTitle_ : ownPage_ == Page::Screen ? tr(S::PageScreen) : ownPage_ == Page::Sound ? tr(S::PageSound) : ownPage_ == Page::Clock ? tr(S::PageClock) : tr(S::Settings);
    uint8_t fixed = own ? 0 : menuText_;  // the lines to read stay at the top, and the rows scroll under them
    uint8_t space = (uint8_t)(BODY_LINES - fixed);
    v.menuCount = own ? rowCount(ownPage_) : (uint8_t)(menuCount_ - fixed);
    v.menuAt = own ? ownSel_ : (uint8_t)(menuSel_ - fixed);
    for (uint8_t i = 0; i < fixed; i++) {
      MenuRow& row = v.rows[v.nRows++];
      memcpy(row.label, items_[i].label, LABEL_CAP);
      row.detail[0] = 0;
      row.selected = row.mark = false;
      row.text = true;
    }
    // The selected row stays third from the top where the list is long enough to scroll.
    uint8_t first = v.menuAt > 2 ? (uint8_t)(v.menuAt - 2) : 0;
    uint8_t lastFirst = v.menuCount > space ? (uint8_t)(v.menuCount - space) : 0;
    if (first > lastFirst) first = lastFirst;
    for (uint8_t at = first; at < v.menuCount && v.nRows < BODY_LINES; at++) {
      uint8_t i = (uint8_t)(at + fixed);
      MenuRow& row = v.rows[v.nRows++];
      row.selected = at == v.menuAt;
      row.text = false;
      if (own) {
        Row which = rowAt(ownPage_, i);
        strncpy(row.label, rowLabel(which), LABEL_CAP - 1);
        row.label[LABEL_CAP - 1] = 0;
        rowValue(settings_, which, row.detail, DETAIL_CAP);
        if (which == Row::Timer) {
          uint32_t s = (v.timerLeftMs + 999) / 1000;
          if (s) snprintf(row.detail, DETAIL_CAP, "%u:%02u", (unsigned)(s / 60), (unsigned)(s % 60));
          else snprintf(row.detail, DETAIL_CAP, "%s", tr(S::Off));
        } else if (which == Row::Stopwatch) {
          if (v.watchOn) snprintf(row.detail, DETAIL_CAP, "%u:%02u%s", (unsigned)(v.watchS / 60), (unsigned)(v.watchS % 60), v.watchHeld ? " =" : "");
          else snprintf(row.detail, DETAIL_CAP, "%s", tr(S::Off));
        }
        row.mark = false;
      } else {
        memcpy(row.label, items_[i].label, LABEL_CAP);
        memcpy(row.detail, items_[i].detail, DETAIL_CAP);
        row.mark = (items_[i].flags & proto::MI_MARK) != 0;
      }
      if (row.selected) roll(row, now - (own ? ownTouched_ : menuTouched_));
    }
    return v;
  }
  if (v.screen == Screen::Reply) {
    show = replyLines();
    v.big = settings_.big != 0;
    v.pages = (uint8_t)(total ? (total + show - 1) / show : 1);
    v.page = page_;
    size_t start = (size_t)page_ * show;
    from += start;
    total = total > start ? total - start : 0;
  } else {
    v.more = total > show;
  }
  v.nLines = (uint8_t)atMost(total, show);
  for (uint8_t i = 0; i < v.nLines; i++) v.lines[i] = from[i];
  if (base_ == Screen::Working && hasElapsed_) {
    v.hasElapsed = true;
    v.elapsedMs = elapsedMs_ + (now - elapsedAt_);
  }
  return v;
}

}  // namespace ui
