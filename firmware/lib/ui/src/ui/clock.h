// clock.h: the time of day from what the PC said and millis() since, and when the screen goes dark. Pure logic.
#pragma once
#include <stdint.h>

namespace ui {
struct Moment {
  uint8_t hour, minute, month, day, weekday;  // weekday 0 is Sunday
};

class Clock {
 public:
  Clock() : known_(false), base_(0), at_(0) {}
  // Local time in seconds since 1970, as of `now` (millis).
  void set(uint32_t unixSec, int16_t offsetMin, uint32_t now) {
    base_ = (int64_t)unixSec + (int64_t)offsetMin * 60;
    offset_ = (int64_t)offsetMin * 60;
    at_ = now;
    known_ = true;
  }
  bool known() const { return known_; }
  // Seconds since 1970, UTC.
  uint32_t unix(uint32_t now) const { return (uint32_t)(base_ - offset_ + (uint32_t)(now - at_) / 1000); }
  // A moment of their own time zone, from seconds since 1970, UTC.
  Moment at(uint32_t unixSec) const { return civil((int64_t)unixSec + offset_); }
  Moment read(uint32_t now);  // call it at least once in 49 days, when millis() wraps

 private:
  static Moment civil(int64_t local);
  bool known_;
  int64_t base_, offset_ = 0;
  uint32_t at_;
};

// Full while something happened lately, then dim for the last quarter of the time (at least 5 s), then dark. An approval keeps it lit.
class Dimmer {
 public:
  enum Light : uint8_t { Dark, Dim, Full };
  Dimmer() : last_(0) {}
  void touch(uint32_t now) { last_ = now; }
  Light light(uint32_t now, uint32_t sleepAfterMs, bool keepLit) const;

 private:
  uint32_t last_;
};

// Whether the screen has just been turned up to the eyes: flat or facing up after a time when it was not. Fed with the
// accelerometer in g, z pointing out of the screen, a few times a second.
class Raise {
 public:
  Raise() : away_(false), since_(0) {}
  bool update(uint32_t now, float x, float y, float z);

 private:
  bool away_;
  uint32_t since_;
};

// Whether the screen has just been laid face down: true once, after it has stayed that way for a moment.
class FaceDown {
 public:
  FaceDown() : down_(false), told_(false), since_(0) {}
  bool update(uint32_t now, float z);

 private:
  bool down_, told_;
  uint32_t since_;
};
}  // namespace ui
