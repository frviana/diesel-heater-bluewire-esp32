#pragma once

#include <WebServer.h>

struct BleReply {
    uint16_t status = 500;
    bool gzip = false;
    bool overflow = false;
    const uint8_t *flash = nullptr;
    size_t flashSize = 0;
    String body;

    size_t size() const { return flash ? flashSize : body.length(); }
    const uint8_t *data() const {
        return flash ? flash : reinterpret_cast<const uint8_t *>(body.c_str());
    }
};

// Existing handlers run in the Arduino loop for either transport.
class WebExchange {
public:
    explicit WebExchange(WebServer &http) : http(http) {}

    void useBle(HTTPMethod verb, const char *query, BleReply &reply) {
        bleMethod = verb;
        bleQuery = query;
        bleReply = &reply;
    }

    void useHttp() { bleReply = nullptr; bleQuery = nullptr; }

    HTTPMethod method() const { return bleReply ? bleMethod : http.method(); }
    bool overBle() const { return bleReply != nullptr; }
    bool hasArg(const char *name) const { return bleReply ? findArg(name) != nullptr : http.hasArg(name); }

    String arg(const char *name) const {
        if (!bleReply) return http.arg(name);
        const char *value = findArg(name);
        String result;
        if (!value) return result;
        while (*value && *value != '&') {
            char c = *value++;
            if (c == '+') c = ' ';
            else if (c == '%' && value[0] && value[1]) {
                int hi = hex(value[0]), lo = hex(value[1]);
                if (hi >= 0 && lo >= 0) {
                    c = static_cast<char>(hi * 16 + lo);
                    if (!c) return String("\x01");
                    value += 2;
                }
            }
            if (!result.concat(c)) return String();
        }
        return result;
    }

    void setContentLength(size_t length) { if (!bleReply) http.setContentLength(length); }

    void sendHeader(const char *name, const char *value) {
        if (!bleReply) http.sendHeader(name, value);
        else if (!strcmp(name, "Content-Encoding")) bleReply->gzip = !strcmp(value, "gzip");
    }

    void send(int status, const char *type, const String &body) {
        if (!bleReply) { http.send(status, type, body); return; }
        bleReply->status = status;
        append(body);
    }

    void send_P(int status, const char *type, PGM_P body, size_t size) {
        if (!bleReply) { http.send_P(status, type, body, size); return; }
        bleReply->status = status;
        bleReply->flash = reinterpret_cast<const uint8_t *>(body);
        bleReply->flashSize = size;
    }

    void sendContent(const String &body) { if (bleReply) append(body); else http.sendContent(body); }

private:
    WebServer &http;
    BleReply *bleReply = nullptr;
    const char *bleQuery = nullptr;
    HTTPMethod bleMethod = HTTP_GET;

    const char *findArg(const char *name) const {
        if (!bleQuery) return nullptr;
        size_t n = strlen(name);
        for (const char *p = bleQuery; *p; ) {
            if (!strncmp(p, name, n) && p[n] == '=') return p + n + 1;
            p = strchr(p, '&');
            if (!p) break;
            ++p;
        }
        return nullptr;
    }

    static int hex(char c) {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    }

    void append(const String &part) {
        // Bound large history and log responses to available RAM.
        constexpr size_t maxReply = 48 * 1024;
        if (bleReply->overflow || !part.length()) return;
        if (bleReply->body.length() + part.length() > maxReply || !bleReply->body.concat(part)) {
            bleReply->body = String("Response is too large for Bluetooth right now.");
            bleReply->status = 503;
            bleReply->overflow = true;
        }
    }
};
