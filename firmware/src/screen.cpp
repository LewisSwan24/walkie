// screen.cpp: see screen.h.
#include "screen.h"
#include <M5Unified.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#include "proto/messages.h"
#include "ui/strings.h"
#include "ui/text.h"

namespace screen {
namespace {
const int W = 240, H = 135;
const int HEADER_H = 16, BODY_Y = 19, ROW = 16, FOOTER_Y = 119;
const int SNAP_ROWS = 2;  // rows to a chunk: 960 bytes of pixels

const uint16_t BLACK = 0x0000, WHITE = 0xFFFF, GREY = 0x8410, DIM = 0x4208;
const uint16_t NAVY = 0x0010, GREEN = 0x03A0, AMBER = 0xFBE0, BLUE = 0x0338, RED = 0xC000, MAGENTA = 0x8010;
const uint16_t INK[] = {WHITE, 0xFE92, 0xA7F4};
uint16_t ink = WHITE;  // the letters under the header, as they chose them

M5Canvas canvas(&M5.Display);
bool ready = false;
bool haveSig = false;
uint8_t lit = 0;
uint32_t lastSig = 0;
bool frozen = false;  // a snapshot is being sent: the canvas must not change under it
int snapIndex = 0;

// What moves by itself: the voice while it is heard, a line while Claude works, the dots while words are made of what was said.
const int WAVE = 58;            // bars, 4 pixels apart: about three seconds
const uint32_t WAVE_MS = 50, WORK_MS = 200, DOTS_MS = 400;
uint8_t wave[WAVE] = {0};       // the newest last
uint32_t waveAt = 0, listenAt = 0;
bool listening = false;
char power[12] = "";            // the battery for the header, which draws the symbol beside it
uint8_t charge = 0;
bool plugged = false;

void hear(const ui::View& v, const Extras& x, uint32_t now) {
  bool on = v.screen == ui::Screen::Listening;
  if (on && !listening) {
    memset(wave, 0, sizeof wave);
    listenAt = waveAt = now;
  }
  listening = on;
  if (!on || now - waveAt < WAVE_MS) return;
  waveAt = now;
  memmove(wave, wave + 1, WAVE - 1);
  wave[WAVE - 1] = x.micLevel;
}

uint32_t mix(uint32_t h, const void* p, size_t n) {
  const uint8_t* b = (const uint8_t*)p;
  for (size_t i = 0; i < n; i++) h = (h ^ b[i]) * 16777619u;
  return h;
}
uint32_t mix(uint32_t h, uint32_t v) { return mix(h, &v, sizeof v); }

// Everything that is drawn goes into the hash, so a frame that would look the same is not drawn again.
uint32_t signature(const ui::View& v, const Extras& x) {
  uint32_t h = 2166136261u;
  h = mix(h, (uint32_t)v.screen);
  h = mix(h, (uint32_t)v.big);
  h = mix(h, v.project, strlen(v.project));
  h = mix(h, v.tool, strlen(v.tool));
  h = mix(h, (uint32_t)v.nLines);
  for (uint8_t i = 0; i < v.nLines; i++) h = mix(h, v.text + v.lines[i].start, v.lines[i].len);
  h = mix(h, (uint32_t)(v.more | v.switching << 1 | x.playing << 2 | v.hasElapsed << 3));
  h = mix(h, (uint32_t)v.kept << 24 | (uint32_t)v.keptAt << 16 | (uint32_t)v.page << 8 | v.pages);
  h = mix(h, v.hasElapsed ? v.elapsedMs / 1000 : 0);
  h = mix(h, v.screen == ui::Screen::PairConfirm ? (uint32_t)v.pairOp << 16 | (v.pairLeftMs + 999) / 1000 : 0);
  h = mix(h, (uint32_t)x.battery);
  h = mix(h, (uint32_t)x.ink << 2 | (uint32_t)ui::lang() << 1 | (uint32_t)x.charging);
  if (v.screen == ui::Screen::Offline) h = mix(h, x.offline, strlen(x.offline));
  if (v.screen == ui::Screen::Offline || v.screen == ui::Screen::Idle) h = mix(mix(h, x.time, strlen(x.time)), x.date, strlen(x.date));
  if (v.screen == ui::Screen::Offline || v.screen == ui::Screen::Idle) h = mix(h, (v.timerLeftMs + 999) / 1000 << 1 | (uint32_t)v.timerUp);
  if (v.screen == ui::Screen::Idle || v.screen == ui::Screen::Working) h = mix(h, v.note, strlen(v.note));
  if (v.screen == ui::Screen::Locked) {
    h = mix(mix(h, x.time, strlen(x.time)), x.date, strlen(x.date));
    h = mix(h, (v.timerLeftMs + 999) / 1000 << 1 | (uint32_t)v.timerUp);
    h = mix(h, (uint32_t)v.lock | (uint32_t)v.lockKeys << 4 | (uint32_t)v.lockWrong << 8 | (uint32_t)v.lockAsks << 9 | (v.lockWaitMs + 999) / 1000 << 10);
  }
  h = mix(h, (uint32_t)v.face | (uint32_t)v.bar << 8 | (uint32_t)v.colour << 16);
  h = mix(h, v.alarm, strlen(v.alarm));
  if (v.face == 3) h = mix(h, x.next, strlen(x.next));
  if (v.watchOn && (v.screen == ui::Screen::Offline || v.screen == ui::Screen::Idle || v.screen == ui::Screen::Locked)) h = mix(h, v.watchS << 2 | (uint32_t)v.watchHeld << 1 | 1u);
  if (v.screen == ui::Screen::Approval) h = mix(h, (uint32_t)v.risky << 1 | (uint32_t)v.armed);
  if (v.screen == ui::Screen::PairConfirm) h = mix(h, v.pairCode, strlen(v.pairCode));
  if (v.screen == ui::Screen::Code) h = mix(mix(h, v.code, strlen(v.code)), v.title, strlen(v.title));
  if (v.screen == ui::Screen::Info) h = mix(mix(h, (uint32_t)v.infoPage), x.info, sizeof x.info);
  if (v.screen == ui::Screen::Menu) {
    h = mix(mix(h, v.title, strlen(v.title)), (uint32_t)v.menuAt << 16 | (uint32_t)v.menuCount << 8 | (uint32_t)v.waiting);
    for (uint8_t i = 0; i < v.nRows; i++) {
      const ui::MenuRow& row = v.rows[i];
      h = mix(mix(h, row.label, strlen(row.label)), row.detail, strlen(row.detail));
      h = mix(h, (uint32_t)row.selected << 1 | (uint32_t)row.mark);
    }
  }
  if (v.screen == ui::Screen::Listening) h = mix(mix(h, wave, sizeof wave), (uint32_t)v.noteTake | (uint32_t)x.noteLeft << 1 | (millis() - listenAt) / 1000 << 9);
  if (v.screen == ui::Screen::Working && v.bar == ui::NO_BAR) h = mix(h, millis() / WORK_MS);
  if (v.screen == ui::Screen::Transcribing) h = mix(h, millis() / DOTS_MS);
  return h;
}

void put(int x, int y, const char* s, size_t n, uint16_t color) {
  char buf[160];
  if (n > sizeof buf - 1) n = sizeof buf - 1;
  memcpy(buf, s, n);
  buf[n] = 0;
  canvas.setTextColor(color);
  canvas.drawString(buf, x, y);
}
void put(int x, int y, const char* s, uint16_t color) { put(x, y, s, strlen(s), color); }

void centered(int y, const char* s, uint16_t color, int size) {
  canvas.setTextSize(size);
  canvas.setTextColor(color);
  canvas.setTextDatum(top_center);
  canvas.drawString(s, W / 2, y);
  canvas.setTextDatum(top_left);
  canvas.setTextSize(1);
}

// A header bar with the title clipped so that the right-hand part always fits.
void header(uint16_t bar, const char* left, const char* right) {
  canvas.fillRect(0, 0, W, HEADER_H, bar);
  char shown[96];
  bool symbol = right == power;
  size_t rightCells = ui::cells(right, strlen(right)) + (symbol ? 3 : 0);
  size_t room = ui::COLS > rightCells + 1 ? ui::COLS - rightCells - 1 : 0;
  size_t n = ui::clip(left, strlen(left), (uint8_t)room, shown, sizeof shown);
  put(2, 0, shown, n, WHITE);
  canvas.setTextDatum(top_right);
  canvas.setTextColor(WHITE);
  canvas.drawString(right, W - (symbol ? 23 : 2), 0);
  canvas.setTextDatum(top_left);
  if (!symbol) return;
  const int bx = W - 20, by = 4;
  canvas.drawRect(bx, by, 16, 9, WHITE);
  canvas.fillRect(bx + 16, by + 3, 2, 3, WHITE);
  int full = charge >= 100 ? 12 : charge * 12 / 100;
  if (full < 1) full = 1;
  canvas.fillRect(bx + 2, by + 2, full, 5, plugged ? 0x07E0 : charge <= 20 ? AMBER : WHITE);
}

// Nobody knows how long it takes: a light that goes along the line under the header, so that it is seen to be at work.
void sweep(uint16_t color) {
  canvas.fillRect(0, HEADER_H, W, 2, 0x2104);
  const int wide = 48;
  int at = (int)(millis() / WORK_MS * 12 % (W + wide)) - wide;
  int from = at < 0 ? 0 : at, to = at + wide > W ? W : at + wide;
  if (to > from) canvas.fillRect(from, HEADER_H, to - from, 2, color);
}

// A thin line between the header and the text, `full` of it filled.
void bar(uint8_t full, uint16_t color) {
  if (full == ui::NO_BAR) return;
  canvas.fillRect(0, HEADER_H, W, 2, 0x2104);
  canvas.fillRect(0, HEADER_H, full, 2, color);
}

void footer(const char* hint) { put(0, FOOTER_Y, hint, GREY); }

// What an edit takes away and what it puts there, told apart: the colour of the line that `start` lies in. The first line, the file, has none.
uint16_t editColour(const char* text, uint16_t start, uint16_t color) {
  uint16_t p = start;
  while (p > 0 && text[p - 1] != '\n') p--;
  if (p == 0 || text[p + 1] != ' ') return color;
  return text[p] == '-' ? 0xFBAE : text[p] == '+' ? 0x7F11 : color;
}

void body(const ui::View& v, uint16_t color) {
  bool edit = v.screen == ui::Screen::Approval && !strncmp(v.tool, "Edit", 4);
  if (v.big) {
    const int row = ui::BODY_LINES * ROW / ui::BIG_LINES;
    canvas.setFont(&fonts::efontCN_24);
    for (uint8_t i = 0; i < v.nLines; i++) put(0, BODY_Y + i * row, v.text + v.lines[i].start, v.lines[i].len, color);
    canvas.setFont(&fonts::efontCN_16);
    return;
  }
  for (uint8_t i = 0; i < v.nLines; i++) put(0, BODY_Y + i * ROW, v.text + v.lines[i].start, v.lines[i].len, edit ? editColour(v.text, v.lines[i].start, color) : color);
}

void elapsedText(uint32_t ms, char* out, size_t cap) {
  uint32_t s = ms / 1000;
  if (s < 60) snprintf(out, cap, "%us", (unsigned)s);
  else snprintf(out, cap, "%um%02us", (unsigned)(s / 60), (unsigned)(s % 60));
}

void clipped(int x, int y, const char* s, size_t cells, uint16_t color);

// The time in large figures, or `word` while the PC has not said what time it is.
void hand(int x, int y, float turn, int length, int width, uint16_t color) {
  float a = turn * 6.2831853f;
  canvas.drawWideLine(x, y, x + (int)lroundf(sinf(a) * length), y - (int)lroundf(cosf(a) * length), width, color);
}

// A dial at the left, and the date, a word and the timer beside it.
void dial(const Extras& x, const char* word, const char* timer, bool up) {
  unsigned h = 0, m = 0;
  if (sscanf(x.time, "%u:%u", &h, &m) != 2) return;
  const int cx = 62, cy = 55, r = 35;
  canvas.drawCircle(cx, cy, r, GREY);
  for (int i = 0; i < 12; i++) {
    float a = i * 6.2831853f / 12;
    int in = i % 3 ? r - 4 : r - 7;
    canvas.drawLine(cx + (int)lroundf(sinf(a) * in), cy - (int)lroundf(cosf(a) * in), cx + (int)lroundf(sinf(a) * (r - 2)), cy - (int)lroundf(cosf(a) * (r - 2)), i % 3 ? GREY : ink);
  }
  hand(cx, cy, (h % 12 + m / 60.0f) / 12, 18, 2, ink);
  hand(cx, cy, m / 60.0f, 28, 1, ink);
  canvas.fillCircle(cx, cy, 2, AMBER);
  put(116, 30, x.date, ink);
  clipped(116, 50, word, 15, GREY);
  if (timer[0]) clipped(116, 70, timer, 15, up ? RED : AMBER);
}

void clockFace(const ui::View& v, const Extras& x, const char* word) {
  char timer[96] = "";
  if (v.timerUp && v.alarm[0]) ui::clip(v.alarm, strlen(v.alarm), ui::COLS, timer, sizeof timer);
  else if (v.timerUp) snprintf(timer, sizeof timer, "%s", ui::tr(ui::S::TimeUp));
  else if (v.timerLeftMs) snprintf(timer, sizeof timer, ui::tr(ui::S::TimerLeft), (unsigned)((v.timerLeftMs + 999) / 60000), (unsigned)((v.timerLeftMs + 999) / 1000 % 60));
  else if (v.watchOn) snprintf(timer, sizeof timer, ui::tr(v.watchHeld ? ui::S::StopwatchHeld : ui::S::StopwatchOn), (unsigned)(v.watchS / 60), (unsigned)(v.watchS % 60));
  if (!x.time[0]) {
    centered(36, word, ink, 2);
    if (timer[0]) centered(72, timer, v.timerUp ? RED : AMBER, 1);
    return;
  }
  if (v.face == 1) return dial(x, word, timer, v.timerUp);
  bool large = v.face == 2 && !timer[0];
  canvas.setFont(&fonts::FreeSansBold24pt7b);
  if (large) canvas.setTextSize(1.7f);
  canvas.setTextColor(ink);
  canvas.setTextDatum(middle_center);
  canvas.drawString(x.time, W / 2, large ? 54 : 46);
  canvas.setTextSize(1);
  canvas.setTextDatum(top_left);
  canvas.setFont(&fonts::efontCN_16);
  if (large) return;
  char line[64];
  if (v.face == 3 && x.next[0]) {
    char next[96];
    ui::clip(x.next, strlen(x.next), ui::COLS, next, sizeof next);
    centered(72, timer[0] ? timer : next, v.timerUp ? RED : timer[0] ? AMBER : ink, 1);
    return;
  }
  snprintf(line, sizeof line, "%s  %s", x.date, word);
  char fits[64];
  ui::clip(line, strlen(line), ui::COLS, fits, sizeof fits);
  centered(72, timer[0] ? timer : fits, v.timerUp ? RED : timer[0] ? AMBER : GREY, 1);
}

void clipped(int x, int y, const char* s, size_t cells, uint16_t color) {
  char shown[96];
  size_t n = ui::clip(s, strlen(s), (uint8_t)cells, shown, sizeof shown);
  put(x, y, shown, n, color);
}

// The rows of a list: a dot for an item with news, the label, and its value at the right-hand end.
void menu(const ui::View& v) {
  bool longer = v.menuCount > v.nRows && v.nRows;
  if (longer) {  // where in the list this is
    int area = v.nRows * ROW, tall = area * v.nRows / v.menuCount;
    if (tall < 10) tall = 10;
    canvas.fillRect(W - 2, BODY_Y, 2, area, 0x2104);
    canvas.fillRect(W - 2, BODY_Y + (area - tall) * v.menuAt / (v.menuCount - 1), 2, tall, GREY);
  }
  for (uint8_t i = 0; i < v.nRows; i++) {
    const ui::MenuRow& row = v.rows[i];
    int y = BODY_Y + i * ROW;
    if (row.text) {
      clipped(0, y, row.label, ui::COLS, AMBER);
      continue;
    }
    if (row.selected) canvas.fillRect(0, y, longer ? W - 3 : W, ROW, BLUE);
    if (row.mark) canvas.fillCircle(3, y + ROW / 2, 2, AMBER);
    size_t right = ui::cells(row.detail, strlen(row.detail));
    size_t room = ui::COLS - 1 > right + 1 ? ui::COLS - 1 - (right ? right + 1 : 0) : 0;
    clipped(8, y, row.label, room, ink);
    if (!right) continue;
    canvas.setTextDatum(top_right);
    canvas.setTextColor(row.selected ? ink : GREY);
    canvas.drawString(row.detail, W - (longer ? 5 : 2), y);
    canvas.setTextDatum(top_left);
  }
}

void render(const ui::View& v, const Extras& x) {
  using ui::S;
  using ui::tr;
  ink = INK[x.ink < sizeof INK / sizeof INK[0] ? x.ink : 0];
  canvas.fillScreen(BLACK);
  snprintf(power, sizeof power, x.charging ? "+%u" : "%u", (unsigned)x.battery);
  charge = x.battery;
  plugged = x.charging;
  const char* right = power;
  const char* project = v.project[0] ? v.project : "walkie";
  // The project's own colour. None of them is near the colours of a request, of listening or of pairing.
  static const uint16_t MINE[] = {NAVY, 0x0AAC, 0x494F, 0x59C3, 0x3A2A, 0x4282};
  const uint16_t mine = MINE[v.colour < sizeof MINE / sizeof MINE[0] ? v.colour : 0];
  switch (v.screen) {
    case ui::Screen::Offline:
      header(RED, x.time[0] ? tr(S::NotConnected) : "walkie", right);
      bar(v.bar, AMBER);
      clockFace(v, x, x.time[0] ? "" : tr(S::NotConnected));
      centered(94, x.offline, GREY, 1);
      footer(tr(S::FootOffline));
      break;
    case ui::Screen::Idle:
      header(mine, project, right);
      bar(v.bar, AMBER);
      clockFace(v, x, tr(S::Ready));
      if (v.note[0]) {
        char note[96];
        ui::clip(v.note, strlen(v.note), ui::COLS, note, sizeof note);
        centered(94, note, AMBER, 1);
      }
      footer(tr(S::FootTalk));
      break;
    case ui::Screen::Locked: {
      bool shut = v.lock == ui::Lock::Shut;
      header(v.lockAsks ? AMBER : NAVY, tr(v.lockAsks ? S::LockAsks : shut ? S::Locked : S::Lock), right);
      if (shut) bar(v.bar, AMBER);
      if (shut) clockFace(v, x, "");
      else centered(44, tr(v.lock == ui::Lock::LearnAgain ? S::LockAgain : S::LockNew), ink, 1);
      for (int i = 0; i < ui::LOCK_KEYS; i++) {
        int at = W / 2 + (i * 2 - ui::LOCK_KEYS + 1) * 9;
        if (i < v.lockKeys) canvas.fillCircle(at, 102, 4, ink);
        else canvas.drawCircle(at, 102, 4, GREY);
      }
      char line[48];
      if (v.lockWaitMs) snprintf(line, sizeof line, tr(S::LockWait), (unsigned)((v.lockWaitMs + 999) / 1000));
      footer(v.lockWaitMs ? line : tr(v.lockWrong ? (shut ? S::LockWrong : S::LockDiffer) : S::FootLock));
      break;
    }
    case ui::Screen::Listening: {
      char left[16];
      snprintf(left, sizeof left, "%us", (unsigned)x.noteLeft);
      header(v.noteTake ? AMBER : GREEN, tr(v.noteTake ? S::KeepingNote : S::Listening), v.noteTake ? left : right);
      for (int i = 0; i < WAVE; i++) {
        int level = wave[i] > 110 ? 110 : wave[i];  // 110 of 255 is about 43% of full scale
        int half = 1 + level * 32 / 110;
        canvas.fillRect(4 + i * 4, 62 - half, 3, half * 2, v.noteTake ? AMBER : ink);
      }
      char spoken[16];
      snprintf(spoken, sizeof spoken, "%u:%02u", (unsigned)((millis() - listenAt) / 60000), (unsigned)((millis() - listenAt) / 1000 % 60));
      if (!v.noteTake) centered(101, spoken, GREY, 1);
      footer(tr(v.noteTake ? S::FootNote : S::FootRelease));
      break;
    }
    case ui::Screen::Transcribing:
      header(mine, project, right);
      centered(40, tr(S::Transcribing), ink, 2);
      for (int i = 0; i < 3; i++) canvas.fillCircle(W / 2 - 14 + i * 14, 88, 3, (int)(millis() / DOTS_MS % 3) == i ? ink : DIM);
      break;
    case ui::Screen::Confirm:
      header(AMBER, tr(S::Confirm), right);
      body(v, ink);
      footer(tr(S::FootCancel));
      break;
    case ui::Screen::Working: {
      char el[16] = "";
      if (v.hasElapsed) elapsedText(v.elapsedMs, el, sizeof el);
      header(mine, project, el);
      if (v.bar == ui::NO_BAR) sweep(GREEN);
      else bar(v.bar, GREEN);
      body(v, ink);
      if (v.note[0] && v.nLines < ui::BODY_LINES) clipped(0, BODY_Y + (ui::BODY_LINES - 1) * ROW, v.note, ui::COLS, AMBER);
      footer(tr(S::FootStopWork));
      break;
    }
    case ui::Screen::Reply: {
      char pg[16];
      snprintf(pg, sizeof pg, "%u/%u", (unsigned)v.page + 1, (unsigned)v.pages);
      if (v.kept) {  // which answer it is comes first, then its page
        char which[32];
        if (v.pages > 1) snprintf(which, sizeof which, "%u/%u  %s", (unsigned)v.keptAt + 1, (unsigned)v.kept, pg);
        else snprintf(which, sizeof which, "%u/%u", (unsigned)v.keptAt + 1, (unsigned)v.kept);
        header(DIM, project, which);
        body(v, ink);
        footer(tr(v.keptAt + 1 < v.kept ? S::FootKept : S::FootKeptLast));
        break;
      }
      header(mine, project, v.pages > 1 ? pg : right);
      body(v, ink);
      footer(tr(x.playing ? S::FootStopPlay : v.page + 1 < v.pages ? S::FootNext : S::FootDone));
      break;
    }
    case ui::Screen::Error:
      header(RED, tr(S::Error), right);
      body(v, ink);
      footer(tr(S::FootClose));
      break;
    case ui::Screen::Approval: {
      char title[96], pg[16] = "";
      snprintf(title, sizeof title, tr(S::AllowQ), v.tool);
      if (v.pages > 1) snprintf(pg, sizeof pg, "%u/%u", (unsigned)v.page + 1, (unsigned)v.pages);
      header(v.risky ? RED : AMBER, title, pg);
      bar(v.bar, ink);
      body(v, ink);
      if (v.more) put(0, BODY_Y + ui::APPROVAL_LINES * ROW, "…", GREY);
      footer(tr(v.armed ? S::FootArmed : v.risky ? S::FootRisky : v.pages > 1 ? S::FootApprovalMore : S::FootApproval));
      break;
    }
    case ui::Screen::PairConfirm: {
      char line[48];
      bool forget = v.pairOp == proto::PAIR_FORGET;
      header(MAGENTA, tr(forget ? S::Unpair : S::Pair), right);
      put(0, BODY_Y, tr(forget ? S::UnpairLine : S::PairLine), ink);
      if (v.pairCode[0]) {
        put(0, BODY_Y + ROW, tr(S::PairCode), ink);
        centered(BODY_Y + ROW * 2 + 2, v.pairCode, ink, 2);
      }
      snprintf(line, sizeof line, tr(S::SecondsToNo), (unsigned)((v.pairLeftMs + 999) / 1000));
      put(0, BODY_Y + ROW * 5 - 4, line, GREY);
      footer(tr(S::FootPair));
      break;
    }
    case ui::Screen::SwitchConfirm:
      header(MAGENTA, tr(S::SwitchFw), right);
      if (v.switching) {
        centered(40, tr(S::Switching), ink, 2);
      } else {
        put(0, BODY_Y, tr(S::SwitchFront), ink);
        put(0, BODY_Y + ROW, tr(S::SwitchSide), GREY);
      }
      break;
    case ui::Screen::Menu: {
      char at[16];
      snprintf(at, sizeof at, "%u/%u", (unsigned)v.menuAt + 1, (unsigned)v.menuCount);
      header(NAVY, v.title, at);
      menu(v);
      footer(tr(v.waiting ? S::FootMenuWait : S::FootMenu));
      break;
    }
    case ui::Screen::Code: {
      canvas.fillRect(0, 0, H, H, WHITE);  // a code is read by its contrast
      canvas.qrcode(v.code, 4, 4, H - 8, 3);  // it takes a larger version by itself when the text needs one
      uint8_t cells = (uint8_t)((W - H - 6) / 8);
      ui::Line lines[7];
      const char* parts[] = {v.title, tr(S::ScanMe), tr(S::SameNet)};
      int y = 2;
      for (const char* part : parts) {
        size_t n = ui::wrap(part, strlen(part), cells, lines, 7);
        for (size_t i = 0; i < n && y < H - ROW; i++, y += ROW) put(H + 6, y, part + lines[i].start, lines[i].len, part == v.title ? ink : GREY);
        y += 4;
      }
      put(H + 6, FOOTER_Y, tr(S::FootCode), GREY);
      break;
    }
    case ui::Screen::Info: {
      static const S TITLES[ui::INFO_PAGES] = {S::InfoDevice, S::InfoLink, S::InfoNext, S::InfoKeys};
      char at[16];
      snprintf(at, sizeof at, "%u/%u", (unsigned)v.infoPage + 1, (unsigned)ui::INFO_PAGES);
      header(NAVY, tr(TITLES[v.infoPage]), at);
      for (uint8_t i = 0; i < INFO_LINES; i++) clipped(0, BODY_Y + i * ROW, x.info[i], ui::COLS, ink);
      footer(tr(S::FootInfo));
      break;
    }
  }
}
}  // namespace

bool begin() {
  canvas.setPsram(true);
  canvas.setColorDepth(16);
  canvas.setFont(&fonts::efontCN_16);
  ready = canvas.createSprite(W, H) != nullptr;
  return ready;
}

void light(uint8_t level) {
  if (level == lit) return;
  if (lit == 0) haveSig = false;
  lit = level;
  M5.Display.setBrightness(level);
}

void turn(bool over) {
  uint8_t want = over ? 1 : 3;
  if (M5.Display.getRotation() == want) return;
  M5.Display.setRotation(want);
  haveSig = false;  // all of it is drawn anew
}

void draw(const ui::View& v, const Extras& x) {
  if (!ready || frozen || lit == 0) return;
  hear(v, x, millis());
  uint32_t sig = signature(v, x);
  if (haveSig && sig == lastSig) return;
  haveSig = true;
  lastSig = sig;
  render(v, x);
  M5.Display.startWrite();
  canvas.pushSprite(0, 0);
  M5.Display.endWrite();
}

bool snapStart() {
  if (!ready) return false;
  frozen = true;
  snapIndex = 0;
  return true;
}

bool snapNext(uint8_t* out, size_t cap, size_t& len) {
  const int count = (H + SNAP_ROWS - 1) / SNAP_ROWS;
  len = 0;
  if (!frozen) return false;
  if (snapIndex >= count) {
    frozen = false;
    haveSig = false;  // the next draw repaints, whatever it was
    return false;
  }
  int y = snapIndex * SNAP_ROWS;
  int rows = H - y < SNAP_ROWS ? H - y : SNAP_ROWS;
  static uint8_t rgb[W * SNAP_ROWS * 3];
  static uint8_t px[W * SNAP_ROWS * 2];
  // M5GFX calls the 24-bit type bgr888_t but lays it out r, g, b; gate H showed red and blue swapped when it was read as b, g, r
  canvas.readRectRGB(0, y, W, rows, rgb);
  for (int i = 0; i < W * rows; i++) {
    uint16_t c = (uint16_t)(((rgb[i * 3] & 0xF8) << 8) | ((rgb[i * 3 + 1] & 0xFC) << 3) | (rgb[i * 3 + 2] >> 3));
    px[i * 2] = (uint8_t)(c & 0xFF);
    px[i * 2 + 1] = (uint8_t)(c >> 8);
  }
  len = proto::buildSnapChunk((uint16_t)snapIndex, (uint16_t)count, W, H, px, (size_t)W * rows * 2, out, cap);
  snapIndex++;
  return len > 0;
}

}  // namespace screen
