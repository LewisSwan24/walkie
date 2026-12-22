// test_reliable.cpp: messages that must arrive (protocol/frames.md). The bytes against protocol/vectors.json, the sender and the
// receiver by themselves, and then both over a sealed link whose frames are lost, damaged, repeated and reordered on the way.
#include <string.h>
#include <deque>
#include <string>
#include "check.h"
#include "proto/frame.h"
#include "proto/messages.h"
#include "proto/reliable.h"
#include "proto/session.h"
#include "ref_crypto.h"
#include "vectors.h"

namespace {
using proto::ReliableMsg;
using proto::ReliableReceiver;
using proto::ReliableSender;

std::string vec(const char* name) {
  for (const MsgVec& m : kMsgs)
    if (strcmp(name, m.name) == 0) return m.hex;
  CHECK(false, name);
  return "";
}

bool pushByte(ReliableSender& s, uint8_t b) { return s.push(proto::T_BUTTON, &b, 1); }
// The number that goes on the wire at `now`, or -1.
int sentAt(ReliableSender& s, uint32_t now) {
  ReliableMsg m;
  return s.due(now, m) ? m.num : -1;
}
}  // namespace

TEST(reliableFramesMatchTheVectors) {
  uint8_t out[64];
  const uint8_t answer[4] = {7, 0, 1, 0};
  ReliableMsg m = {0x1234, proto::T_APPROVAL_RES, answer, 4};
  size_t n = proto::buildReliable(m, out, sizeof out);
  CHECK(tohex(out, n) == vec("reliable_approval_res"), "RELIABLE with an approval answer");
  CHECK(proto::buildReliable(m, out, 6) == 0, "into a short buffer");
  n = proto::buildAck(0xFFFE, out, sizeof out);
  CHECK(tohex(out, n) == vec("ack"), "ACK");

  std::vector<uint8_t> ui = unhex(vec("reliable_ui_idle").c_str());
  ReliableMsg r = ReliableMsg();
  CHECK(proto::parseReliable(ui.data(), ui.size(), r), "a RELIABLE from the PC");
  CHECK(r.num == 0xFFFE && r.type == proto::T_UI && tohex(r.payload, r.len) == vec("ui_idle"), "and what it carries");
  CHECK(!proto::parseReliable(ui.data(), 2, r), "one cut short");
  uint16_t num = 0;
  CHECK(proto::parseAck(out, 2, num) && num == 0xFFFE, "an ACK");
  CHECK(!proto::parseAck(out, 1, num), "an ACK cut short");
}

TEST(helloSaysWhetherTheBridgeTakesReliableFrames) {
  std::vector<uint8_t> old = unhex(vec("hello_bridge").c_str());
  std::vector<uint8_t> now = unhex(vec("hello_bridge_reliable").c_str());
  CHECK(!proto::helloReliable(old.data(), old.size()), "a bridge from before them");
  CHECK(proto::helloReliable(now.data(), now.size()), "a bridge with them");
  uint32_t a = 0, b = 1;
  CHECK(proto::parseHello(old.data(), old.size(), a) && proto::parseHello(now.data(), now.size(), b) && a == b, "the nonce reads the same");
  uint8_t out[64];
  size_t n = proto::buildHello(16000, 24000, 2097152, 123456, a, 0x0A0B0C0D, proto::HELLO_PAIRED | proto::HELLO_ADPCM | proto::HELLO_RELIABLE,
                               "0.2.0", out, sizeof out);
  CHECK(tohex(out, n) == vec("hello_device_v2_reliable"), "the S3's HELLO");
}

TEST(reliableSendsAgainUntilConfirmedThenTheNext) {
  ReliableSender s;
  s.onHello(1, true);
  CHECK(sentAt(s, 0) == -1, "nothing to send");
  CHECK(pushByte(s, 1) && pushByte(s, 2), "two messages");
  std::string when;
  for (uint32_t t = 1000; t < 6000; t += 10)
    if (sentAt(s, t) == 1) when += std::to_string(t - 1000) + " ";
  CHECK(when == "0 200 600 1400 2400 3400 4400 ", when.c_str());
  CHECK(s.gaveUp() == 0, "not given up before 5 s");
  CHECK(sentAt(s, 6400) == 2, "after 5 s the next one has its turn");
  CHECK(s.gaveUp() == 1 && s.pending() == 1, "and the first is counted");
  s.ack(1);
  CHECK(s.pending() == 1, "a late ACK for the first settles nothing");
  s.ack(2);
  CHECK(s.pending() == 0 && sentAt(s, 9000) == -1, "confirmed: nothing more");
}

TEST(reliableClockMayWrap) {
  ReliableSender s;
  s.onHello(1, true);
  pushByte(s, 1);
  uint32_t t = 0xFFFFFFF0u;
  CHECK(sentAt(s, t) == 1, "just before the wrap");
  CHECK(sentAt(s, t + 100) == -1, "not yet");
  CHECK(sentAt(s, t + 200) == 1, "200 ms later, past the wrap");
}

TEST(reliableKeepsEightAndRefusesTheNinth) {
  ReliableSender s;
  s.onHello(1, true);
  for (int i = 0; i < 8; i++) CHECK(pushByte(s, (uint8_t)i), "a slot");
  CHECK(!pushByte(s, 8), "no ninth");
  uint8_t big[18] = {0};
  s.ack(1);
  CHECK(s.pending() == 8, "an ACK for a message that has not gone out settles nothing");
  CHECK(sentAt(s, 0) == 1, "the first");
  s.ack(1);
  CHECK(!s.push(proto::T_PLAYED, big, 18), "longer than a slot");
  CHECK(s.push(proto::T_PLAYED, big, 17), "PLAYED fits");
  for (int i = 2; i <= 9; i++) {
    CHECK(sentAt(s, (uint32_t)i) == i, "in order, around the end of the slots");
    s.ack((uint16_t)i);
  }
}

TEST(reliableHelloWithAnotherNonceDropsWhatWaited) {
  ReliableSender s;
  CHECK(!s.on(), "before any HELLO");
  s.onHello(5, true);
  pushByte(s, 1);
  CHECK(sentAt(s, 0) == 1, "sent");
  s.onHello(5, true);
  CHECK(s.pending() == 1 && sentAt(s, 200) == 1, "the same handshake: it goes on");
  s.onHello(6, true);
  CHECK(s.pending() == 0 && sentAt(s, 400) == -1, "another handshake: dropped");
  pushByte(s, 2);
  CHECK(sentAt(s, 401) == 2, "sent at once, under the next number");
  s.onHello(7, false);
  CHECK(!s.on() && s.pending() == 0, "a bridge from before RELIABLE");
}

TEST(reliableReceiverTakesEachOnce) {
  ReliableReceiver r;
  r.onHello(1);
  const uint16_t nums[] = {65534, 65534, 65535, 1, 0, 65535, 2};
  const bool want[] = {true, false, true, true, false, false, true};
  for (size_t i = 0; i < 7; i++) {
    bool isNew = r.isNew(nums[i]);
    CHECK(isNew == want[i], std::to_string(i).c_str());
    if (isNew) r.take(nums[i]);
  }
  CHECK(r.isNew(3) && r.isNew(3), "one that found no room is still new when it comes again");
  r.onHello(1);
  CHECK(!r.isNew(2), "the same handshake goes on");
  r.onHello(2);
  CHECK(r.isNew(1), "another handshake: any number");
}

namespace {
// One end of a sealed link: seals and frames what it sends, and opens what comes, as usblink.cpp and link.js do.
struct End {
  proto::Session session;
  proto::FrameDecoder decoder;
  uint16_t seq;
  End() : seq(0) {}
  std::vector<uint8_t> wire(uint8_t type, const uint8_t* p, size_t n) {
    uint8_t sealed[proto::MAX_PAYLOAD], out[proto::MAX_WIRE];
    size_t len = session.seal(type, proto::F_SEALED, seq, p, n, sealed, sizeof sealed);
    size_t w = proto::encodeFrame(type, proto::F_SEALED, seq, sealed, (uint16_t)len, out, sizeof out);
    seq++;
    return std::vector<uint8_t>(out, out + w);
  }
};

// A lane that loses, damages, repeats and holds back frames, each one time in `oneIn` (0: never).
struct Lane {
  uint32_t state, lose, damage, repeat, hold;
  int lost, damaged, repeated, held;
  std::vector<uint8_t> late;
  std::deque<std::vector<uint8_t> > out;
  explicit Lane(uint32_t seed) : state(seed), lose(0), damage(0), repeat(0), hold(0), lost(0), damaged(0), repeated(0), held(0) {}
  bool one(uint32_t in) {
    state = state * 1664525u + 1013904223u;
    return in != 0 && (state >> 8) % in == 0;
  }
  void send(std::vector<uint8_t> w) {
    if (one(lose)) {
      lost++;
      return;
    }
    if (one(damage)) {
      damaged++;
      size_t at = 1 + (state >> 8) % (w.size() - 2);
      w[at] = w[at] == 0x55 ? 0xAA : 0x55;
    }
    if (one(hold) && late.empty()) {
      held++;
      late = w;
      return;
    }
    out.push_back(w);
    if (one(repeat)) {
      repeated++;
      out.push_back(w);
    }
    if (!late.empty()) {
      out.push_back(late);
      late.clear();
    }
  }
};

// Presses keys on the S3, one every `everyMs`, and gives what the bridge acted on.
struct Run {
  std::string pressed, acted;
  uint32_t slowest;
  uint32_t gaveUp;
  int refusedPushes;
};

Run press(int n, uint32_t everyMs, Lane& up, Lane& down) {
  Run r = {"", "", 0, 0, 0};
  std::vector<uint8_t> key = unhex(kSealMaster);
  static End s3, pc;
  s3 = End();
  pc = End();
  CHECK(s3.session.begin(refCrypto(), key.data(), kSealNonceP, kSealNonceS, proto::ROLE_S3), "the S3's session");
  CHECK(pc.session.begin(refCrypto(), key.data(), kSealNonceP, kSealNonceS, proto::ROLE_PC), "the bridge's session");
  ReliableSender tx;
  ReliableReceiver rx;
  tx.onHello(kSealNonceP, true);
  std::vector<uint32_t> pressedAt;
  int arrived = 0;
  uint32_t end = (uint32_t)n * everyMs + 20000;
  for (uint32_t now = 0; now < end; now++) {
    if (now % everyMs == 0 && (int)pressedAt.size() < n) {
      uint8_t p[4];
      size_t len = proto::buildApprovalRes((uint16_t)pressedAt.size(), pressedAt.size() % 3 == 0, false, p, sizeof p);
      if (!tx.push(proto::T_APPROVAL_RES, p, len)) r.refusedPushes++;
      r.pressed += tohex(p, len) + " ";
      pressedAt.push_back(now);
    }
    ReliableMsg m;
    while (tx.due(now, m)) {
      uint8_t p[proto::RELIABLE_HEAD + proto::RELIABLE_DATA];
      up.send(s3.wire(proto::T_RELIABLE, p, proto::buildReliable(m, p, sizeof p)));
    }
    while (!up.out.empty()) {
      std::vector<uint8_t> w = up.out.front();
      up.out.pop_front();
      pc.decoder.push(w.data(), w.size(), [&](const proto::Frame& f) {
        uint8_t plain[proto::MAX_PAYLOAD];
        size_t len = 0;
        ReliableMsg got;
        if (pc.session.open(f, plain, sizeof plain, len) != proto::Session::Ok || !proto::parseReliable(plain, len, got)) return;
        if (rx.isNew(got.num)) {
          rx.take(got.num);
          r.acted += tohex(got.payload, got.len) + " ";
          if (now - pressedAt[(size_t)arrived] > r.slowest) r.slowest = now - pressedAt[(size_t)arrived];
          arrived++;
        }
        uint8_t a[2];
        down.send(pc.wire(proto::T_ACK, a, proto::buildAck(got.num, a, sizeof a)));
      });
    }
    while (!down.out.empty()) {
      std::vector<uint8_t> w = down.out.front();
      down.out.pop_front();
      s3.decoder.push(w.data(), w.size(), [&](const proto::Frame& f) {
        uint8_t plain[proto::MAX_PAYLOAD];
        size_t len = 0;
        uint16_t num = 0;
        if (s3.session.open(f, plain, sizeof plain, len) == proto::Session::Ok && proto::parseAck(plain, len, num)) tx.ack(num);
      });
    }
    if (arrived == n && tx.pending() == 0) break;
  }
  r.gaveUp = tx.gaveUp();
  return r;
}
}  // namespace

TEST(oneFrameInFiftyLostAndEveryAnswerArrivesOnce) {
  Lane up(11), down(12);
  up.lose = down.lose = 50;
  Run r = press(2000, 300, up, down);
  CHECK(up.lost >= 20 && down.lost >= 20, "frames were lost both ways");
  CHECK(r.acted == r.pressed, "every answer arrived exactly once, in order");
  CHECK(r.slowest < 3000, std::to_string(r.slowest).c_str());
  CHECK(r.gaveUp == 0 && r.refusedPushes == 0, "none was given up or found no slot");
}

TEST(lostDamagedRepeatedAndReorderedAndEveryAnswerArrivesOnce) {
  Lane up(21), down(22);
  up.lose = up.damage = up.repeat = up.hold = 50;
  down.lose = down.damage = down.repeat = down.hold = 50;
  Run r = press(2000, 300, up, down);
  CHECK(up.damaged > 0 && up.repeated > 0 && up.held > 0 && down.damaged > 0 && down.repeated > 0 && down.held > 0, "each of them happened");
  CHECK(r.acted == r.pressed, "every answer arrived exactly once, in order");
  CHECK(r.slowest < 3000, std::to_string(r.slowest).c_str());
}
