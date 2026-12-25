// lock.h: a lock on the S3 that opens with six presses, each the front or the side key, short or held: 4096 patterns. It keeps whoever finds
// the watch from talking to Claude, reading answers or allowing a tool. It is no more than that: somebody with a cable and the right tools
// can always write other firmware to the chip, and then the pairing key is revoked at the PC (`walkie lost`). Pure logic.
#pragma once
#include <stdint.h>
#include "ui/gesture.h"

namespace ui {
const uint8_t LOCK_KEYS = 6;
const uint32_t LOCK_AFTER_MS = 60000;       // this long after the screen went dark
const uint32_t LOCK_FORGET_MS = 6000;       // a pattern left half-way is begun anew
const uint32_t LOCK_LEARN_MS = 30000;       // setting one is given up when nothing is pressed
const uint8_t LOCK_TRIES = 5;               // wrong ones before it makes them wait
const uint32_t LOCK_WAIT_MS = 30000;        // twice as long after each one more, up to 16 minutes

class Lock {
 public:
  enum Mode : uint8_t { Open, Shut, Learn, LearnAgain };
  enum Result : uint8_t { Nothing, Opened, Learned };

  Mode mode() const { return mode_; }
  void shut() { begin(Shut); }
  void learn(uint32_t now) {
    begin(Learn);
    at_ = now;
  }
  void open() {
    begin(Open);
    tries_ = 0;
  }
  // `code`: the pattern that opens it. After Learned, learned() is the new one.
  Result key(Ev ev, uint16_t code, uint32_t now);
  void tick(uint32_t now);
  uint16_t learned() const { return first_; }
  uint8_t entered() const { return n_; }
  bool wrong() const { return wrong_; }
  uint32_t waitMs(uint32_t now) const { return waiting_ && (int32_t)(until_ - now) > 0 ? until_ - now : 0; }

 private:
  void begin(Mode m) {
    mode_ = m;
    n_ = 0;
    keys_ = 0;
    wrong_ = false;
  }

  Mode mode_ = Open;
  uint8_t n_ = 0, tries_ = 0;
  uint16_t keys_ = 0, first_ = 0;
  bool wrong_ = false, waiting_ = false;
  uint32_t at_ = 0, until_ = 0;
};
}  // namespace ui
