// settings_nvs.h: the S3's own settings (ui/settings.h) in NVS, beside the pairing key and the networks.
#pragma once
#include "ui/settings.h"

namespace settings_nvs {
// The stored settings, or the defaults. Creates the namespace, so that later reads of what is not there yet stay quiet.
ui::Settings load();
bool save(const ui::Settings& s);
bool firstStart();  // true once, until wipe(): nobody has seen this walkie at work yet
bool wipe();
}  // namespace settings_nvs
