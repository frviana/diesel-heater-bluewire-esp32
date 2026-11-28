#pragma once

// Append to LittleFS so a run can be exported after switching the ESP32 to USB power.
const char *const HEATER_LOG = "/heater-v1.tsv";
const char *const HEATER_LOG_PREVIOUS = "/heater-v1-prev.tsv";
const char *const HEATER_LOG_TEMP = "/heater-v1-trim.tmp";
constexpr uint16_t HEATER_LOG_DEFAULT_KIB = 256;
constexpr uint16_t HEATER_LOG_LIMITS_KIB[] = {64, 128, 256, 512};
constexpr unsigned long HEATER_LOG_SAMPLE_MS = 15000;
uint16_t heaterLogLimitKiB = HEATER_LOG_DEFAULT_KIB;
bool heaterLogHadStatus = false;

void loadHeaterLogLimit() {
    const uint16_t saved = prefs.getUShort("logKiB", HEATER_LOG_DEFAULT_KIB);
    for (uint16_t limit : HEATER_LOG_LIMITS_KIB) {
        if (saved == limit) heaterLogLimitKiB = limit;
    }
}

size_t heaterLogFileSize(const char *path) {
    if (!LittleFS.exists(path)) return 0;
    File f = LittleFS.open(path, "r");
    return f ? f.size() : 0;
}

// Replace an oversized file with its newest complete rows using a fixed-size buffer.
bool trimHeaterLogFile(const char *path, size_t limit) {
    const size_t size = heaterLogFileSize(path);
    if (size <= limit) return true;
    File source = LittleFS.open(path, "r");
    if (!source || !source.seek(size - limit - 1)) return false;
    int c;
    do { c = source.read(); } while (c >= 0 && c != '\n');
    if (c < 0) return false;

    File temp = LittleFS.open(HEATER_LOG_TEMP, "w");
    if (!temp) return false;
    const size_t kept = size - source.position();
    uint8_t chunk[1024];
    size_t remaining = kept;
    while (remaining) {
        const size_t count = source.read(chunk, min(remaining, sizeof(chunk)));
        if (!count || temp.write(chunk, count) != count) break;
        remaining -= count;
        esp_task_wdt_reset();
    }
    temp.close();
    source.close();
    if (!remaining && heaterLogFileSize(HEATER_LOG_TEMP) == kept && LittleFS.rename(HEATER_LOG_TEMP, path))
        return true;
    LittleFS.remove(HEATER_LOG_TEMP);
    return false;
}

bool trimHeaterLog(uint16_t limitKiB) {
    const size_t fileLimit = size_t(limitKiB) * 512;
    if (heaterLogFileSize(HEATER_LOG) <= fileLimit)
        return trimHeaterLogFile(HEATER_LOG_PREVIOUS, fileLimit);
    // Everything in the previous file predates the part of the active file being trimmed.
    if (LittleFS.exists(HEATER_LOG_PREVIOUS) && !LittleFS.remove(HEATER_LOG_PREVIOUS)) return false;
    return trimHeaterLogFile(HEATER_LOG, fileLimit);
}

bool appendHeaterLog(const char *type, const String &fields) {
    if (!histFs) return false;
    String row;
    row.reserve(fields.length() + 40);
    if (clockOk()) row += String(static_cast<unsigned long>(time(nullptr)));
    row += '\t'; row += millis();
    row += '\t'; row += type;
    row += '\t'; row += fields;
    row += '\n';

    File f = LittleFS.open(HEATER_LOG, "a");
    if (!f) return false;
    if (f.size() + row.length() > size_t(heaterLogLimitKiB) * 512) {
        f.close();
        if (!LittleFS.rename(HEATER_LOG, HEATER_LOG_PREVIOUS)) return false;
        f = LittleFS.open(HEATER_LOG, "a");
        if (!f) return false;
    }
    const bool written = f.print(row) == row.length();
    f.close();
    return written;
}

void archiveEvent(const String &event) {
    if (!histFs) return;
    String message = event;
    message.replace('\t', ' ');
    message.replace('\r', ' ');
    message.replace('\n', ' ');
    // Empty status columns for an event row.
    String fields = "\t\t\t\t\t\t\t\t\t\t\t\t\t";
    fields += message;
    if (!appendHeaterLog("event", fields)) Serial.println("[heater log] event write failed");
}

void archiveHeaterStatus() {
    static String lastFields;
    static unsigned long lastRecordMs = 0;
    if (!histFs) return;
    if (!heaterLive() || S.state == "UNK") {
        if (heaterLogHadStatus) archiveEvent("Heater status unavailable");
        heaterLogHadStatus = false;
        return;
    }

    String fields;
    fields.reserve(72);
    fields += S.state;
    fields += '\t'; fields += S.phase;
    fields += '\t'; fields += S.run;
    fields += '\t'; fields += S.pump;
    fields += '\t'; fields += S.glow;
    fields += '\t'; if (S.level > 0) fields += S.level;
    fields += '\t'; if (S.chamber >= 0) fields += S.chamber;
    fields += '\t';
    if (S.chamber >= 0) {
        bool approx;
        fields += String(chamberC(S.chamber, approx), 1);
    }
    fields += '\t'; if (S.state == "OFF" && S.vage <= 5) fields += S.volts;
    fields += "\t0x"; fields += S.word;
    fields += '\t'; if (S.state == "FAULT" && S.ecode >= 0) fields += S.ecode;
    fields += '\t'; fields += S.mode;
    fields += '\t'; if (S.poll >= 0) fields += S.poll;
    fields += '\t';

    const bool changed = !heaterLogHadStatus || fields != lastFields;
    const bool active = S.state == "RUN" || S.state == "COOL" || S.state == "FAULT";
    const unsigned long now = millis();
    if (!changed && (!active || now - lastRecordMs < HEATER_LOG_SAMPLE_MS)) return;
    if (!appendHeaterLog("status", fields)) {
        Serial.println("[heater log] status write failed");
        return;
    }
    heaterLogHadStatus = true;
    lastFields = fields;
    lastRecordMs = now;
}

void handleHeaterLogSettings() {
    diagWebHit();
    if (!histFs) {
        server.send(503, "text/plain", "Heater log storage unavailable");
        return;
    }
    if (server.method() == HTTP_POST) {
        uint16_t requested = 0;
        const String value = server.arg("limitKiB");
        for (uint16_t limit : HEATER_LOG_LIMITS_KIB) {
            if (value == String(limit)) requested = limit;
        }
        if (!requested) {
            server.send(400, "text/plain", "Choose 64, 128, 256, or 512 KiB");
            return;
        }
        if (requested != heaterLogLimitKiB) {
            if ((requested < heaterLogLimitKiB && !trimHeaterLog(requested)) ||
                prefs.putUShort("logKiB", requested) != sizeof(requested)) {
                server.send(500, "text/plain", "Could not save the heater log limit");
                return;
            }
            heaterLogLimitKiB = requested;
        }
    }
    const size_t used = heaterLogFileSize(HEATER_LOG) + heaterLogFileSize(HEATER_LOG_PREVIOUS);
    String json = "{\"limitKiB\":" + String(heaterLogLimitKiB) + ",\"usedBytes\":" + String(used) + "}";
    server.sendHeader("Cache-Control", "no-store");
    server.send(200, "application/json", json);
}

void handleHeaterLog() {
    diagWebHit();
    if (!histFs) {
        httpServer.send(503, "text/plain", "Heater log storage unavailable\n");
        return;
    }
    httpServer.sendHeader("Content-Disposition", "attachment; filename=heater-log.tsv");
    httpServer.sendHeader("Cache-Control", "no-store");
    httpServer.setContentLength(CONTENT_LENGTH_UNKNOWN);
    httpServer.send(200, "text/tab-separated-values; charset=utf-8", "");
    httpServer.sendContent("utc_epoch_s\tuptime_ms\ttype\tstate\tphase\tfan\tpump\tglow\tlevel\tchamber_raw\tchamber_c\tidle_volts\tstatus_word\tecode\tmode\tpoll_s\tevent\n");
    for (const char *path : {HEATER_LOG_PREVIOUS, HEATER_LOG}) {
        File f = LittleFS.open(path, "r");
        if (!f) continue;
        char chunk[1024];
        while (httpServer.client().connected()) {
            const size_t count = f.read(reinterpret_cast<uint8_t *>(chunk), sizeof(chunk));
            if (!count) break;
            httpServer.sendContent(chunk, count);
            esp_task_wdt_reset();
        }
    }
    httpServer.sendContent("");
}
