#pragma once
// DS18B20 on GPIO33. Power it from 3.3 V and fit 4.7 kΩ from DQ to 3.3 V.
// Bit slots are in ds18b20.cpp so their IRAM literals stay in range.
#include "room_sample.h"
#include <Arduino.h>

namespace DsBus {
constexpr uint8_t PIN = 33;
bool reset();
void writeByte(uint8_t value);
uint8_t readByte();
uint8_t readBit();
}

class Ds18b20 {
public:
    RoomSample sample;

    void begin(uint8_t pin) {
        (void)pin; // The room-sensor setting always selects GPIO33.
        pinMode(DsBus::PIN, INPUT_PULLUP);
        converting = false;
        started = true;
        nextMs = millis();
        sample.clear();
    }

    void tick() {
        if (!started) return;
        const uint32_t now = millis();
        if ((int32_t)(now - nextMs) < 0) return;

        if (!converting) {
            if (!DsBus::reset()) {
                sample.fails++;
                nextMs = now + 3000;
                return;
            }
            DsBus::writeByte(0xCC); // Skip ROM. One sensor on this pin.
            DsBus::writeByte(0x44); // Convert T. It finishes inside the sensor.
            converting = true;
            nextMs = now + 800; // 12-bit conversion is at most 750 ms
            return;
        }

        converting = false;
        nextMs = now + 2200; // a published sample about every 3 s, same as the DHT22
        if (!DsBus::readBit() || !DsBus::reset()) {
            sample.fails++;
            return;
        }
        DsBus::writeByte(0xCC);
        DsBus::writeByte(0xBE);
        uint8_t scratch[9];
        for (uint8_t i = 0; i < sizeof scratch; i++) scratch[i] = DsBus::readByte();
        float t = NAN;
        if (!ds18ScratchCelsius(scratch, t)) {
            sample.fails++;
            return;
        }
        sample.push(t, NAN, now, false);
    }

private:
    uint32_t nextMs = 0;
    bool converting = false;
    bool started = false;
};
