// timer.h: the kitchen timer of the S3 itself: it runs with no PC there, counts down on the clock, and rings a few times until a key is
// pressed. Pure logic; main.cpp makes the sound. It is gone when the power goes.
#pragma once
#include <stdint.h>

namespace ui {
const uint8_t TIMER_MIN[] = {5, 10, 15, 25, 45, 60};  // what the row of the settings goes through; then off
const uint8_t TIMER_RINGS = 6;
const uint32_t TIMER_RING_MS = 2000;
const uint32_t TIMER_SAID_MS = 60000;  // "time is up" stays on the clock this long without a key

// Counts up, on the S3 itself as well.
class Stopwatch {
 public:
  bool on() const { return state_ != 0; }
  bool held() const { return state_ == 2; }
  uint32_t ms(uint32_t now) const { return state_ == 1 ? had_ + (now - from_) : had_; }
  // 0 clears it, 1 starts it or goes on, 2 holds it.
  void set(uint8_t to, uint32_t now) {
    if (to > 2 || to == state_ || (to == 2 && !state_)) return;
    had_ = to ? ms(now) : 0;
    from_ = now;
    state_ = to;
  }
  // A press on its row: start, hold, clear.
  void next(uint32_t now) { set((uint8_t)((state_ + 1) % 3), now); }

 private:
  uint8_t state_ = 0;
  uint32_t from_ = 0, had_ = 0;
};

class Timer {
 public:
  bool on() const { return on_; }
  // The clock says that time is up.
  bool up(uint32_t now) const { return up_ && now - end_ < TIMER_SAID_MS; }
  uint32_t leftMs(uint32_t now) const { return on_ && (int32_t)(end_ - now) > 0 ? end_ - now : 0; }
  uint8_t minutes() const { return on_ ? minutes_ : 0; }

  // 0 stops it.
  void set(uint8_t minutes, uint32_t now) {
    minutes_ = minutes;
    on_ = minutes > 0;
    end_ = now + (uint32_t)minutes * 60000;
    up_ = false;
    rings_ = 0;
  }
  // A press on its row: the next length, and off after the last.
  void next(uint32_t now) {
    uint8_t to = 0;
    for (uint8_t m : TIMER_MIN)
      if (m > minutes()) {
        to = m;
        break;
      }
    set(to, now);
  }
  // Rings now, for something that is no countdown.
  void ringNow(uint32_t now) {
    set(0, now);
    up_ = true;
  }
  // Any key: they have heard it.
  void hush() { up_ = false; }
  // Every loop: true when it is to ring now.
  bool rings(uint32_t now) {
    if (on_ && (int32_t)(now - end_) >= 0) {
      on_ = false;
      up_ = true;
      rings_ = 0;
    }
    if (!up_ || rings_ >= TIMER_RINGS || now - end_ < rings_ * TIMER_RING_MS) return false;
    rings_++;
    return true;
  }

 private:
  bool on_ = false, up_ = false;
  uint8_t minutes_ = 0, rings_ = 0;
  uint32_t end_ = 0;
};
}  // namespace ui
