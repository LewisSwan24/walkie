// The USB TX FIFO's leftovers (P5-a). The S3's USB interrupt takes up to 64 bytes from its TX ring and writes them to the USB
// Serial/JTAG FIFO, which takes only as many as it has room for. arduino-esp32 2.0.17 threw the rest away, which cost the tail of a
// frame now and then just after the PC opened the port. Here the rest waits and goes out first, before anything newer.
// Pure: the FIFO is a function, so the host tests stand in for it. Not thread-safe; it belongs to the USB interrupt.
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace proto {

class FifoStash {
 public:
  static const uint32_t CAP = 64;  // the most the interrupt takes from the ring at once
  // Writes up to `n` bytes and says how many it took: usb_serial_jtag_ll_write_txfifo() on the S3.
  typedef uint32_t (*Writer)(const uint8_t* p, uint32_t n);

  // Offers what waits to the FIFO. True once nothing waits, and only then may the caller take more from its ring.
  bool drain(Writer write);
  // Offers new bytes (taken just after drain() said true) and keeps what the FIFO had no room for, up to CAP. Returns how many it wrote.
  uint32_t offer(const uint8_t* p, uint32_t n, Writer write);
  uint32_t waiting() const { return len_; }
  void clear() { len_ = 0; }

 private:
  uint8_t buf_[CAP];
  uint32_t len_ = 0;
};

}  // namespace proto
