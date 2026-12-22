// test_fifostash.cpp: the USB TX FIFO's leftovers (P5-a). The S3's USB interrupt takes up to 64 bytes from its ring and writes them to a
// FIFO that may have less room than that; what did not fit must go out next, before anything newer, and nothing may be lost.
#include "check.h"
#include <cstring>
#include <vector>

#include "proto/fifostash.h"

using proto::FifoStash;

// A FIFO with room for `room` bytes, the way usb_serial_jtag_ll_write_txfifo() writes: byte by byte while there is room.
static std::vector<uint8_t> g_wire;
static uint32_t g_room = 0;
static uint32_t fakeFifo(const uint8_t* p, uint32_t n) {
  uint32_t i = 0;
  for (; i < n && g_room > 0; i++, g_room--) g_wire.push_back(p[i]);
  return i;
}
static void fresh(uint32_t room) {
  g_wire.clear();
  g_room = room;
}
static std::vector<uint8_t> bytes(uint8_t from, uint32_t n) {
  std::vector<uint8_t> v(n);
  for (uint32_t i = 0; i < n; i++) v[i] = (uint8_t)(from + i);
  return v;
}

TEST(fifoStashWritesAllOfAChunkThatFits) {
  FifoStash s;
  fresh(64);
  std::vector<uint8_t> in = bytes(1, 40);
  CHECK(s.drain(fakeFifo), "nothing waits, so the caller may take more");
  CHECK(s.offer(in.data(), 40, fakeFifo) == 40, "all 40 written");
  CHECK(s.waiting() == 0, "nothing kept");
  CHECK(g_wire == in, "the bytes, in order");
}

TEST(fifoStashKeepsWhatTheFifoHadNoRoomForAndSendsItFirst) {
  FifoStash s;
  fresh(27);  // the FIFO still held 37 bytes: room for 27 of a 39-byte HELLO
  std::vector<uint8_t> hello = bytes(1, 39);
  CHECK(s.offer(hello.data(), 39, fakeFifo) == 27, "27 fit");
  CHECK(s.waiting() == 12, "the other 12 are kept, not thrown away");
  g_room = 64;  // the host took the packet
  CHECK(s.drain(fakeFifo), "the 12 go out, and then nothing waits");
  CHECK(g_wire == hello, "all 39 bytes reached the wire, in order");
}

TEST(fifoStashDrainsInStepsAndHoldsBackNewBytesUntilItIsEmpty) {
  FifoStash s;
  fresh(0);  // a FIFO with no room at all
  std::vector<uint8_t> in = bytes(1, 64);
  CHECK(s.offer(in.data(), 64, fakeFifo) == 0 && s.waiting() == 64, "a whole chunk can wait");
  g_room = 10;
  CHECK(!s.drain(fakeFifo) && s.waiting() == 54, "10 out, 54 still waiting: the caller must not take more from its ring");
  g_room = 64;
  CHECK(s.drain(fakeFifo) && s.waiting() == 0, "the rest out");
  CHECK(g_wire == in, "every byte once, in order");
}

TEST(fifoStashTakesAtMostItsCapacityAndClears) {
  FifoStash s;
  fresh(0);
  std::vector<uint8_t> in = bytes(1, 80);
  CHECK(s.offer(in.data(), 80, fakeFifo) == 0 && s.waiting() == FifoStash::CAP, "never more than 64 kept: the ISR takes at most 64");
  s.clear();
  CHECK(s.waiting() == 0, "cleared, as at a bus reset");
  g_room = 64;
  CHECK(s.drain(fakeFifo) && g_wire.empty(), "nothing left to send");
}
