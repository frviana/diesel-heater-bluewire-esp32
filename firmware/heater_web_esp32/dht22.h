// ============================================================================
//  ROOM SENSOR - DHT22 / AM2302
//  Wiring: + to 3.3V (not 5V - the data line would then sit at 5V), - to GND,
//  data/out to DHT_PIN. 3-pin modules have their pull-up built in; a bare
//  4-pin sensor needs 10k from data to 3.3V. Keep the cable under ~2 m at 3.3V.
//  Reads every 3 s. Junk readings and the median live in room_sample.h,
//  shared with the DS18B20 so both sensors feed the thermostat the same way.
//
//  The classic ESP32 uses Adafruit's DHT sensor library. That library turns
//  interrupts off and then polls digitalRead for up to one millisecond of CPU
//  cycles. On the single-core ESP32-C5 that poll trips the interrupt watchdog
//  when the sensor does not answer, so the C5 build times each pulse itself
//  and gives up after 1 ms.
// ============================================================================
#pragma once
#include "room_sample.h"
#include "board_profile.h"

#if HEATER_BOARD_ESP32C5
#include "hal/gpio_ll.h"
#include "esp_cpu.h"
#include "esp_rom_sys.h"

class RoomSensor {
public:
    RoomSample sample;

    void begin(uint8_t pin) {
        _pin = pin;
        pinMode(_pin, INPUT_PULLUP);
        sample.clear();
        _nextMs = millis() + 2500;
    }

    void tick() {
        uint32_t now = millis();
        if ((int32_t)(now - _nextMs) < 0) return;
        _nextMs = now + 3000;                          // the sensor needs 2 s between reads
        float t = NAN, h = NAN;
        read(t, h);
        sample.push(t, h, now, true);
    }
    bool fresh(uint32_t maxAgeMs = 60000) const { return sample.freshAt(millis(), maxAgeMs); }

private:
    uint8_t _pin = 0;
    uint32_t _nextMs = 0;

    // Interrupts stay off only for this capture. A missing sensor returns
    // from the first pulse in 1 ms, which is inside the interrupt watchdog.
    static uint32_t pulse(uint8_t pin, int level, uint32_t budget) {
        uint32_t start = esp_cpu_get_cycle_count();
        while (gpio_ll_get_level(&GPIO, pin) == level) {
            if (esp_cpu_get_cycle_count() - start > budget) return UINT32_MAX;
        }
        return esp_cpu_get_cycle_count() - start;
    }

    bool read(float &tC, float &rh) {
        pinMode(_pin, INPUT_PULLUP);
        delay(1);
        pinMode(_pin, OUTPUT);
        digitalWrite(_pin, LOW);
        delayMicroseconds(1100);
        pinMode(_pin, INPUT_PULLUP);
        delayMicroseconds(55);

        const uint32_t budget = esp_rom_get_cpu_ticks_per_us() * 1000;
        uint32_t pulses[80];
        bool ok = true;
        portDISABLE_INTERRUPTS();
        if (pulse(_pin, 0, budget) == UINT32_MAX || pulse(_pin, 1, budget) == UINT32_MAX) ok = false;
        for (int i = 0; ok && i < 80; i += 2) {
            pulses[i] = pulse(_pin, 0, budget);
            pulses[i + 1] = pulse(_pin, 1, budget);
            if (pulses[i] == UINT32_MAX || pulses[i + 1] == UINT32_MAX) ok = false;
        }
        portENABLE_INTERRUPTS();
        if (!ok) return false;

        uint8_t data[5] = {};
        for (int i = 0; i < 40; i++) {
            data[i / 8] <<= 1;
            if (pulses[2 * i + 1] > pulses[2 * i]) data[i / 8] |= 1;
        }
        if (data[4] != ((data[0] + data[1] + data[2] + data[3]) & 0xFF)) return false;
        rh = ((data[0] << 8) | data[1]) * 0.1f;
        uint16_t rawT = (uint16_t)((data[2] << 8) | data[3]);
        tC = (rawT & 0x7FFF) * 0.1f;
        if (rawT & 0x8000) tC = -tC;
        return true;
    }
};

#else
#include <DHT.h>

class RoomSensor {
public:
    RoomSample sample;

    void begin(uint8_t pin) {
        if (!_dht) _dht = new DHT(pin, DHT22);
        _dht->begin();
        sample.clear();
        _nextMs = millis() + 2500;
    }

    void tick() {
        if (!_dht) return;
        uint32_t now = millis();
        if ((int32_t)(now - _nextMs) < 0) return;
        _nextMs = now + 3000;                                   // the sensor needs 2 s between reads
        float t = _dht->readTemperature(false, true);           // force a fresh read
        float h = _dht->readHumidity();                         // same read, cached
        sample.push(t, h, now, true);
    }
    bool fresh(uint32_t maxAgeMs = 60000) const { return sample.freshAt(millis(), maxAgeMs); }

private:
    DHT *_dht = nullptr;
    uint32_t _nextMs = 0;
};
#endif
