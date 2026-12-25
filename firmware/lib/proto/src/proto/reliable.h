// reliable.h: messages that must arrive (protocol/frames.md, "Messages that must arrive"). Each goes out in a RELIABLE frame under a
// number and is sent again until the other end says ACK, one at a time, so they arrive in the order they were sent. The number is
// inside the payload, so on a sealed link it is sealed, and a message sent again is sealed again under a new counter.
// bridge/src/link/reliable.js is the PC's half of the same rules. Pure logic: no clock and no lock of its own (usblink.cpp has both).
#pragma once
#include <stddef.h>
#include <stdint.h>
#include "proto/frame.h"

namespace proto {
const size_t RELIABLE_HEAD = 3;                 // number u16 LE, then the type of the message
const size_t RELIABLE_SLOTS = 8;                // messages the S3 keeps until they are confirmed
const size_t RELIABLE_DATA = 17;                // the longest message the S3 sends this way: PLAYED
const uint32_t RELIABLE_FIRST_WAIT_MS = 200;    // then 400, 800, and RELIABLE_MAX_WAIT_MS from there on
const uint32_t RELIABLE_MAX_WAIT_MS = 1000;
const uint32_t RELIABLE_GIVE_UP_MS = 5000;

struct ReliableMsg {
  uint16_t num;
  uint8_t type;
  const uint8_t* payload;
  uint16_t len;
};

// What the S3 sends this way, and what it takes this way.
bool mustArriveUp(uint8_t type);
bool mustArriveDown(uint8_t type);

// Builders return the payload's length, or 0 when cap is too small.
size_t buildReliable(const ReliableMsg& m, uint8_t* out, size_t cap);
size_t buildAck(uint16_t num, uint8_t* out, size_t cap);
bool parseReliable(const uint8_t* p, size_t n, ReliableMsg& m);  // m.payload points into p
bool parseAck(const uint8_t* p, size_t n, uint16_t& num);
// Whether a PC's HELLO says that it takes RELIABLE frames. A bridge from before them sends no flags byte.
bool helloReliable(const uint8_t* p, size_t n);

class ReliableSender {
 public:
  ReliableSender();
  // A HELLO from the PC. The same nonce again is the same handshake, and what is waiting stays; with another nonce it is dropped,
  // because an answer to one bridge is not for the next. Numbers go on either way. `peer`: this PC takes RELIABLE frames.
  void onHello(uint32_t nonce, bool peer);
  bool on() const { return peer_; }
  // Copies the message in. False when it is too long or RELIABLE_SLOTS are waiting.
  bool push(uint8_t type, const uint8_t* payload, size_t len);
  // The message to put on the wire now, if there is one: the first copy, or another when the wait for its ACK is over. Call it often.
  // out.payload is valid until the next call of any method.
  bool due(uint32_t now, ReliableMsg& out);
  void ack(uint16_t num);
  size_t pending() const { return count_; }
  uint32_t gaveUp() const { return gaveUp_; }  // messages that were never confirmed

 private:
  struct Slot {
    uint16_t num;
    uint8_t type;
    uint8_t len;
    uint8_t data[RELIABLE_DATA];
  };
  void pop();
  Slot slots_[RELIABLE_SLOTS];
  size_t head_, count_;
  uint16_t num_;
  bool peer_, haveNonce_, started_;
  uint32_t nonce_, firstAt_, nextAt_, wait_, gaveUp_;
};

// Tells a new message from one that was sent again because its ACK was lost. Every RELIABLE frame whose message was taken, now or
// before, is answered with an ACK. A message that could not be taken (no room for it) is not, and will come again.
class ReliableReceiver {
 public:
  ReliableReceiver() : have_(false), haveNonce_(false), last_(0), nonce_(0) {}
  void onHello(uint32_t nonce);  // another handshake: the PC may be another one, whose numbers begin anywhere
  bool isNew(uint16_t num) const;
  void take(uint16_t num);

 private:
  bool have_, haveNonce_;
  uint16_t last_;
  uint32_t nonce_;
};
}  // namespace proto
