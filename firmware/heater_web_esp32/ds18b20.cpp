#include "ds18b20.h"

#if defined(CONFIG_IDF_TARGET_ESP32)
#include <soc/gpio_struct.h>

namespace DsBus {
namespace {
constexpr uint32_t BIT = 1u << (PIN - 32);
portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;

void IRAM_ATTR driveLow() {
    GPIO.out1_w1tc.val = BIT;
    GPIO.enable1_w1ts.val = BIT;
}
void IRAM_ATTR release() {
    GPIO.enable1_w1tc.val = BIT;
}
bool IRAM_ATTR high() {
    return (GPIO.in1.val & BIT) != 0;
}
}

bool IRAM_ATTR reset() {
    portENTER_CRITICAL(&mux);
    release();
    portEXIT_CRITICAL(&mux);
    for (uint8_t n = 0; n < 125; n++) {
        if (high()) break;
        delayMicroseconds(2);
        if (n == 124) return false;
    }
    portENTER_CRITICAL(&mux);
    driveLow();
    portEXIT_CRITICAL(&mux);
    delayMicroseconds(480);
    portENTER_CRITICAL(&mux);
    release();
    delayMicroseconds(70);
    const bool present = !high();
    portEXIT_CRITICAL(&mux);
    delayMicroseconds(410);
    return present;
}

void IRAM_ATTR writeBit(uint8_t bit) {
    if (bit & 1) {
        portENTER_CRITICAL(&mux);
        driveLow();
        delayMicroseconds(10);
        GPIO.out1_w1ts.val = BIT;
        portEXIT_CRITICAL(&mux);
        delayMicroseconds(55);
    } else {
        portENTER_CRITICAL(&mux);
        driveLow();
        delayMicroseconds(65);
        GPIO.out1_w1ts.val = BIT;
        portEXIT_CRITICAL(&mux);
        delayMicroseconds(5);
    }
}

uint8_t IRAM_ATTR readBit() {
    portENTER_CRITICAL(&mux);
    driveLow();
    delayMicroseconds(3);
    release();
    delayMicroseconds(10);
    const uint8_t bit = high() ? 1 : 0;
    portEXIT_CRITICAL(&mux);
    delayMicroseconds(53);
    return bit;
}

void writeByte(uint8_t value) {
    for (uint8_t mask = 0x01; mask; mask <<= 1) writeBit((value & mask) ? 1 : 0);
    portENTER_CRITICAL(&mux);
    release();
    portEXIT_CRITICAL(&mux);
}

uint8_t readByte() {
    uint8_t value = 0;
    for (uint8_t mask = 0x01; mask; mask <<= 1) if (readBit()) value |= mask;
    return value;
}
}

#elif defined(CONFIG_IDF_TARGET_ESP32C5)
#include "hal/gpio_ll.h"

namespace DsBus {
static_assert(PIN == 10, "ESP32-C5 DS18B20 driver must use GPIO10");
void prepare() {
    gpio_ll_input_enable(&GPIO, PIN);
    gpio_ll_pullup_en(&GPIO, PIN);
}
namespace {
void IRAM_ATTR driveLow() {
    gpio_ll_set_level(&GPIO, PIN, 0);
    gpio_ll_output_enable(&GPIO, PIN);
}
void IRAM_ATTR release() {
    gpio_ll_output_disable(&GPIO, PIN);
}
void IRAM_ATTR driveHigh() {
    gpio_ll_set_level(&GPIO, PIN, 1);
    gpio_ll_output_enable(&GPIO, PIN);
}
bool IRAM_ATTR high() {
    return gpio_ll_get_level(&GPIO, PIN) != 0;
}
}

bool IRAM_ATTR reset() {
    release();
    for (uint8_t n = 0; n < 125; n++) {
        if (high()) break;
        delayMicroseconds(2);
        if (n == 124) return false;
    }
    driveLow();
    delayMicroseconds(480);
    release();
    delayMicroseconds(70);
    const bool present = !high();
    delayMicroseconds(410);
    return present;
}

void IRAM_ATTR writeBit(uint8_t bit) {
    if (bit & 1) {
        driveLow();
        delayMicroseconds(10);
        driveHigh();
        delayMicroseconds(55);
    } else {
        driveLow();
        delayMicroseconds(65);
        driveHigh();
        delayMicroseconds(5);
    }
}

uint8_t IRAM_ATTR readBit() {
    driveLow();
    delayMicroseconds(3);
    release();
    delayMicroseconds(10);
    const uint8_t bit = high() ? 1 : 0;
    delayMicroseconds(53);
    return bit;
}

void writeByte(uint8_t value) {
    for (uint8_t mask = 0x01; mask; mask <<= 1) writeBit((value & mask) ? 1 : 0);
    release();
}

uint8_t readByte() {
    uint8_t value = 0;
    for (uint8_t mask = 0x01; mask; mask <<= 1) if (readBit()) value |= mask;
    return value;
}
}

#else
#error This sketch supports the ESP32 and the ESP32-C5.
#endif
