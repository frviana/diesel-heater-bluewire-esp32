#pragma once

#include "board_profile.h"
#include <Arduino.h>

namespace BlueWire {
constexpr int DATA_PIN = kBluePin;

enum class FrameDirection : uint8_t { DisplayRx, HeaterRx, ControllerTx };
struct TraceFrame {
    uint32_t uptimeMs;
    uint16_t code;
    FrameDirection direction;
};

bool begin(int pollSeconds, bool listenOnly = false, bool trace = false);
void setTrace(bool enabled);
bool readTrace(TraceFrame &frame);
uint32_t traceDrops();
bool command(const String &text);
bool readStatus(char (&line)[120]);
bool readEvent(char (&line)[120]);
uint32_t badFrames();
}
