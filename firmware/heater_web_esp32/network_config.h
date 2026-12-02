#pragma once

#include <WiFi.h>
#include <esp_wifi.h>
#include <Preferences.h>
#include "web_exchange.h"
#include "ble_web.h"

namespace NetworkConfig {
struct Settings {
    char wifiSsid[33]{};
    char wifiPass[64]{};
    char apSsid[33]{};
    char apPass[64]{};
};

static Settings settings;
static Preferences storage;
static bool haveStorage = false;
static bool apRunning = false;
static bool connected = false;
static uint32_t attemptAt = 0;
static uint32_t applyAt = 0;
static uint32_t nextApTry = 0;
static bool scanRequested = false;

static bool validSsid(const char *value, bool allowEmpty) {
    size_t length = strlen(value);
    if ((!length && !allowEmpty) || length > 32) return false;
    for (; *value; ++value) if (static_cast<uint8_t>(*value) < 32 || *value == 127) return false;
    return true;
}

static bool validPassword(const char *value, bool allowEmpty) {
    size_t length = strlen(value);
    if (!length) return allowEmpty;
    if (length < 8 || length > 63) return false;
    for (; *value; ++value) if (*value < 32 || *value > 126) return false;
    return true;
}

static bool valid(const Settings &data) {
    return !data.wifiSsid[32] && !data.wifiPass[63] && !data.apSsid[32] && !data.apPass[63]
        && validSsid(data.wifiSsid, true) && validPassword(data.wifiPass, true)
        && validSsid(data.apSsid, false) && validPassword(data.apPass, false);
}

static bool startAp() {
    if (apRunning) return true;
    nextApTry = millis() + 5000;
    apRunning = WiFi.softAP(settings.apSsid, settings.apPass);
    if (apRunning) Serial.println("Hotspot IP: " + WiFi.softAPIP().toString());
    else Serial.println("Could not start the hotspot.");
    return apRunning;
}

static void tryHome(uint32_t now) {
    attemptAt = now;
    if (settings.wifiSsid[0]) WiFi.begin(settings.wifiSsid, settings.wifiPass);
}

static void apply() {
    WiFi.scanDelete();
    scanRequested = false;
    WiFi.disconnect(false);
    WiFi.softAPdisconnect(true);
    apRunning = false;
    nextApTry = millis();
    connected = false;
    WiFi.mode(settings.wifiSsid[0] ? WIFI_STA : WIFI_AP);
    WiFi.setSleep(false);
    if (settings.wifiSsid[0]) tryHome(millis());
    else startAp();
}

static void begin() {
    strlcpy(settings.wifiSsid, WIFI_SSID, sizeof(settings.wifiSsid));
    strlcpy(settings.wifiPass, WIFI_PASS, sizeof(settings.wifiPass));
    strlcpy(settings.apSsid, AP_SSID, sizeof(settings.apSsid));
    strlcpy(settings.apPass, AP_PASS, sizeof(settings.apPass));
    haveStorage = storage.begin("heater-wifi", false);
    Settings saved;
    if (haveStorage && storage.getBytesLength("net-v1") == sizeof(saved)
        && storage.getBytes("net-v1", &saved, sizeof(saved)) == sizeof(saved) && valid(saved)) {
        settings = saved;
    }
    WiFi.persistent(false);
    WiFi.setAutoReconnect(false);
    WiFi.setHostname(HOSTNAME);
    apply();
}

static bool hotspotRunning() { return apRunning; }

static void tick() {
    uint32_t now = millis();
    if (applyAt && static_cast<int32_t>(now - applyAt) >= 0) {
        applyAt = 0;
        apply();
        return;
    }
    if (WiFi.status() == WL_CONNECTED) {
        if (!connected) {
            connected = true;
            if (apRunning) {
                WiFi.softAPdisconnect(true);
                apRunning = false;
            }
            const String ip = WiFi.localIP().toString();
            Serial.println("IP: " + ip);
            ClockConfig::startNetworkTime();
            addLog("WiFi " + ip);
        }
        return;
    }
    if (connected) {
        connected = false;
        if (settings.wifiSsid[0]) tryHome(now);
    }
    if (!apRunning && static_cast<int32_t>(now - nextApTry) >= 0
        && (!settings.wifiSsid[0] || now - attemptAt >= 20000)) startAp();
    if (settings.wifiSsid[0] && now - attemptAt >= 30000 && WiFi.scanComplete() != WIFI_SCAN_RUNNING) tryHome(now);
}

// JSON-escape user-configured names and names received from nearby access points.
static String quote(const char *value) {
    String text("\"");
    for (; *value; ++value) {
        const unsigned char c = *value;
        if (c == '"' || c == '\\') {
            text += '\\';
            text += static_cast<char>(c);
        } else if (c < 32) {
            char escaped[7];
            snprintf(escaped, sizeof escaped, "\\u%04x", static_cast<unsigned>(c));
            text += escaped;
        } else {
            text += static_cast<char>(c);
        }
    }
    return text + '"';
}

static const char *connectionType() {
    if (server.overBle()) return "bluetooth";
    return apRunning && httpServer.client().localIP() == WiFi.softAPIP() ? "hotspot" : "wifi";
}

// Strength of the path this request arrived on, in dBm. False when it is unknown.
static bool signalDbm(int8_t &out) {
    if (server.overBle()) return BleWeb::rssi(out);
    if (apRunning && httpServer.client().localIP() == WiFi.softAPIP()) {
        wifi_sta_list_t stations{};
        if (esp_wifi_ap_get_sta_list(&stations) != ESP_OK || stations.num <= 0) return false;
        int count = stations.num > ESP_WIFI_MAX_CONN_NUM ? ESP_WIFI_MAX_CONN_NUM : stations.num;
        int best = -127;
        for (int i = 0; i < count; ++i) if (stations.sta[i].rssi > best) best = stations.sta[i].rssi;
        if (best >= 0) return false;
        out = static_cast<int8_t>(best);
        return true;
    }
    if (WiFi.status() != WL_CONNECTED) return false;
    int reading = WiFi.RSSI();
    if (reading >= 0) return false;
    out = static_cast<int8_t>(reading);
    return true;
}

static void scan() {
    if (server.method() == HTTP_POST && WiFi.scanComplete() != WIFI_SCAN_RUNNING) {
        scanRequested = true;
        if (WiFi.scanNetworks(true, false, false, 120) == WIFI_SCAN_FAILED) {
            server.send(503, "text/plain", "Wi-Fi scan could not start. Try again after the connection settles.");
            return;
        }
    }
    const int16_t count = scanRequested ? WiFi.scanComplete() : 0;
    if (count == WIFI_SCAN_RUNNING) {
        server.send(202, "application/json", "{\"scanning\":true}");
        return;
    }
    if (count < 0) {
        scanRequested = false;
        server.send(503, "text/plain", "Wi-Fi scan failed. Try again.");
        return;
    }
    String data = "{\"scanning\":false,\"networks\":[";
    const uint8_t maxResults = 24;
    String seen[maxResults];
    uint8_t included = 0;
    for (int16_t i = 0; i < count && i <= UINT8_MAX && included < maxResults; ++i) {
        const String name = WiFi.SSID(i);
        if (name.isEmpty()) continue;
        bool duplicate = false;
        for (uint8_t j = 0; j < included; ++j) duplicate |= seen[j] == name;
        if (duplicate) continue;
        if (included) data += ',';
        seen[included++] = name;
        data += "{\"ssid\":" + quote(name.c_str()) + ",\"rssi\":" + String(WiFi.RSSI(i)) +
                ",\"open\":" + (WiFi.encryptionType(i) == WIFI_AUTH_OPEN ? "true" : "false") + "}";
    }
    if (scanRequested && count >= 0) {
        WiFi.scanDelete();
        scanRequested = false;
    }
    data += "]}";
    server.sendHeader("Cache-Control", "no-store");
    server.send(200, "application/json", data);
}

static void handle(WebExchange &web) {
    if (web.method() == HTTP_GET) {
        const bool online = WiFi.status() == WL_CONNECTED;
        const char *homeState = online ? "connected" : !settings.wifiSsid[0] ? "unconfigured" :
                                apRunning ? "failed" : "connecting";
        String json = "{\"homeSsid\":" + quote(settings.wifiSsid)
                    + ",\"hotspotSsid\":" + quote(settings.apSsid)
                    + ",\"homeOpen\":" + (settings.wifiPass[0] ? "false" : "true")
                    + ",\"homeIp\":" + quote(connected ? WiFi.localIP().toString().c_str() : "")
                    + ",\"hotspotIp\":" + quote(apRunning ? WiFi.softAPIP().toString().c_str() : "")
                    + ",\"homeState\":" + quote(homeState)
                    + ",\"connectedSsid\":" + quote(online ? WiFi.SSID().c_str() : "")
                    + ",\"rssi\":" + (online ? String(WiFi.RSSI()) : String("null"))
                    + "}";
        web.send(200, "application/json", json);
        return;
    }
    Settings next = settings;
    const String home = web.arg("homeSsid"), hotspot = web.arg("hotspotSsid");
    const String homePass = web.arg("homePass"), apPass = web.arg("hotspotPass");
    const bool open = web.arg("homeOpen") == "1";
    if (!web.hasArg("homeSsid") || !web.hasArg("hotspotSsid")
        || !validSsid(home.c_str(), true) || !validSsid(hotspot.c_str(), false)
        || !validPassword(homePass.c_str(), true) || !validPassword(apPass.c_str(), true)
        || (open && homePass.length())
        || (home.length() && home != settings.wifiSsid && !open && !homePass.length())) {
        web.send(400, "text/plain", "Use SSIDs of up to 32 bytes and passwords of 8–63 printable ASCII characters. For a new open home network, select Open network.");
        return;
    }
    strlcpy(next.wifiSsid, home.c_str(), sizeof(next.wifiSsid));
    strlcpy(next.apSsid, hotspot.c_str(), sizeof(next.apSsid));
    if (open || !home.length()) memset(next.wifiPass, 0, sizeof(next.wifiPass));
    else if (homePass.length()) strlcpy(next.wifiPass, homePass.c_str(), sizeof(next.wifiPass));
    if (apPass.length()) strlcpy(next.apPass, apPass.c_str(), sizeof(next.apPass));

    if (!strcmp(settings.wifiSsid, next.wifiSsid) && !strcmp(settings.wifiPass, next.wifiPass) &&
        !strcmp(settings.apSsid, next.apSsid) && !strcmp(settings.apPass, next.apPass)) {
        web.send(200, "text/plain", "Settings already saved.");
        return;
    }
    if (!haveStorage || storage.putBytes("net-v1", &next, sizeof(next)) != sizeof(next)) {
        web.send(500, "text/plain", "Could not save network settings.");
        return;
    }
    settings = next;
    applyAt = (millis() + 300) | 1;
    web.send(200, "text/plain", "Saved. The ESP32 is applying the network settings.");
}
}
