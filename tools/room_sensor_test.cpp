#include "../firmware/heater_web_esp32/room_sample.h"
#include <stdio.h>
#include <string.h>

static int fails = 0;

static void expect(bool ok, const char *what) {
    if (ok) return;
    fprintf(stderr, "FAIL %s\n", what);
    fails++;
}

static void fill(uint8_t scratch[9], int16_t raw) {
    memset(scratch, 0, 9);
    scratch[0] = (uint8_t)raw;
    scratch[1] = (uint8_t)(raw >> 8);
    scratch[2] = 0x4B;
    scratch[3] = 0x46;
    scratch[4] = 0x7F;
    scratch[8] = ds18Crc8(scratch, 8);
}

int main() {
    const char *digits = "123456789";
    expect(ds18Crc8((const uint8_t *)digits, 9) == 0xA1, "crc8 maxim vector");

    uint8_t scratch[9];
    float t = 0;
    fill(scratch, 25 * 16);
    expect(ds18ScratchCelsius(scratch, t) && t == 25.f, "25 C");
    fill(scratch, -10 * 16);
    expect(ds18ScratchCelsius(scratch, t) && t == -10.f, "-10 C");
    fill(scratch, 85 * 16);
    expect(ds18ScratchCelsius(scratch, t) && t == 85.f, "85 C frame is a real scratchpad");
    scratch[8] ^= 0xFF;
    expect(!ds18ScratchCelsius(scratch, t), "bad crc");
    fill(scratch, 25 * 16);
    scratch[4] = 0x00;
    scratch[8] = ds18Crc8(scratch, 8);
    expect(!ds18ScratchCelsius(scratch, t), "bad config");
    fill(scratch, 126 * 16);
    expect(!ds18ScratchCelsius(scratch, t), "above the sensor range");

    RoomSample dht;
    expect(!dht.push(NAN, 40, 1000, true), "dht rejects a missing temperature");
    expect(dht.fails == 1 && isnan(dht.tC), "failed read keeps no temperature");
    expect(dht.push(20, NAN, 2000, true) == false, "dht rejects missing humidity");
    expect(dht.push(20, 40, 3000, true) && dht.tC == 20.f && dht.rh == 40.f, "first dht sample");
    expect(dht.push(22, 50, 6000, true), "second");
    expect(dht.push(21, 45, 9000, true) && dht.tC == 21.f && dht.rh == 45.f, "median of three");
    expect(dht.push(29, 45, 12000, true) && dht.tC == 22.f, "exactly 8 C stays in the median");
    expect(dht.push(31, 10, 15000, true) && dht.tC == 31.f && dht.rh == 10.f, "jump over 8 C publishes the new sample");
    expect(!dht.push(90, 10, 18000, true) && dht.tC == 31.f, "above 80 C is dropped");
    expect(dht.push(-40, 0, 21000, true) && dht.tC == -40.f, "window includes -40");
    expect(dht.push(80, 100, 24000, true) && dht.tC == 80.f, "window includes 80");
    expect(dht.freshAt(24000 + 119999, 120000) && !dht.freshAt(24000 + 120000, 120000), "120 s fresh window");

    RoomSample ds;
    expect(ds.push(85, NAN, 1000, false) == false && isnan(ds.tC) && isnan(ds.rh), "85 C does not become the room");
    expect(ds.push(19.5f, NAN, 4000, false) && ds.tC == 19.5f && isnan(ds.rh), "ds18 temperature, no humidity");
    expect(ds.push(19.0f, NAN, 7000, false) && ds.push(20.0f, NAN, 10000, false) && ds.tC == 19.5f, "ds18 median");

    if (fails) {
        fprintf(stderr, "%d failed\n", fails);
        return 1;
    }
    puts("room sensor checks passed");
    return 0;
}
