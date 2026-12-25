#include "ui/clock.h"

namespace ui {
Moment Clock::read(uint32_t now) {
  uint32_t gone = (now - at_) / 1000;
  base_ += gone;
  at_ += gone * 1000;
  return civil(base_);
}

Moment Clock::civil(int64_t local) {
  int64_t days = local / 86400;
  uint32_t secs = (uint32_t)(local - days * 86400);
  Moment m;
  m.hour = (uint8_t)(secs / 3600);
  m.minute = (uint8_t)(secs % 3600 / 60);
  m.weekday = (uint8_t)((days + 4) % 7);  // 1 January 1970 was a Thursday
  // The civil date of a day count, with years that begin in March so that the leap day comes last.
  int64_t z = days + 719468;
  uint32_t doe = (uint32_t)(z % 146097);
  uint32_t yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  uint32_t doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  uint32_t mp = (5 * doy + 2) / 153;
  m.day = (uint8_t)(doy - (153 * mp + 2) / 5 + 1);
  m.month = (uint8_t)(mp < 10 ? mp + 3 : mp - 9);
  return m;
}

Dimmer::Light Dimmer::light(uint32_t now, uint32_t sleepAfterMs, bool keepLit) const {
  if (keepLit || sleepAfterMs == 0) return Full;
  uint32_t quiet = now - last_;
  uint32_t dim = sleepAfterMs / 4 < 5000 ? 5000 : sleepAfterMs / 4;
  if (quiet >= sleepAfterMs) return Dark;
  return quiet + dim >= sleepAfterMs ? Dim : Full;
}

bool Raise::update(uint32_t now, float x, float y, float z) {
  bool facing = z > 0.65f && x > -0.6f && x < 0.6f && y > -0.6f && y < 0.75f;
  if (!facing) {
    if (z < 0.4f || !away_) since_ = now;
    if (z < 0.4f) away_ = true;
    return false;
  }
  if (!away_) return false;
  away_ = false;
  return now - since_ < 1500;  // a quick turn of the wrist, not a slow tilt
}

bool FaceDown::update(uint32_t now, float z) {
  if (z > -0.8f) {
    if (z > -0.5f) down_ = told_ = false;
    return false;
  }
  if (!down_) {
    down_ = true;
    since_ = now;
  }
  if (told_ || now - since_ < 400) return false;
  return told_ = true;
}
}  // namespace ui
