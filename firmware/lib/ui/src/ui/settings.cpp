#include "ui/settings.h"
#include <stdio.h>
#include "ui/strings.h"

namespace ui {
namespace {
const uint8_t VERSION = 1;
const uint8_t VOLUMES[LEVELS] = {60, 110, 160, 210, 255};
const uint8_t LIGHTS[LEVELS] = {30, 70, 120, 180, 255};
}  // namespace

Settings defaultSettings() { return Settings{LANG_ZH, 4, 3, 2, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}; }

uint8_t speakerVolume(const Settings& s) { return VOLUMES[s.volume < LEVELS ? s.volume : LEVELS - 1]; }
uint8_t screenLevel(const Settings& s) { return LIGHTS[s.brightness < LEVELS ? s.brightness : LEVELS - 1]; }
uint8_t savingLevel(const Settings& s) {
  Settings low = s;
  if (low.brightness > 1) low.brightness = 1;
  return screenLevel(low);
}
bool atNight(const Settings& s, uint8_t hour) { return s.night && (hour >= 22 || hour < 7); }
Settings nightly(const Settings& s) {
  Settings low = s;
  low.brightness = 0;
  if (low.volume > 1) low.volume = 1;
  return low;
}
uint32_t savingSleepMs(const Settings& s) {
  uint32_t ms = sleepMs(s);
  return ms == 0 || ms > 15000 ? 15000 : ms;
}
uint32_t sleepMs(const Settings& s) { return (uint32_t)SLEEP_SEC[s.sleep < SLEEPS ? s.sleep : SLEEPS - 1] * 1000; }

namespace {
const Row TOP[] = {Row::Status, Row::Timer, Row::Stopwatch, Row::Volume, Row::Brightness, Row::ScreenPage, Row::SoundPage, Row::ClockPage, Row::Lock, Row::Language};
const Row SCREEN[] = {Row::Sleep, Row::Raise, Row::Big, Row::Ink, Row::Night, Row::Flip};
const Row SOUND[] = {Row::Sounds, Row::Tune, Row::FaceDown};
const Row CLOCK[] = {Row::Face, Row::Hour12, Row::Dock};
struct List { const Row* rows; uint8_t n; };
template <size_t N>
List all(const Row (&rows)[N]) { return List{rows, (uint8_t)N}; }
List listOf(Page p) {
  switch (p) {
    case Page::Screen: return all(SCREEN);
    case Page::Sound: return all(SOUND);
    case Page::Clock: return all(CLOCK);
    default: return all(TOP);
  }
}
}  // namespace

uint8_t rowCount(Page p) { return listOf(p).n; }
Row rowAt(Page p, uint8_t at) {
  List l = listOf(p);
  return l.rows[at % l.n];
}
Page pageOf(Row r) { return r == Row::ScreenPage ? Page::Screen : r == Row::SoundPage ? Page::Sound : r == Row::ClockPage ? Page::Clock : Page::Top; }

const char* rowLabel(Row r) {
  switch (r) {
    case Row::ScreenPage: return tr(S::PageScreen);
    case Row::SoundPage: return tr(S::PageSound);
    case Row::ClockPage: return tr(S::PageClock);
    case Row::Status: return tr(S::Status);
    case Row::Timer: return tr(S::Timer);
    case Row::Stopwatch: return tr(S::Stopwatch);
    case Row::Volume: return tr(S::Volume);
    case Row::Brightness: return tr(S::Brightness);
    case Row::Sleep: return tr(S::Sleep);
    case Row::Sounds: return tr(S::Sounds);
    case Row::Tune: return tr(S::Tune);
    case Row::Night: return tr(S::Night);
    case Row::Ink: return tr(S::Ink);
    case Row::Raise: return tr(S::Raise);
    case Row::FaceDown: return tr(S::FaceDown);
    case Row::Face: return tr(S::Face);
    case Row::Big: return tr(S::Big);
    case Row::Dock: return tr(S::Dock);
    case Row::Flip: return tr(S::Flip);
    case Row::Hour12: return tr(S::Hour12);
    case Row::Lock: return tr(S::Lock);
    case Row::Language: return tr(S::Language);
    default: return "";
  }
}

void rowValue(const Settings& s, Row r, char* out, size_t cap) {
  if (!cap) return;
  out[0] = 0;
  switch (r) {
    case Row::ScreenPage:
    case Row::SoundPage:
    case Row::ClockPage:
      snprintf(out, cap, ">");
      break;
    case Row::Volume:
      snprintf(out, cap, "%u/%u", (unsigned)s.volume + 1, (unsigned)LEVELS);
      break;
    case Row::Brightness:
      snprintf(out, cap, "%u/%u", (unsigned)s.brightness + 1, (unsigned)LEVELS);
      break;
    case Row::Sleep: {
      uint32_t sec = sleepMs(s) / 1000;
      if (sec == 0) snprintf(out, cap, "%s", tr(S::Never));
      else if (sec < 60) snprintf(out, cap, tr(S::Sec), (unsigned)sec);
      else snprintf(out, cap, tr(S::Min), (unsigned)(sec / 60));
      break;
    }
    case Row::Sounds:
      snprintf(out, cap, "%s", tr(s.sounds == 0 ? S::Off : s.sounds == 1 ? S::Soft : S::Loud));
      break;
    case Row::Tune:
      snprintf(out, cap, "%s", tr(s.tune == 1 ? S::TuneWood : s.tune == 2 ? S::TuneLow : S::TuneBell));
      break;
    case Row::Night:
      snprintf(out, cap, "%s", tr(s.night ? S::On : S::Off));
      break;
    case Row::Ink:
      snprintf(out, cap, "%s", tr(s.ink == 1 ? S::InkWarm : s.ink == 2 ? S::InkGreen : S::InkWhite));
      break;
    case Row::Raise:
      snprintf(out, cap, "%s", tr(s.raise ? S::On : S::Off));
      break;
    case Row::FaceDown:
      snprintf(out, cap, "%s", tr(s.faceDown ? S::On : S::Off));
      break;
    case Row::Face:
      snprintf(out, cap, "%s", tr(s.face == 1 ? S::FaceHands : s.face == 2 ? S::FaceLarge : s.face == 3 ? S::FaceNext : S::FaceFigures));
      break;
    case Row::Dock:
      snprintf(out, cap, "%s", tr(s.dock ? S::On : S::Off));
      break;
    case Row::Flip:
      snprintf(out, cap, "%s", tr(s.flip ? S::On : S::Off));
      break;
    case Row::Hour12:
      snprintf(out, cap, "%s", tr(s.hour12 ? S::On : S::Off));
      break;
    case Row::Big:
      snprintf(out, cap, "%s", tr(s.big ? S::On : S::Off));
      break;
    case Row::Lock:
      snprintf(out, cap, "%s", tr(s.lock ? S::On : S::Off));
      break;
    case Row::Language:
      snprintf(out, cap, "%s", s.lang == LANG_EN ? "English" : "中文");
      break;
    default:
      break;
  }
}

bool nextValue(Settings& s, Row r) {
  switch (r) {
    case Row::Volume: s.volume = (uint8_t)((s.volume + 1) % LEVELS); return true;
    case Row::Brightness: s.brightness = (uint8_t)((s.brightness + 1) % LEVELS); return true;
    case Row::Sleep: s.sleep = (uint8_t)((s.sleep + 1) % SLEEPS); return true;
    case Row::Sounds: s.sounds = (uint8_t)((s.sounds + 1) % 3); return true;
    case Row::Tune: s.tune = (uint8_t)((s.tune + 1) % TUNES); return true;
    case Row::Night: s.night = s.night ? 0 : 1; return true;
    case Row::Ink: s.ink = (uint8_t)((s.ink + 1) % INKS); return true;
    case Row::Raise: s.raise = s.raise ? 0 : 1; return true;
    case Row::FaceDown: s.faceDown = s.faceDown ? 0 : 1; return true;
    case Row::Face: s.face = (uint8_t)((s.face + 1) % 4); return true;
    case Row::Big: s.big = s.big ? 0 : 1; return true;
    case Row::Dock: s.dock = s.dock ? 0 : 1; return true;
    case Row::Flip: s.flip = s.flip ? 0 : 1; return true;
    case Row::Hour12: s.hour12 = s.hour12 ? 0 : 1; return true;
    case Row::Language: s.lang = s.lang == LANG_EN ? LANG_ZH : LANG_EN; return true;
    default: return false;
  }
}

namespace {
struct Numbered { uint8_t Settings::*field; uint8_t values; };
const Numbered NUMBERS[NUMBERED] = {{&Settings::brightness, LEVELS}, {&Settings::sleep, SLEEPS}, {&Settings::sounds, 3}, {&Settings::raise, 2},
                                    {&Settings::faceDown, 2}, {&Settings::face, 4}, {&Settings::big, 2}, {&Settings::dock, 2}, {&Settings::flip, 2},
                                    {&Settings::hour12, 2}, {&Settings::tune, TUNES}, {&Settings::night, 2}, {&Settings::ink, INKS}};
}  // namespace

uint8_t byNumber(const Settings& s, uint8_t which) { return which >= 1 && which <= NUMBERED ? s.*NUMBERS[which - 1].field : 0; }

bool setByNumber(Settings& s, uint8_t which, uint8_t value) {
  if (which < 1 || which > NUMBERED || value >= NUMBERS[which - 1].values) return false;
  s.*NUMBERS[which - 1].field = value;
  return true;
}

void packSettings(const Settings& s, uint8_t out[SETTINGS_BYTES]) {
  const uint8_t b[SETTINGS_BYTES] = {VERSION, s.lang, s.volume, s.brightness, s.sleep, s.sounds, s.raise, s.faceDown, s.face, s.lock, (uint8_t)s.code, (uint8_t)(s.code >> 8), s.big, s.dock, s.flip, s.hour12, s.tune, s.night, s.ink};
  for (size_t i = 0; i < SETTINGS_BYTES; i++) out[i] = b[i];
}

bool unpackSettings(const uint8_t* p, size_t n, Settings& s) {
  if ((n != 7 && n != 8 && n != 12 && n != 13 && n != 14 && n != 16 && n != 17 && n != 18 && n != SETTINGS_BYTES) || p[0] != VERSION) return false;
  uint8_t faceDown = n > 7 ? p[7] : defaultSettings().faceDown;
  uint8_t face = n > 8 ? p[8] : 0, lock = n > 8 ? p[9] : 0;
  uint8_t big = n > 12 ? p[12] : 0, dock = n > 13 ? p[13] : 0, flip = n > 14 ? p[14] : 0, hour12 = n > 14 ? p[15] : 0, tune = n > 16 ? p[16] : 0, night = n > 17 ? p[17] : 0, ink = n > 18 ? p[18] : 0;
  uint16_t code = n > 8 ? (uint16_t)(p[10] | p[11] << 8) : 0;
  if (p[1] > LANG_EN || p[2] >= LEVELS || p[3] >= LEVELS || p[4] >= SLEEPS || p[5] > 2 || p[6] > 1 || faceDown > 1 || face > 3 || lock > 1 || code > 0x0FFF || big > 1 || dock > 1 || flip > 1 || hour12 > 1 || tune >= TUNES || night > 1 || ink >= INKS) return false;
  s = Settings{p[1], p[2], p[3], p[4], p[5], p[6], faceDown, face, lock, code, big, dock, flip, hour12, tune, night, ink};
  return true;
}
}  // namespace ui
