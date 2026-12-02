#pragma once

#include "board_profile.h"
#if HEATER_BOARD_ESP32C5
// NimBLE-Arduino 2.5.2 links on the ESP32-C5, but the image no longer fits the
// 1600 KiB app slot. The classic build keeps Bluetooth. The C5 build uses Wi-Fi.
#include "web_exchange.h"
namespace BleWeb {
inline bool begin() { return false; }
inline void tick(void (*)(char *, BleReply &)) {}
inline bool rssi(int8_t &) { return false; }
}
#else
#include <NimBLEDevice.h>
#include <esp_random.h>
#include <freertos/semphr.h>
#include "web_exchange.h"

namespace BleWeb {
constexpr char serviceId[] = "52bd7e50-b695-4f67-b7a5-88fb00000001";
constexpr char writeId[]   = "52bd7e50-b695-4f67-b7a5-88fb00000002";
constexpr char statusId[]  = "52bd7e50-b695-4f67-b7a5-88fb00000003";
constexpr char readId[]    = "52bd7e50-b695-4f67-b7a5-88fb00000004";
constexpr size_t requestCapacity = 896;
constexpr size_t chunkSize = 480;
constexpr uint32_t expireMs = 45000;

enum State : uint8_t { Idle, Receiving, Queued, Running, Ready, Rejected };
enum Op : uint8_t { Start = 1, Append, Finish, SelectChunk, Release };

static State state = Idle;
static char incoming[requestCapacity];
static size_t received = 0;
static uint16_t peer = BLE_HS_CONN_HANDLE_NONE;
static uint32_t generation = 0;
static uint32_t touched = 0;
static SemaphoreHandle_t mutex = nullptr;
static NimBLECharacteristic *data = nullptr;
static BleReply response;
static uint32_t passkey = 0;

static void clear() {
    ++generation;
    state = Idle;
    received = 0;
    memset(incoming, 0, sizeof(incoming));
    response = BleReply{};
    if (data) data->setValue(reinterpret_cast<const uint8_t *>(""), 0);
}

static void printPasskey() {
    Serial.printf("Bluetooth pairing code: %06lu\n", static_cast<unsigned long>(passkey));
}

class Peers : public NimBLEServerCallbacks {
    void onConnect(NimBLEServer *server, NimBLEConnInfo &info) override {
        xSemaphoreTake(mutex, portMAX_DELAY);
        bool accepted = peer == BLE_HS_CONN_HANDLE_NONE;
        if (accepted) { peer = info.getConnHandle(); clear(); }
        xSemaphoreGive(mutex);
        if (!accepted) server->disconnect(info.getConnHandle());
    }

    void onDisconnect(NimBLEServer *, NimBLEConnInfo &info, int) override {
        xSemaphoreTake(mutex, portMAX_DELAY);
        if (info.getConnHandle() == peer) { peer = BLE_HS_CONN_HANDLE_NONE; clear(); }
        xSemaphoreGive(mutex);
    }

    uint32_t onPassKeyDisplay() override { printPasskey(); return passkey; }

    void onAuthenticationComplete(NimBLEConnInfo &info) override {
        if (!info.isEncrypted() || !info.isAuthenticated()) NimBLEDevice::getServer()->disconnect(info.getConnHandle());
    }
};

class Commands : public NimBLECharacteristicCallbacks {
    void onWrite(NimBLECharacteristic *characteristic, NimBLEConnInfo &info) override {
        if (!info.isEncrypted() || !info.isAuthenticated()) return;
        auto value = characteristic->getValue();
        characteristic->setValue(reinterpret_cast<const uint8_t *>(""), 0);
        if (!value.size() || value.size() > 20) return;
        xSemaphoreTake(mutex, portMAX_DELAY);
        if (info.getConnHandle() == peer) {
            touched = millis();
            const uint8_t *bytes = value.data();
            if (bytes[0] == Release) clear();
            else if (bytes[0] == SelectChunk && value.size() == 5 && state == Ready) {
                uint32_t offset = 0;
                for (int i = 0; i < 4; ++i) offset |= uint32_t(bytes[i + 1]) << (8 * i);
                if (offset < response.size()) {
                    data->setValue(response.data() + offset, std::min<size_t>(chunkSize, response.size() - offset));
                } else data->setValue(reinterpret_cast<const uint8_t *>(""), 0);
            } else if (bytes[0] == Start || bytes[0] == Append || bytes[0] == Finish) {
                if (bytes[0] == Start && state != Queued && state != Running) {
                    clear();
                    state = Receiving;
                }
                if (state == Receiving) {
                    size_t count = value.size() - 1;
                    if (received + count >= sizeof(incoming) || memchr(bytes + 1, 0, count)) {
                        clear();
                        state = Rejected;
                    } else {
                        memcpy(incoming + received, bytes + 1, count);
                        received += count;
                        incoming[received] = 0;
                        if (bytes[0] == Finish) state = Queued;
                    }
                }
            }
        }
        xSemaphoreGive(mutex);
    }
};

class Status : public NimBLECharacteristicCallbacks {
    void onRead(NimBLECharacteristic *characteristic, NimBLEConnInfo &info) override {
        uint8_t meta[8]{};
        xSemaphoreTake(mutex, portMAX_DELAY);
        if (info.getConnHandle() == peer && info.isEncrypted() && info.isAuthenticated()) {
            meta[0] = state;
            if (state == Ready) {
                meta[1] = response.gzip;
                meta[2] = response.status & 255;
                meta[3] = response.status >> 8;
                for (int i = 0; i < 4; ++i) meta[4 + i] = (response.size() >> (8 * i)) & 255;
            }
        }
        characteristic->setValue(meta, sizeof(meta));
        xSemaphoreGive(mutex);
    }
};

static bool begin() {
    mutex = xSemaphoreCreateMutex();
    if (!mutex || !NimBLEDevice::init("HeaterCtl BLE")) return false;
    NimBLEDevice::setSecurityAuth(true, true, true);
    NimBLEDevice::setSecurityIOCap(BLE_HS_IO_DISPLAY_ONLY);
    passkey = 100000 + esp_random() % 900000;
    NimBLEDevice::setSecurityPasskey(passkey);
    NimBLEDevice::setMTU(247);

    static Peers peers;
    static Commands commands;
    static Status statusCallback;
    auto *server = NimBLEDevice::createServer();
    if (!server) return false;
    server->setCallbacks(&peers, false);
    server->advertiseOnDisconnect(true);
    auto *service = server->createService(serviceId);
    if (!service) return false;
    auto *rx = service->createCharacteristic(writeId, NIMBLE_PROPERTY::WRITE | NIMBLE_PROPERTY::WRITE_AUTHEN, 20);
    auto *status = service->createCharacteristic(statusId, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::READ_AUTHEN, 8);
    data = service->createCharacteristic(readId, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::READ_AUTHEN, chunkSize);
    if (!rx || !status || !data) return false;
    rx->setCallbacks(&commands);
    status->setCallbacks(&statusCallback);
    service->start();
    auto *advertising = NimBLEDevice::getAdvertising();
    NimBLEAdvertisementData payload, scanResponse;
    if (!payload.setFlags(BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP) ||
        !payload.setCompleteServices(NimBLEUUID(serviceId)) ||
        !scanResponse.setName("HeaterCtl BLE") ||
        !advertising->setAdvertisementData(payload) ||
        !advertising->setScanResponseData(scanResponse)) return false;
    advertising->enableScanResponse(true);
    if (!advertising->start()) return false;
    printPasskey();
    return true;
}

using Handler = void (*)(char *, BleReply &);

static void tick(Handler handler) {
    if (!mutex) return;
    char request[requestCapacity];
    xSemaphoreTake(mutex, portMAX_DELAY);
    if (state != Idle && millis() - touched > expireMs) clear();
    if (state != Queued) { xSemaphoreGive(mutex); return; }
    memcpy(request, incoming, received + 1);
    memset(incoming, 0, sizeof(incoming));
    state = Running;
    uint32_t token = generation;
    xSemaphoreGive(mutex);

    BleReply reply;
    handler(request, reply);
    memset(request, 0, sizeof(request));

    xSemaphoreTake(mutex, portMAX_DELAY);
    if (generation == token && state == Running) {
        response = std::move(reply);
        state = Ready;
        touched = millis();
    }
    xSemaphoreGive(mutex);
}

// RSSI of the phone connected over Bluetooth, in dBm.
extern "C" int ble_gap_conn_rssi(uint16_t conn_handle, int8_t *out_rssi);
static bool rssi(int8_t &out) {
    if (!mutex) return false;
    xSemaphoreTake(mutex, portMAX_DELAY);
    uint16_t handle = peer;
    xSemaphoreGive(mutex);
    if (handle == BLE_HS_CONN_HANDLE_NONE) return false;
    int8_t value = 0;
    if (ble_gap_conn_rssi(handle, &value) != 0 || value >= 0) return false;
    out = value;
    return true;
}
}
#endif
