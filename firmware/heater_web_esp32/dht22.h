// ============================================================================
//  ROOM SENSOR - DHT22 / AM2302 via Adafruit's "DHT sensor library"
//  (Library Manager: "DHT sensor library" by Adafruit - say yes to
//   "Adafruit Unified Sensor" when it asks).
//  Wiring: + to 3.3V (not 5V - the data line would then sit at 5V), - to GND,
//  data/out to DHT_PIN. 3-pin modules have their pull-up built in; a bare
//  4-pin sensor needs 10k from data to 3.3V. Keep the cable under ~2 m at 3.3V.
//  Reads every 3 s. Junk readings and the median live in room_sample.h,
//  shared with the DS18B20 so both sensors feed the thermostat the same way.
// ============================================================================
#pragma once
#include "room_sample.h"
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
