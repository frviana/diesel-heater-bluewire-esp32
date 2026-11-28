#pragma once

namespace ControllerConfig {
enum class Type : uint8_t { Standard, Monitor };
static Type selected = Type::Standard;
static Type active = Type::Standard;

static void begin() {
    selected = active = prefs.getUChar("controller", 0) == 1 ? Type::Monitor : Type::Standard;
}
static bool monitorOnly() { return active == Type::Monitor; }
static const char *name(Type type) { return type == Type::Monitor ? "monitor" : "standard"; }

static void handle() {
    if (server.method() == HTTP_POST) {
        const String value = server.arg("type");
        if (value != "standard" && value != "monitor") {
            server.send(400, "text/plain", "Unknown controller type.");
            return;
        }
        const Type next = value == "monitor" ? Type::Monitor : Type::Standard;
        if (next != selected && prefs.putUChar("controller", static_cast<uint8_t>(next)) != 1) {
            server.send(500, "text/plain", "Could not save the controller type.");
            return;
        }
        selected = next;
    }
    String data = String("{\"active\":\"") + name(active) + "\",\"selected\":\"" + name(selected) + "\"}";
    server.sendHeader("Cache-Control", "no-store");
    server.send(200, "application/json", data);
}
}
