#pragma once
// Outside temperature from Open-Meteo (no account or key). On home Wi-Fi the
// ESP32 asks every 15 min by itself, so frost guard has it overnight with no
// phone open. On the hotspot or Bluetooth the open dashboard asks with the
// phone's connection and posts the reading here. A reading counts only while
// its observation is under 2 h old; frost guard ignores it after that.
// Plain HTTP keeps TLS out of the image. A spoofed reading can only change
// frost guard's idle-or-stop choice and its early start - the room sensor still
// starts the heater at frostOn.
#include <WiFi.h>

namespace Weather {
constexpr uint32_t MAX_AGE_S = 7200;
static float lat = NAN, lon = NAN;
static String place;
static float tC = NAN;
static uint32_t rxMs = 0;          // when the reading arrived (0 = none)
static uint32_t obsAgeS = 0;       // how old the observation already was then
static const char *src = "";
static uint32_t nextMs = 0;
static bool failLogged = false;

static uint32_t ageS() { return rxMs ? (millis() - rxMs) / 1000 + obsAgeS : UINT32_MAX; }
static float now() { return ageS() <= MAX_AGE_S ? tC : NAN; }

static void begin() {
    lat = prefs.getFloat("wxLat", NAN);
    lon = prefs.getFloat("wxLon", NAN);
    place = prefs.getString("wxPlace", "");
}

static bool accept(float t, long long obs, const char *from) {
    if (isnan(t) || t < -60.f || t > 60.f) return false;
    uint32_t age = 0;
    if (clockOk()) {                         // no clock yet: trust it as new
        long long d = (long long)time(nullptr) - obs;
        if (d > (long long)MAX_AGE_S || d < -900) return false;
        if (d > 0) age = (uint32_t)d;
    }
    tC = t; rxMs = millis(); obsAgeS = age; src = from;
    return true;
}

// {"current_units":{...},"current":{"time":1796234400,"interval":900,"temperature_2m":7.8}}
static bool parse(const String &body, float &t, long long &obs) {
    int c = body.indexOf("\"current\":{");
    if (c < 0) return false;
    int ti = body.indexOf("\"time\":", c), te = body.indexOf("\"temperature_2m\":", c);
    if (ti < 0 || te < 0) return false;
    char *end;
    obs = strtoll(body.c_str() + ti + 7, &end, 10);
    if (*end != ',' && *end != '}') return false;
    t = strtof(body.c_str() + te + 17, &end);
    return *end == ',' || *end == '}';
}

static void tick() {
    if (isnan(lat) || WiFi.status() != WL_CONNECTED || (int32_t)(millis() - nextMs) < 0) return;
    nextMs = millis() + 120000UL;            // try again in 2 min unless this works
    // HTTP/1.0 by hand: HTTPClient pulls in the TLS client, and the classic build has no IRAM left for it
    char req[200];
    snprintf(req, sizeof req, "GET /v1/forecast?latitude=%.3f&longitude=%.3f&current=temperature_2m&timeformat=unixtime"
             " HTTP/1.0\r\nHost: api.open-meteo.com\r\nConnection: close\r\n\r\n", lat, lon);
    WiFiClient c;
    String body;
    int code = 0;
    if (c.connect("api.open-meteo.com", 80, 4000)) {
        c.print(req);
        const uint32_t t0 = millis();
        while ((c.connected() || c.available()) && millis() - t0 < 4000 && body.length() < 2048) {
            if (c.available()) body += (char)c.read();
            else delay(5);
        }
        c.stop();
        if (body.startsWith("HTTP/1.")) code = body.substring(9, 12).toInt();
    }
    if (code != 200) body = "";
    float t; long long obs;
    if (parse(body, t, obs) && accept(t, obs, "esp32")) {
        nextMs = millis() + 900000UL;
        failLogged = false;
    } else if (!failLogged) {
        failLogged = true;
        addLog("WEATHER fetch failed (HTTP " + String(code) + ")");
    }
}

static String json() {
    String j = "{\"lat\":";
    j += isnan(lat) ? "null" : String(lat, 3);
    j += ",\"lon\":"; j += isnan(lon) ? "null" : String(lon, 3);
    j += ",\"place\":\""; j += jsonEsc(place); j += '"';
    float t = now();
    j += ",\"t\":"; j += isnan(t) ? "null" : String(t, 1);
    j += ",\"age\":"; j += isnan(t) ? "null" : String(ageS());
    j += ",\"src\":\""; j += isnan(t) ? "" : src; j += "\"}";
    return j;
}

// GET: the location and reading. POST (settings header): lat, lon, place to save a
// location; clear=1 to forget it; t and obs (unix s) to post a reading from the phone.
static void handle() {
    if (server.method() == HTTP_POST) {
        if (server.arg("clear") == "1") {
            prefs.remove("wxLat"); prefs.remove("wxLon"); prefs.remove("wxPlace");
            lat = lon = NAN; place = ""; rxMs = 0;
            addLog("WEATHER location cleared");
        } else if (server.hasArg("lat")) {
            float a = server.arg("lat").toFloat(), o = server.arg("lon").toFloat();
            if (!server.hasArg("lon") || isnan(a) || isnan(o) || a < -90 || a > 90 || o < -180 || o > 180 ||
                (a == 0 && o == 0)) {
                server.send(400, "text/plain", "Supply a latitude and longitude.");
                return;
            }
            String p = server.arg("place");
            p.trim();
            if (p.length() > 60) p = p.substring(0, 60);
            if (prefs.putFloat("wxLat", a) != 4 || prefs.putFloat("wxLon", o) != 4) {
                server.send(500, "text/plain", "Could not save the location.");
                return;
            }
            prefs.putString("wxPlace", p);
            lat = a; lon = o; place = p; rxMs = 0; nextMs = 0;
            addLog("WEATHER location " + (p.length() ? p : String(a, 2) + "," + String(o, 2)));
        } else if (server.hasArg("t")) {
            char *end;
            const String ts = server.arg("t"), os = server.arg("obs");
            float t = strtof(ts.c_str(), &end);
            bool ok = ts.length() && !*end;
            long long obs = strtoll(os.c_str(), &end, 10);
            if (!ok || !os.length() || *end || isnan(lat) || !accept(t, obs, "phone")) {
                server.send(400, "text/plain", "Reading refused: set a location first and send a current temperature.");
                return;
            }
        }
    }
    server.sendHeader("Cache-Control", "no-store");
    server.send(200, "application/json", json());
}
}
