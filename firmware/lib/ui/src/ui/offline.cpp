#include "ui/offline.h"
#include "ui/strings.h"

namespace ui {
const char* offlineHint(const proto::LinkView& v) {
  switch (proto::offlineReason(v)) {
    case proto::LINK_ONLINE:
      return "";
    case proto::LINK_NO_WIFI:
      return tr(S::NoWifi);
    case proto::LINK_RELAY_DOWN:
      return tr(S::RelayDown);
    default:
      return tr(v.netWanted ? S::PcOffline : S::PlugUsb);
  }
}

const char* offlineName(uint8_t reason) {
  switch (reason) {
    case proto::LINK_ONLINE:
      return "online";
    case proto::LINK_NO_WIFI:
      return "no-wifi";
    case proto::LINK_RELAY_DOWN:
      return "relay-down";
    case proto::LINK_PC_OFFLINE:
      return "pc-offline";
    default:
      return "?";
  }
}
}  // namespace ui
