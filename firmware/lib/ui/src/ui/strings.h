// strings.h: every word the S3 puts on its own screens, in Chinese and in English. What the PC sends comes in the PC's language, which
// is kept the same (CMD SET_LANG). A line is 30 cells wide (text.h), a Chinese character takes two.
#pragma once
#include <stdint.h>

namespace ui {
enum : uint8_t { LANG_ZH = 0, LANG_EN = 1 };
void setLang(uint8_t lang);  // anything but LANG_EN is Chinese
uint8_t lang();

enum class S : uint8_t {
  NotConnected, FootSwitchFw, Ready, FootTalk, Listening, FootRelease, Transcribing, Confirm, FootCancel, FootStopWork,
  FootStopPlay, FootNext, FootDone, FootKept, FootKeptLast, Error, FootClose, AllowQ, FootApproval, FootApprovalMore, FootRisky, FootArmed, KeepingNote, FootNote, FootOffline, NotesKept, Pair, Unpair, PairLine, UnpairLine,
  PairCode, SecondsToNo, FootPair, SwitchFw, Switching, SwitchFront, SwitchSide, NoWifi, RelayDown, PcOffline, PlugUsb,
  FootMenu, FootMenuWait, Settings, Volume, Brightness, Sleep, Never, Sounds, Off, Soft, Loud, Tune, TuneBell, TuneWood, TuneLow, Night, Ink, InkWhite, InkWarm, InkGreen, Raise, FaceDown, Dock, Flip, Hour12, Morning, Afternoon, Big, Face, FaceFigures, FaceHands, FaceLarge, FaceNext, Lock, Locked, LockAsks, LockNew, LockAgain, LockWrong, LockDiffer, LockWait, FootLock, On, Language, PageScreen, PageSound, PageClock, Status, Timer, Stopwatch, StopwatchOn, StopwatchHeld, TimerLeft, TimeUp,
  InfoDevice, InfoLink, InfoNext, NothingNext, InfoKeys, Battery, Charging, Uptime, Memory, Firmware, Way, WayUsb, WayRelay, WayNone, Sealed, Plain,
  ScanMe, SameNet, FootCode, Wifi, Relay, Up, Down, NotSet, Lost, KeysHelp, FootInfo, Sec, Min, Hour,
  COUNT
};
const char* tr(S id);
// The day of the week, 0 for Sunday.
const char* weekday(uint8_t day);
}  // namespace ui
