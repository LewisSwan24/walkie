// settings_nvs.cpp: see settings_nvs.h.
#include "settings_nvs.h"
#include <Preferences.h>

namespace settings_nvs {
namespace {
const char* const NS = "walkie";
const char* const KEY = "ui";
const char* const MET = "met";
}  // namespace

ui::Settings load() {
  ui::Settings s = ui::defaultSettings();
  Preferences p;
  if (!p.begin(NS, false)) return s;
  if (p.isKey(KEY)) {
    uint8_t b[ui::SETTINGS_BYTES];
    size_t n = p.getBytes(KEY, b, sizeof b);
    ui::unpackSettings(b, n, s);
  }
  p.end();
  return s;
}

bool save(const ui::Settings& s) {
  uint8_t b[ui::SETTINGS_BYTES];
  ui::packSettings(s, b);
  Preferences p;
  if (!p.begin(NS, false)) return false;
  bool ok = p.putBytes(KEY, b, sizeof b) == sizeof b;
  p.end();
  return ok;
}

bool firstStart() {
  Preferences p;
  if (!p.begin(NS, false)) return false;
  bool first = !p.isKey(MET);
  if (first) p.putUChar(MET, 1);
  p.end();
  return first;
}

bool wipe() {
  Preferences p;
  if (!p.begin(NS, false)) return false;
  if (p.isKey(MET)) p.remove(MET);
  bool ok = !p.isKey(KEY) || p.remove(KEY);
  p.end();
  return ok;
}
}  // namespace settings_nvs
