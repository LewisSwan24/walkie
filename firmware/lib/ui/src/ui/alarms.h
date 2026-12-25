// alarms.h: the reminders that are due next, as the PC last sent them, for when no PC is there at the time. While one is there it does the
// reminding, and what has gone by is dropped here without a sound. Pure logic. They are kept in RAM only.
#pragma once
#include <stddef.h>
#include <stdint.h>
#include "proto/messages.h"
#include "ui/text.h"

namespace ui {
const size_t ALARM_TEXT_CAP = 52;
const uint32_t ALARM_LATE_S = 600;  // a clock that was only set now does not ring for what is older than this

class Alarms {
 public:
  void set(const proto::AlarmsMsg& m) {
    n_ = m.count;
    for (uint8_t i = 0; i < n_; i++) {
      at_[i] = m.items[i].unixSec;
      sanitize(m.items[i].text.p, m.items[i].text.n, text_[i], ALARM_TEXT_CAP);
    }
  }
  // The `i`th that is still to come, as a text and its time; null when there are not so many.
  const char* next(uint8_t i, uint32_t& unixSec) const {
    for (uint8_t k = 0; k < n_; k++) {
      if (!at_[k] || i--) continue;
      unixSec = at_[k];
      return text_[k];
    }
    return nullptr;
  }
  // The text of one that is to ring now, or null. It is given once.
  const char* due(uint32_t unixSec, bool online) {
    for (uint8_t i = 0; i < n_; i++) {
      if (!at_[i] || unixSec < at_[i]) continue;
      bool ring = !online && unixSec - at_[i] <= ALARM_LATE_S;
      at_[i] = 0;
      if (ring) return text_[i];
    }
    return nullptr;
  }

 private:
  uint8_t n_ = 0;
  uint32_t at_[proto::ALARMS_MAX];
  char text_[proto::ALARMS_MAX][ALARM_TEXT_CAP];
};
}  // namespace ui
