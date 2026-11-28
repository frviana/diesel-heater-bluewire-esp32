#pragma once
#include <atomic>
#include <esp_sntp.h>
#include <sys/time.h>
#include "time_zones.h"

namespace ClockConfig {
static const char *zone = "America/Los_Angeles";
static const char *rule = "PST8PDT,M3.2.0,M11.1.0";
static bool zoneSaved = false;
static const char *source = "unsynced";
static std::atomic<bool> networkSynced{false};

static bool selectZone(const String &id, bool persist) {
    for (const auto &entry : TIME_ZONES) {
        if (id != entry.name) continue;
        if (persist && prefs.putString("timeZone", entry.name) != id.length()) return false;
        zone = entry.name;
        rule = entry.rule;
        zoneSaved = true;
        setenv("TZ", rule, 1);
        tzset();
        return true;
    }
    return false;
}

static void begin() {
    setenv("TZ", rule, 1);
    tzset();
    selectZone(prefs.getString("timeZone"), false);
    sntp_set_time_sync_notification_cb([](timeval *) { networkSynced.store(true); });
    if (clockOk()) source = "retained";
}

static void startNetworkTime() {
    configTzTime(rule, "pool.ntp.org", "time.nist.gov");
}

static void tick() {
    if (!networkSynced.exchange(false)) return;
    source = "network";
    addLog("Time synced from network");
}

static void formatLocal(time_t epoch, char (&out)[32]) {
    tm local{};
    localtime_r(&epoch, &local);
    if (strftime(out, sizeof(out), "%Y-%m-%dT%H:%M:%S%z", &local) == 24) {
        out[25] = '\0';
        out[24] = out[23];
        out[23] = out[22];
        out[22] = ':';
    }
}

static void handle() {
    if (server.method() == HTTP_POST) {
        const bool automatic = server.arg("auto") == "1";
        const bool apply = !automatic || !clockOk();
        if (apply) {
            const String epochText = server.arg("epoch");
            char *end;
            const long long epoch = strtoll(epochText.c_str(), &end, 10);
            if (epochText.length() != 10 || *end || epoch < 1700000000LL || epoch >= 4102444800LL) {
                server.send(400, "text/plain", "Supply a valid UTC timestamp.");
                return;
            }
            if ((!automatic || !zoneSaved) && server.hasArg("zone") && !selectZone(server.arg("zone"), true) && !automatic) {
                server.send(400, "text/plain", "Could not save that timezone.");
                return;
            }
            const timeval value{static_cast<time_t>(epoch), 0};
            if (settimeofday(&value, nullptr) != 0) {
                server.send(500, "text/plain", "Could not set the clock.");
                return;
            }
            source = "phone";
            addLog("Time synced from phone");
        }
    }
    char local[32]{};
    if (clockOk()) formatLocal(time(nullptr), local);
    String data = String("{\"zone\":\"") + zone + "\",\"saved\":" + (zoneSaved ? "true" : "false") +
                  ",\"source\":\"" + source + "\",\"local\":\"" + local + "\"}";
    server.sendHeader("Cache-Control", "no-store");
    server.send(200, "application/json", data);
}
}
