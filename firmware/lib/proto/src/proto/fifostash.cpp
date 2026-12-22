#include "proto/fifostash.h"

#include <string.h>

namespace proto {

bool FifoStash::drain(Writer write) {
  if (len_ == 0) return true;
  uint32_t n = write(buf_, len_);
  if (n > len_) n = len_;
  memmove(buf_, buf_ + n, len_ - n);
  len_ -= n;
  return len_ == 0;
}

uint32_t FifoStash::offer(const uint8_t* p, uint32_t n, Writer write) {
  uint32_t sent = write(p, n);
  if (sent > n) sent = n;
  uint32_t keep = n - sent;
  if (keep > CAP - len_) keep = CAP - len_;
  memcpy(buf_ + len_, p + sent, keep);
  len_ += keep;
  return sent;
}

}  // namespace proto
