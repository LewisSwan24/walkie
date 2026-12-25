#include "proto/reliable.h"
#include <string.h>

namespace proto {
bool mustArriveUp(uint8_t type) { return type == T_BUTTON || type == T_APPROVAL_RES || type == T_PLAYED || type == T_TAKE_END || type == T_MENU_RES; }
bool mustArriveDown(uint8_t type) { return type == T_UI || type == T_APPROVAL_REQ || type == T_CMD || type == T_MENU || type == T_TIME || type == T_CODE || type == T_ALARMS; }

size_t buildReliable(const ReliableMsg& m, uint8_t* out, size_t cap) {
  if (cap < RELIABLE_HEAD + m.len) return 0;
  out[0] = (uint8_t)m.num;
  out[1] = (uint8_t)(m.num >> 8);
  out[2] = m.type;
  if (m.len) memcpy(out + RELIABLE_HEAD, m.payload, m.len);
  return RELIABLE_HEAD + m.len;
}

size_t buildAck(uint16_t num, uint8_t* out, size_t cap) {
  if (cap < 2) return 0;
  out[0] = (uint8_t)num;
  out[1] = (uint8_t)(num >> 8);
  return 2;
}

bool parseReliable(const uint8_t* p, size_t n, ReliableMsg& m) {
  if (n < RELIABLE_HEAD || n > MAX_PAYLOAD) return false;
  m.num = (uint16_t)(p[0] | (p[1] << 8));
  m.type = p[2];
  m.payload = p + RELIABLE_HEAD;
  m.len = (uint16_t)(n - RELIABLE_HEAD);
  return true;
}

bool parseAck(const uint8_t* p, size_t n, uint16_t& num) {
  if (n < 2) return false;
  num = (uint16_t)(p[0] | (p[1] << 8));
  return true;
}

bool helloReliable(const uint8_t* p, size_t n) { return n >= 6 && (p[5] & 1) != 0; }

ReliableSender::ReliableSender()
    : head_(0), count_(0), num_(0), peer_(false), haveNonce_(false), started_(false), nonce_(0), firstAt_(0), nextAt_(0), wait_(0), gaveUp_(0) {
  memset(slots_, 0, sizeof slots_);
}

void ReliableSender::onHello(uint32_t nonce, bool peer) {
  if (!haveNonce_ || nonce != nonce_) {
    count_ = 0;
    started_ = false;
  }
  haveNonce_ = true;
  nonce_ = nonce;
  peer_ = peer;
}

bool ReliableSender::push(uint8_t type, const uint8_t* payload, size_t len) {
  if (count_ == RELIABLE_SLOTS || len > RELIABLE_DATA) return false;
  Slot& s = slots_[(head_ + count_) % RELIABLE_SLOTS];
  s.num = ++num_;
  s.type = type;
  s.len = (uint8_t)len;
  if (len) memcpy(s.data, payload, len);
  count_++;
  return true;
}

void ReliableSender::pop() {
  head_ = (head_ + 1) % RELIABLE_SLOTS;
  count_--;
  started_ = false;
}

bool ReliableSender::due(uint32_t now, ReliableMsg& out) {
  while (count_ > 0) {
    if (!started_) {
      started_ = true;
      firstAt_ = nextAt_ = now;
      wait_ = RELIABLE_FIRST_WAIT_MS;
    }
    if ((int32_t)(now - nextAt_) < 0) return false;
    if (now - firstAt_ >= RELIABLE_GIVE_UP_MS) {
      gaveUp_++;
      pop();
      continue;
    }
    const Slot& s = slots_[head_];
    out.num = s.num;
    out.type = s.type;
    out.payload = s.data;
    out.len = s.len;
    nextAt_ = now + wait_;
    wait_ = wait_ * 2 < RELIABLE_MAX_WAIT_MS ? wait_ * 2 : RELIABLE_MAX_WAIT_MS;
    return true;
  }
  return false;
}

void ReliableSender::ack(uint16_t num) {
  if (count_ > 0 && started_ && slots_[head_].num == num) pop();
}

void ReliableReceiver::onHello(uint32_t nonce) {
  if (!haveNonce_ || nonce != nonce_) have_ = false;
  haveNonce_ = true;
  nonce_ = nonce;
}

bool ReliableReceiver::isNew(uint16_t num) const {
  uint16_t ahead = (uint16_t)(num - last_);
  return !have_ || (ahead != 0 && ahead < 0x8000);
}

void ReliableReceiver::take(uint16_t num) {
  have_ = true;
  last_ = num;
}
}  // namespace proto
