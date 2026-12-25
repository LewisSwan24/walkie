#include "ui/lock.h"

namespace ui {
Lock::Result Lock::key(Ev ev, uint16_t code, uint32_t now) {
  uint8_t k;
  switch (ev) {
    case Ev::FrontShort: k = 0; break;
    case Ev::SideShort: k = 1; break;
    case Ev::TalkStart: k = 2; break;  // the front key held
    case Ev::SideHold: k = 3; break;
    default: return Nothing;
  }
  if (mode_ == Open || waitMs(now)) return Nothing;
  waiting_ = false;
  wrong_ = false;
  at_ = now;
  keys_ = (uint16_t)(keys_ << 2 | k);
  if (++n_ < LOCK_KEYS) return Nothing;
  uint16_t done = keys_;
  if (mode_ == Shut) {
    if (done == code) {
      open();
      return Opened;
    }
    begin(Shut);
    wrong_ = true;
    if (tries_ < 255) tries_++;
    if (tries_ >= LOCK_TRIES) {
      uint8_t more = (uint8_t)(tries_ - LOCK_TRIES);
      waiting_ = true;
      until_ = now + (LOCK_WAIT_MS << (more > 5 ? 5 : more));
    }
    return Nothing;
  }
  if (mode_ == Learn) {
    first_ = done;
    begin(LearnAgain);
    return Nothing;
  }
  if (done == first_) {
    begin(Open);
    return Learned;
  }
  begin(Learn);
  wrong_ = true;
  return Nothing;
}

void Lock::tick(uint32_t now) {
  if (mode_ == Shut && n_ && now - at_ >= LOCK_FORGET_MS) {
    n_ = 0;
    keys_ = 0;
  }
  if ((mode_ == Learn || mode_ == LearnAgain) && now - at_ >= LOCK_LEARN_MS) begin(Open);
}
}  // namespace ui
