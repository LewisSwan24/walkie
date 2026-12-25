// usblink.h: the S3's end of the link (protocol/frames.md), on USB and, through netlink, on the relay (spec 5.3). The RX task decodes
// frames from both and dispatches them; the TX task is the only writer to USB, and hands frames for the relay to netlink. Frames go
// on the transport where the last HELLO came from (proto/router.h).
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace usblink {
// Called from the RX task. Any of them may be null.
struct Handlers {
  void (*onHello)();                                        // the bridge (re)connected
  void (*onAudioDown)(const uint8_t* payload, size_t len, uint8_t flags);
  void (*onCommand)(uint8_t op, uint8_t arg);
  void (*onTest)(uint8_t op, const uint8_t* args, size_t len);
  // UI and APPROVAL_REQ: valid only during the call. False when there was no room for it: a bridge that can will send it again.
  bool (*onUi)(const uint8_t* payload, size_t len);
  bool (*onApprovalReq)(const uint8_t* payload, size_t len);
  // PAIR SET or FORGET (proto::PAIR_*): show it, with the number to compare for SET (else empty); answer with pairAnswer().
  void (*onPairRequest)(uint8_t op, const char* code);
  bool (*onMenu)(const uint8_t* payload, size_t len);       // MENU, as onUi
  bool (*onAlarms)(const uint8_t* payload, size_t len);     // ALARMS, as onUi
  bool (*onCode)(const uint8_t* payload, size_t len);       // CODE, as onUi
  void (*onTime)(const uint8_t* p, size_t n);  // a TIME that parses
  void (*onUnlock)();                                       // NET UNLOCK: open the key lock and switch it off
  uint32_t (*creditTotal)();                                // the credit granted since the HELLO, for PONG
  void (*idle)();                                           // at least once a millisecond
  uint32_t ringBytes;                                       // reported in HELLO
};

void begin(const Handlers& h);
// Queues one frame for the transport in use and never blocks. False when the queue is full: the frame is dropped and counted.
// With such a bridge the last AUDIO_UP frame of a take is followed by a TAKE_END that names it, in case it is lost.
// BUTTON, APPROVAL_RES and PLAYED must arrive (proto/reliable.h): with a bridge that confirms them, true means that the message is kept
// and sent again until it is confirmed, or for 5 s.
bool send(uint8_t type, uint8_t flags, const uint8_t* payload, uint16_t len);
// Queues a LOG frame of at most 200 characters.
void logf(const char* fmt, ...) __attribute__((format(printf, 1, 2)));
// The key press on a pairing request: true is yes. Any task may call it; the answer is acted on by the RX task. With no request
// waiting it does nothing.
void pairAnswer(bool yes);
// A PING came on the transport in use within its window: 3 s on USB, 10 s on the relay (spec 5.4).
bool online();
bool paired();  // holds a pairing key, so everything is sealed
// The transport in use: proto::TR_USB, proto::TR_WSS, or proto::TR_NONE after the relay went away until the next HELLO.
uint8_t transport();
// From netlink: one envelope from the relay (copied; any task), the relay connection opened (a HELLO goes out on it), or closed.
void fromRelay(const uint8_t* env, size_t n);
void relayConnected();
void relayDown();
}  // namespace usblink
