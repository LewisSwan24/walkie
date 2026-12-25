// settings.h: what the person sets on the S3 itself, how it is stored, and what a press on a row of the settings list does to it.
// Pure logic; settings_nvs.cpp keeps the bytes and main.cpp acts on the values.
#pragma once
#include <stddef.h>
#include <stdint.h>

namespace ui {
struct Settings {
  uint8_t lang;        // LANG_*
  uint8_t volume;      // 0 to 4
  uint8_t brightness;  // 0 to 4
  uint8_t sleep;       // an index into SLEEP_SEC
  uint8_t sounds;      // 0 off, 1 soft, 2 loud
  uint8_t raise;       // 1: turning the screen up wakes it
  uint8_t faceDown;    // 1: laying it face down ends the voice and the timer's ringing
  uint8_t face;        // the clock: 0 figures and the date, 1 hands, 2 large figures, 3 figures and the next reminder
  uint8_t lock;        // 1: it locks when it has been dark for a while (lock.h)
  uint16_t code;       // the pattern that opens it
  uint8_t big;         // 1: answers in large letters
  uint8_t dock;        // 1: while it charges the clock stays on, faintly, instead of going dark
  uint8_t flip;        // 1: the picture is upside down, for the other wrist
  uint8_t hour12;      // 1: 3:05 pm instead of 15:05
  uint8_t tune;        // which set of sounds: 0 bell, 1 wood, 2 low (audio.cpp)
  uint8_t night;       // 1: from 22:00 to 7:00 the screen is lit least and everything sounds softer
  uint8_t ink;         // the colour of the letters: 0 white, 1 warm, 2 green (screen.cpp)
};
Settings defaultSettings();

const uint8_t LEVELS = 5;
const uint16_t SLEEP_SEC[] = {15, 30, 60, 300, 0};  // 0: never
const uint8_t SLEEPS = sizeof(SLEEP_SEC) / sizeof(SLEEP_SEC[0]);

uint8_t speakerVolume(const Settings& s);   // for M5.Speaker, 0 to 255
uint8_t screenLevel(const Settings& s);     // for the backlight, 0 to 255
uint32_t sleepMs(const Settings& s);        // 0: never
// The same two while the battery is nearly empty.
uint8_t savingLevel(const Settings& s);
uint32_t savingSleepMs(const Settings& s);
// Whether the settings ask for the night's light and sound at this hour. A request still sounds then, only softer.
bool atNight(const Settings& s, uint8_t hour);
// The settings as they work at night: the least light, and no more than the second step of volume.
Settings nightly(const Settings& s);

// The rows of the settings. Status and Language are rows too, and so is the timer (timer.h), which is no setting. The last three open a page.
enum class Row : uint8_t { Status, Timer, Stopwatch, Volume, Brightness, Sleep, Sounds, Tune, Night, Ink, Raise, FaceDown, Face, Big, Dock, Flip, Hour12, Lock, Language, ScreenPage, SoundPage, ClockPage, COUNT };
// What is on which page, in order: one key goes down a page, so none is long.
enum class Page : uint8_t { Top, Screen, Sound, Clock };
uint8_t rowCount(Page p);
Row rowAt(Page p, uint8_t at);  // around to the first after the last
Page pageOf(Row r);             // the page a row opens, or Top for a row that opens none
const char* rowLabel(Row r);
// The value of a row as it is now, in the current language, into out (NUL-terminated).
void rowValue(const Settings& s, Row r, char* out, size_t cap);
// The next value of a row, around to the first after the last. False for Status and Timer, which are not kept here, for Lock, which asks for a
// pattern, and for a row that opens a page.
bool nextValue(Settings& s, Row r);

// The settings the PC's page can show and change, by number: 1 brightness, 2 sleep, 3 sounds, 4 raise, 5 faceDown, 6 face, 7 big, 8 dock, 9 flip, 10 hour12, 11 tune, 12 night, 13 ink.
// The key lock has none, on purpose: what can reach the page must not be able to open it.
const uint8_t NUMBERED = 13;
const uint8_t INKS = 3;
const uint8_t TUNES = 3;
uint8_t byNumber(const Settings& s, uint8_t which);
// False, and nothing changed, for a number or a value there is not.
bool setByNumber(Settings& s, uint8_t which, uint8_t value);

const size_t SETTINGS_BYTES = 19;  // a version, then the fields in order; 7 from before faceDown, 8 from before face 12 from before big, 13 from before dock 14 from before flip, 16 from before tune 17 from before night and 18 from before ink are taken too
void packSettings(const Settings& s, uint8_t out[SETTINGS_BYTES]);
// Leaves s alone and says false for bytes this firmware did not write or cannot use.
bool unpackSettings(const uint8_t* p, size_t n, Settings& s);
}  // namespace ui
