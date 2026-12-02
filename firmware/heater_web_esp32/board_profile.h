#pragma once
// The chip target has to be known here. A .cpp file that includes this header
// before Arduino.h would otherwise lock in the classic pins, then compile the
// ESP32-C5 driver against GPIO33 and GPIO27.
#if __has_include(<sdkconfig.h>)
#include <sdkconfig.h>
#endif
// The firmware build selects the board. A Settings control cannot change the
// CPU. Classic ESP32 pins stay as they are. The ESP32-C5 header that matches
// the ESP32-S3-DevKitC-1 pinout uses different pins.
//
// On that C5 board, GPIO27 is the onboard RGB LED and a boot strapping pin.
// It must be high at reset, so the blue wire does not use it. GPIO28 is the
// BOOT pin. GPIO13 and GPIO14 are USB. GPIO11 and GPIO12 are the serial console.

#if defined(CONFIG_IDF_TARGET_ESP32C5)
#define HEATER_BOARD_ESP32C5 1
#define HEATER_BOARD_ID "esp32-c5"
#define HEATER_BOARD_LABEL "ESP32-C5"
#define HEATER_RGB_SHOW 0
static constexpr int kBluePin = 23;
static constexpr int kDhtPin = 6;
static constexpr int kDsPin = 10;
#else
#define HEATER_BOARD_ESP32C5 0
#define HEATER_BOARD_ID "esp32"
#define HEATER_BOARD_LABEL "ESP32"
#define HEATER_RGB_SHOW 1
static constexpr int kBluePin = 27;
static constexpr int kDhtPin = 32;
static constexpr int kDsPin = 33;
#endif
