#pragma once
// One room-temperature filter for the DHT22 and the DS18B20.
// A reading outside -40..80 C is dropped, a jump over 8 C starts the
// median over, and the published value is the median of the last three.
#include <math.h>
#include <stdint.h>

struct RoomSample {
    float tC = NAN, rh = NAN;
    uint32_t okMs = 0, reads = 0, fails = 0;

    void clear() {
        tC = rh = NAN;
        okMs = reads = fails = n = 0;
    }

    bool freshAt(uint32_t now, uint32_t maxAgeMs) const {
        return okMs && (now - okMs) < maxAgeMs;
    }

    // humidity true: reject a missing or out-of-range humidity, as the DHT22 does.
    // humidity false: keep the temperature and leave rh unset (DS18B20).
    bool push(float t, float h, uint32_t now, bool humidity) {
        if (isnan(t) || t < -40.f || t > 80.f ||
            (humidity && (isnan(h) || h < 0.f || h > 100.f))) {
            fails++;
            return false;
        }
        if (n && !isnan(tC) && fabsf(t - tC) > 8.f) n = 0;
        reads++;
        okMs = now;
        tBuf[n % 3] = t;
        hBuf[n % 3] = h;
        n++;
        if (n >= 3) {
            tC = med3(tBuf[0], tBuf[1], tBuf[2]);
            rh = humidity ? med3(hBuf[0], hBuf[1], hBuf[2]) : NAN;
        } else {
            tC = t;
            rh = humidity ? h : NAN;
        }
        return true;
    }

private:
    uint32_t n = 0;
    float tBuf[3] = {}, hBuf[3] = {};
    static float med3(float a, float b, float c) {
        return fmaxf(fminf(a, b), fminf(fmaxf(a, b), c));
    }
};

inline uint8_t ds18Crc8(const uint8_t *data, uint8_t len) {
    uint8_t crc = 0;
    while (len--) {
        uint8_t in = *data++;
        for (uint8_t i = 0; i < 8; i++) {
            uint8_t mix = (crc ^ in) & 0x01;
            crc >>= 1;
            if (mix) crc ^= 0x8C;
            in >>= 1;
        }
    }
    return crc;
}

// True when the 9 scratchpad bytes are a DS18B20 frame inside the sensor's
// own -55..125 C range. The room window is applied later by RoomSample.
inline bool ds18ScratchCelsius(const uint8_t scratch[9], float &celsius) {
    if (ds18Crc8(scratch, 8) != scratch[8]) return false;
    if ((scratch[4] & 0x9F) != 0x1F) return false;
    const int16_t raw = (int16_t)((scratch[1] << 8) | scratch[0]);
    const float t = raw / 16.0f;
    if (t < -55.f || t > 125.f) return false;
    celsius = t;
    return true;
}
