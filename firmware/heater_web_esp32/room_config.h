#pragma once
// Saved room-sensor choice. 0 is the DHT22 (the default, so an existing
// install keeps reading the sensor it already has). 1 is the DS18B20.
// The pins come from the board profile. The change applies on the next
// loop, and the previous reading is dropped so it cannot drive the thermostat.
#include "board_profile.h"
#include "dht22.h"
#include "ds18b20.h"

class RoomInput {
public:
    static constexpr uint8_t DHT_PIN = kDhtPin;
    static constexpr uint8_t DS_PIN = kDsPin;

    float tC = NAN, rh = NAN;
    uint32_t okMs = 0, reads = 0, fails = 0;
    uint8_t kind = 0;

    bool fresh(uint32_t maxAgeMs = 60000) const {
        return okMs && millis() - okMs < maxAgeMs;
    }
    const char *name() const { return kind == 1 ? "ds18b20" : "dht22"; }
    uint8_t pin() const { return kind == 1 ? DS_PIN : DHT_PIN; }
    const char *label() const {
#if HEATER_BOARD_ESP32C5
        return kind == 1 ? "DS18B20 on GPIO10" : "DHT22 on GPIO6";
#else
        return kind == 1 ? "DS18B20 on GPIO33" : "DHT22 on GPIO32";
#endif
    }

    void begin() {
        kind = prefs.getUChar("roomSens", 0) == 1 ? 1 : 0;
        start();
    }

    void tick() {
        if (kind == 1) {
            ds.tick();
            mirror(ds.sample);
        } else {
            dht.tick();
            mirror(dht.sample);
        }
    }

    void handle() {
        if (server.method() == HTTP_POST) {
            const String value = server.arg("sensor");
            if (value != "dht22" && value != "ds18b20") {
                server.send(400, "text/plain", "Unknown room sensor.");
                return;
            }
            const uint8_t next = value == "ds18b20" ? 1 : 0;
            if (next != kind) {
                if (prefs.putUChar("roomSens", next) != 1) {
                    server.send(500, "text/plain", "Could not save the room sensor.");
                    return;
                }
                kind = next;
                start();
            }
        }
        String data = String("{\"sensor\":\"") + name() + "\",\"pin\":" + pin() +
                      ",\"board\":\"" HEATER_BOARD_ID "\",\"dhtPin\":" + DHT_PIN +
                      ",\"dsPin\":" + DS_PIN + "}";
        server.sendHeader("Cache-Control", "no-store");
        server.send(200, "application/json", data);
    }

private:
    RoomSensor dht;
    Ds18b20 ds;

    void mirror(const RoomSample &s) {
        tC = s.tC;
        rh = s.rh;
        okMs = s.okMs;
        reads = s.reads;
        fails = s.fails;
    }

    void start() {
        tC = rh = NAN;
        okMs = reads = fails = 0;
        if (kind == 1) {
            pinMode(DHT_PIN, INPUT);
            ds.begin(DS_PIN);
        } else {
            pinMode(DS_PIN, INPUT);
            dht.begin(DHT_PIN);
        }
    }
};
