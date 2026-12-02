# Changelog

Firmware versions refer to the ESP32 sketch. Releases through v1.9.5 used Nano bridge v1.2.

## v2.4.0

- **Outside weather** ([#16](https://github.com/frviana/diesel-heater-bluewire-esp32/issues/16)). Settings saves a location from the device or from a typed place or coordinates. On home Wi-Fi the ESP32 fetches the Open-Meteo outside temperature every 15 minutes. On the hotspot or Bluetooth the open dashboard fetches it through the phone. The header shows it to the right of the cog. A reading counts only while its observation is under 2 hours old.
- Frost guard learns how fast the room cools with the heater off. It also learns how long a start takes to warm the room. With a current outside temperature it learns the shed's heat-loss factor.
- Frost guard predicts how long the heater could stay off at the stop temperature before the room falls back to the start temperature. When that time is shorter than **Cold night if it restarts within**, frost guard idles at level 1 on the first cycle and does not stop and restart first. When the prediction grows, for example after sunrise, it stops. An outside temperature above the start temperature always means a stop.
- Frost guard starts early by its learned warm-up time, capped at 1.5 °C, so the room does not drop past the start temperature while the heater lights.
- Without weather or learned data, frost guard works as it did in v2.3.6. Learned values survive restarts.
- `/api/status` adds `wx`, plus `auto.rest` and `auto.lag`.

## v2.3.6

- The Link icon on the burner, LCD, and dash pages shows the connection as bars and a colour. Tap it to read the strength in dBm. Wi-Fi uses the controller's signal to the router, the hotspot uses the phone's signal to the controller, and Bluetooth uses that connection.

## v2.3.5

- The ESP32-C5 driver was talking to the classic pin numbers. The DS18B20 reader used GPIO33, which this chip does not have, and the blue wire used GPIO27, the onboard LED. Both now use the C5 map: DS18B20 on GPIO10 and the blue wire on GPIO23.

## v2.3.4

- The ESP32-C5 build reads a DHT22 with a 1 ms pulse timeout. The Adafruit reader holds interrupts off long enough to reboot that single-core board when the sensor does not answer. The classic ESP32 build still uses the Adafruit library.

## v2.3.3

- The firmware build selects the board. There is no board picker in Settings. The classic ESP32 build keeps blue wire GPIO27, DHT22 GPIO32, DS18B20 GPIO33, and the RGB light show on GPIO16.
- The ESP32-C5 build uses blue wire GPIO23, DHT22 GPIO6, and DS18B20 GPIO10. GPIO27 stays unused because it is the onboard RGB LED and a boot pin. GPIO13 and GPIO14 stay free for USB. The RGB light show is off on that board.
- Settings names the board and the sensor pins that build uses. The room-sensor choice still selects DHT22 or DS18B20.
- The ESP32-C5 build serves the web UI over Wi-Fi and the hotspot. Bluetooth stays on the classic ESP32 build. Adding it to the C5 image does not fit the 1600 KiB app slot.

## v2.3.2

- Settings can choose the room sensor: a DHT22 on GPIO32 or a DS18B20 on GPIO33. The choice is saved and the selected pin is read on the next pass through the loop.
- Thermostat, frost guard, history, and the master shut-off keep using that room temperature. The acceptance window and the 3-reading median are the same for both sensors. A DS18B20 sends no humidity.
- The default stays the DHT22, so an existing install keeps its current sensor until the setting is changed.

## v2.3.1

- Recognize a heater that is already lit on the LCD's own thermostat (`0x93B9`). The app shows THERMOSTAT, Stop still works, and level changes are refused because the room temperature stays in the LCD.
- Add Switch to manual. It sends `0x5E` (`0x59` XOR `0x07`), the byte the LCD sent when it left thermostat mode for a manual level.
- Ignore supply-voltage (`0x5xxx`) and thermostat heartbeat (`0xAxxx`) replies so they no longer clear a real run.
- The ESP32 room thermostat does not change the level while the LCD thermostat is in charge. The master shut-off still stops the heater.

## v2.3.0

- Show Bluetooth, Hotspot, or Wi-Fi for the current dashboard session and rename the dashboard to Diesel Heater.
- Add a settings cog with Wi-Fi scanning, connection signal strength, hotspot management, and phone clock sync over Bluetooth or the hotspot.
- Save the heater timezone and add local timestamps to the TSV while keeping UTC and uptime.
- Add Events, Telemetry and Debug log levels. Debug records LCD and heater frames and ESP32 transmissions, including repeated and unrecognized codes.
- Add the standard and listen-only controller choices for protocol investigation.
- Advertise the Bluetooth service UUID and device name explicitly and clarify discovery and pairing errors in the browser.

## v2.2.1

- Persist heater events, phase changes, chamber readings, and fault codes across reboots. Download the log as TSV from History on the Wi-Fi dashboard.
- Set a 64, 128, 256, or 512 KiB storage limit. The default is 256 KiB. The ESP32 automatically replaces the oldest log file and trims older entries when lowering the limit.
- Use two 1600 KiB OTA slots and 768 KiB of LittleFS on 4 MB boards. A USB upload is required when changing from an older partition layout.

## v2.2.0
- The browser can load and control the heater dashboard over paired Bluetooth Low Energy.
- Home Wi-Fi credentials and the fallback hotspot name and password can be changed over Bluetooth and persist across restarts.
- Download recent heater events and the diagnostic log from the dashboard over Wi-Fi or Bluetooth.
- The Bluetooth build uses two 1.9 MB OTA partitions on 4 MB ESP32 boards.

## v2.0.0
- The ESP32 reads and writes the blue-wire bus on GPIO27 through a BSS138 level converter. A dedicated bus task handles GPIO pulse capture, RMT transmission, and OEM display coexistence.
- The existing web pages, controls, automation, and status API now use the on-board bus task.
- The chamber poll interval applies in both standalone and OEM display modes.

## v1.9.5 - 2026-11-05
- Thermostat **smooth hold**: eases down on the way up to the setpoint, then trims one level at a time and learns the level that holds the room. Tuned on a two-node shed model fitted to a real warm-up; switch under More settings > Thermostat.
- Protocol doc: cross-reference to sashko2000's independent decode, closed-form chamber thermistor curve, unknown display byte `0x54`.

## v1.9.4 - 2026-11-04
- Home-screen icon + web manifest.

## v1.9.3 - 2026-11-04
- WiFi power saving off (fixes phones that couldn't reach the controller after being idle). Page reports "can't reach the controller" instead of spinning.

## v1.9.2
- Fix: false "not warming" alert when the ESP32 restarted mid-run.

## v1.9.1 - black box
- `/diag`: restart reason, uptime, lowest free memory, WiFi, last request. Loop and web-server watchdogs with self-restart. Garbled single frames no longer count as a stop/start.

## v1.9 - history
- `/history`: 24 h / 7 d / 30 d / year on LittleFS, saved every 10 min.

## v1.8
- Master shut-off at 75 °F in every mode; "keep it running?" prompt on long Manual runs. Pages gzipped.

## v1.7
- Chamber guard: adds a level when the chamber sits under the floor while lit.

## v1.6
- DHT22 room sensor; Thermostat and Frost guard modes with guard rails.

## v1.5 - 2026-10-25
- First public release: Nano bridge v1.2, three page styles, stats, chamber graph, alerts, LED show, OTA.
