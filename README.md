# Diesel heater blue-wire controller (ESP32 + BSS138)

Phone control and live status for a cheap Chinese diesel air heater - the kind with the simple LCD controller on a red / blue / black cable. It talks the heater's own single-wire protocol, works **alongside the original display** (or without it), and serves a web page from an ESP32 that any phone on your WiFi can open.

Thanks to JR ([valleyprn-stack](https://github.com/valleyprn-stack)) for building the original controller and documenting the blue-wire protocol. [Original project](https://github.com/valleyprn-stack/diesel-heater-bluewire-esp32).

**Firmware v2.4.0.** The build selects the board. The classic ESP32 and the ESP32-C5 each get their own firmware, and that firmware fixes the pins. A BSS138 bidirectional logic-level converter translates between the heater's 5 V blue-wire bus and the 3.3 V GPIO. The classic port has passed simulated bus tests and is running on a physical heater.

![The three page styles](docs/images/page_styles.png)

## What it does

- **Start, stop, and set the level 1-6** from a phone. The original display stays plugged in and keeps working.
- **Live status decoded from the heater**: fan, glow plug, fuel pump, the actual phase it's in (fan up, preheat, ignition, running, shutdown, clearing, purge), the level, chamber temperature, and the supply voltage the OEM display shows.
- **Fault codes** (tentative E-number) and a START button that clears a fault, like the OEM display does.
- **Stats**: this run, how long it took to light, run time today, total hours, number of starts. Saved through power cuts.
- **Graph** of chamber temperature for the last hour.
- **Alerts**: fault, flame-out (glow plug coming back on mid-run, or the chamber dropping fast), slow ignition, not warming up, low / high battery.
- **Room sensor + auto modes**: choose a DHT22 or a DS18B20 in Settings. On the classic ESP32 those pins are GPIO32 and GPIO33. On the ESP32-C5 they are GPIO6 and GPIO10. *Thermostat* holds a room setpoint by finding the power level that holds it ("smooth hold" - eases down on the way up, then trims one level at a time, remembers the level that worked); *Frost guard* starts at a low temperature, runs low, shuts off. It learns how fast the room cools and how long a start takes to warm it. It uses the outside temperature only when the reading is under 2 hours old. It then decides whether to idle at level 1 or stop. Guard rails on everything: minimum run and rest times, max starts per hour, cold-night idle, no starts without a room reading. Every rail has its own switch. Both sensors feed those modes the same way. The DS18B20 has no humidity reading.
- **Chamber guard**: if the chamber sits under a floor (default 120 °C) while lit it adds a level, so a low burn doesn't coke the heater.
- **Master shut-off**: room over 75 °F for a minute → heater off, in every mode. A long Manual run gets asked "keep it running?" and stops if nobody answers.
- **History page**: 24 h / 7 d / 30 d / year - run time by level, starts, light-up times, room low/high, shut-offs and faults. Kept on the ESP32's flash through power cuts.
- **Black box** (`/diag`): why it last restarted, uptime, lowest free memory, WiFi signal, last web request; watches its own loop and web server and restarts itself if they hang. An ESP32 restart never touches the heater.
- **Three page styles** you pick from a dropdown: a burner cutaway, an OEM-style 7-segment LCD, and a car-cluster gauge. °C / °F. Home-screen icon and web manifest, so "Add to home screen" looks right.
- **Link icon**: the bars and the colour follow the connection's signal strength. Tap the icon to show that strength in dBm, and tap again to return to the bars.
- **RGB LED light show** on the classic ESP32, where the onboard LED is GPIO16: heartbeat when idle, flickering flame that grows with the level, glow-plug throb, cooling glow, red fault flashes. The ESP32-C5 build leaves that show off. GPIO27 on that board is the onboard LED and a boot pin.
- **Bluetooth browser access** on the classic ESP32, to the same dashboard, including Wi-Fi and hotspot settings. The ESP32-C5 build uses Wi-Fi and the hotspot. Bluetooth does not fit its app slot.
- **Log downloads** from the dashboard and History page.
- **Over-the-air updates** for the ESP32, mDNS (`http://heater.local`), and a fallback WiFi hotspot.

Everything the pages need is built into the ESP32 - no internet, no app, no cloud.

<img src="docs/images/page_states.png" alt="Fault, standby and preheat states" width="900">

## How the ESP32-only design works

```
Phone <-- Wi-Fi --> ESP32 <-- 3.3 V --> BSS138 <-- 5 V blue wire --> Heater
                                                  |
                                          Original LCD (optional)
```

The blue wire is a bidirectional, open-drain bus. Devices pull it low and release it so the pull-ups can restore the idle high level. A dedicated ESP32 task decodes the roughly 4 ms and 8 ms low pulses captured by the GPIO interrupt. The ESP32's RMT peripheral sends pulses on the same open-drain pin while Wi-Fi and the web UI run independently. With the LCD attached, the ESP32 sends commands in the quiet gap after the heater replies to the LCD. Without the LCD it sends its own heartbeat. See [the blue-wire protocol](docs/PROTOCOL.md) for frame timing and status decoding.

## Integrated USB-C PCB (Rev C)

> **Untested prototype.** Rev C passed KiCad checks and still needs production placement review and physical testing with a heater.

![Top-side assembly preview of the Rev C ESP32 USB-C board](hardware/bluewire-usbc-rev-c/rev-c-assembly-preview.jpg)

The board integrates the ESP32-WROOM-32E module, a 3.3 V regulator, and USB-C for 5 V power and firmware flashing. It includes a green power LED, BOOT and RESET buttons, and six labeled test pads. A slide switch selects a 3.3 V or 5 V heater-side pull-up on the BSS138 interface. JST SH sockets provide connections for heater data and ground, an external DS18B20, and a passive two-wire fuel sender with input protection and filtering. Sensor readings require compatible firmware.

See the [Rev C board guide](hardware/bluewire-usbc-rev-c/README.md) for the KiCad design, assembly drawing, pinouts, and full BOM. Download the [JLCPCB prototype package](hardware/bluewire-usbc-rev-c/manufacturing/bluewire-usbc-rev-c-jlcpcb-test-batch.zip) for the two-board test configuration, which leaves the heater and fuel sockets unpopulated. The parts and wiring below cover the separate dev-board build.

## Parts

- One development board and a regulated 5 V supply, such as USB or a 12 V to 5 V converter. Use an ESP32-WROOM board for the classic build, or an ESP32-C5-WROOM-1 board whose header matches the ESP32-S3-DevKitC-1 pinout for the C5 build. Flash the firmware built for that chip.
- BSS138 bidirectional logic-level converter module. One channel is enough.
- Two **10 kΩ pull-up resistors** for a discrete BSS138 circuit or a module without onboard pull-ups. A module with 10 kΩ pull-ups on both sides already provides both resistors.
- Jumper wires.
- One room sensor for auto modes, chosen in Settings. A bare four-pin DHT22 needs its own **10 kΩ** data pull-up to 3.3 V. A DS18B20 needs a **4.7 kΩ** pull-up from DQ to 3.3 V. Power either sensor from 3.3 V. Install Adafruit's DHT Sensor Library and Adafruit Unified Sensor for the sketch. The DS18B20 reader is included in the sketch.

## Classic ESP32 wiring

The classic build uses these pins. An existing board keeps this wiring.

![ESP32 wiring for the BSS138 heater interface on GPIO27, a DS18B20 on GPIO33, and a two-wire resistive fuel sender on GPIO34 through a protected, filtered divider](docs/images/wiring_bss138.svg)

| Connection | Wiring |
|------------|--------|
| Low-side supply | ESP32 **3V3** → converter **LV** |
| High-side supply | Regulated **5 V** → converter **HV** |
| Low-side data | ESP32 **GPIO27** ↔ converter **LV1** |
| High-side data | Converter **HV1** ↔ heater **blue** wire. The original LCD can stay connected to the same bus. |
| Ground | Join ESP32 **GND**, converter **GND**, 5 V supply ground, and heater **black** wire. |
| Heater red wire | Leave it on the original display harness. Keep it separate from the converter's regulated 5 V supply. |
| Optional DHT22 | **+** → ESP32 **3V3**, **−** → **GND**, **data** → **GPIO32**. For a bare sensor, fit a **10 kΩ** resistor from data to **3V3**. |
| Optional DS18B20 | **VDD** → ESP32 **3V3**, **DQ** → **GPIO33**, **GND** → common ground. Fit a **4.7 kΩ** pull-up from **DQ** to **3V3**. |
| Optional fuel sender | Connect an isolated passive two-wire sender between the sender signal and common ground. The illustrated **3.3 V divider and protection circuit** feeds **GPIO34 (ADC1)**. |

Choose **DS18B20 on GPIO 33** in Settings to read that sensor. The fuel sender still needs firmware that supports it. Check the probe pinout and use a fuel sender whose manufacturer permits the circuit's excitation for the intended installation. [Rev C sensor schematic](hardware/bluewire-usbc-rev-c/schematic.pdf)

## ESP32-C5 wiring

Flash the **ESP32C5 Dev Module** build. The pictured board is an ESP32-C5-WROOM-1 with the ESP32-S3-DevKitC-1 header. GPIO27 is broken out, and it is also the onboard RGB LED and a boot strapping pin, so the blue wire does not use it.

![ESP32-C5 wiring for the BSS138 heater interface on GPIO23, a DHT22 on GPIO6, and a DS18B20 on GPIO10](docs/images/wiring_esp32c5.svg)

| Connection | Wiring |
|------------|--------|
| Low-side supply | ESP32-C5 **3V3** → converter **LV** |
| High-side supply | Regulated **5 V** → converter **HV** |
| Low-side data | ESP32-C5 **GPIO23** ↔ converter **LV1**. On the right header, between GPIO24 and GPIO15. |
| High-side data | Converter **HV1** ↔ heater **blue** wire. The original LCD can stay connected to the same bus. |
| Ground | Join ESP32-C5 **GND**, converter **GND**, 5 V supply ground, and heater **black** wire. |
| Heater red wire | Leave it on the original display harness. Keep it separate from the converter's regulated 5 V supply. |
| Optional DHT22 | **+** → **3V3**, **−** → **GND**, **data** → **GPIO6**. On the left header, between GPIO1 and GPIO7. For a bare sensor, fit a **10 kΩ** resistor from data to **3V3**. |
| Optional DS18B20 | **VDD** → **3V3**, **DQ** → **GPIO10**, **GND** → common ground. On the left header, between GPIO9 and GPIO26. Fit a **4.7 kΩ** pull-up from **DQ** to **3V3**. |
| Leave free | **GPIO27** (onboard RGB LED and boot strap), **GPIO28** (BOOT), **GPIO13** and **GPIO14** (USB), **GPIO11** and **GPIO12** (serial console). |

Settings still chooses DHT22 or DS18B20. The page names GPIO6 and GPIO10, and it shows **Board: ESP32-C5**. The fuel-sender circuit from the classic diagram is not used here, because GPIO34 does not exist on this chip and that sender has no firmware yet. This build does not include Bluetooth. Use the Wi-Fi dashboard or the hotspot.

Use one **10 kΩ** pull-up from **LV1 to 3V3** and one from **HV1 to regulated 5 V**. These resistors set the idle voltage on each side while allowing either end to pull the line low. This is the standard value on modules such as the [Adafruit BSS138 breakout](https://www.adafruit.com/product/757) and a starting value for the millisecond pulses on this bus. The heater and LCD can also contribute high-side pull-ups. Verify the idle levels and pulse edges on your heater before finalizing the circuit. The ESP32 GPIO must release the bus for a high level and drive it only to pull it low. For a discrete BSS138, connect the **gate to 3V3**, **source to LV1**, and **drain to HV1**. See [NXP application note AN10441](https://cdn-shop.adafruit.com/datasheets/AN10441.pdf).

## Setup

1. Wire the dev-board build as shown above, or follow the [Rev C board guide](hardware/bluewire-usbc-rev-c/README.md).
2. Install **ESP32 by Espressif Systems 3.3.11** in Arduino Boards Manager. Install **NimBLE-Arduino 2.5.2**, the **Adafruit DHT sensor library**, and **Adafruit Unified Sensor** in Library Manager. For the classic board, select **ESP32 Dev Module**. For the ESP32-C5 board, select **ESP32C5 Dev Module**. Use **4 MB flash** and the sketch's [partition table](firmware/heater_web_esp32/partitions.csv), which provides two 1600 KiB OTA slots and 768 KiB for LittleFS. Upload only the build made for the chip on the board.
3. Upload `firmware/heater_web_esp32/heater_web_esp32.ino` by USB. Upgrading from the default or v2.2.0 Minimal SPIFFS layout requires a USB upload of the new partition table. Export any logs you want to keep, or back up LittleFS and rebuild its image for the new partition size to migrate existing files. Upgrading a board that already uses the included partition table can be done over Wi-Fi.
4. With home Wi-Fi settings blank, connect to the **HeaterCtl** hotspot with password `heater123` and open `http://192.168.4.1`. Open the **Settings** cog next to **Diesel Heater** to configure the network over the hotspot or a paired Bluetooth dashboard. You can also set optional home Wi-Fi defaults in the sketch before building.

After connecting to home Wi-Fi, open `http://heater.local` or the IP printed by Serial Monitor at **115200 baud**. The hotspot is available as a fallback when the home network is unavailable. OTA updates work after the first upload with the new partition layout.

ESP32 core 3.3.11 and NimBLE-Arduino 2.5.2 were used for the Bluetooth build. Core 3.3.13 ran out of instruction RAM when linking for the original ESP32.

## Connect over Bluetooth

1. Open [Heater Bluetooth](https://frviana.github.io/diesel-heater-bluewire-esp32/bluetooth.html) in a browser with Web Bluetooth support, such as Chrome on Android or a supported desktop. For a local desktop copy, run `python3 -m http.server 8000 --directory docs --bind 127.0.0.1` from the repository, then open `http://127.0.0.1:8000/bluetooth.html`.
2. Choose **Connect over Bluetooth**, select **HeaterCtl BLE**, and enter the pairing code printed by the ESP32 in USB Serial Monitor at **115200 baud** if prompted.
3. Use the dashboard directly or open **Wi‑Fi and hotspot settings**. Home Wi-Fi must be 2.4 GHz. The ESP32 stores the settings across restarts. Clear the home network name to use the hotspot. Leaving a password field blank keeps the saved password for the same network, and the **Open network** checkbox sets up a password-free home network.

The page that starts the Bluetooth connection uses HTTPS or localhost. After pairing, dashboard files, controls, settings, and logs travel directly between the browser and ESP32 over BLE. The Wi-Fi connection can stay active while you use Bluetooth. Look for **HeaterCtl BLE** in the browser picker. Use the Wi-Fi or hotspot dashboard if the browser does not provide Web Bluetooth. [Chrome Web Bluetooth requirements](https://developer.chrome.com/docs/capabilities/bluetooth)

On iPhone, the system Bluetooth list is not a discovery test for this custom BLE service. A native BLE scanner can check whether the board is advertising. Safari does not provide Web Bluetooth for this dashboard. Open `http://heater.local` on the heater's Wi-Fi network, or join the heater's hotspot and open `http://192.168.4.1`. [Apple Core Bluetooth documentation](https://developer.apple.com/documentation/corebluetooth) · [WebKit Web Bluetooth status](https://bugs.webkit.org/show_bug.cgi?id=238049)

### Dashboard settings

The header shows the connection for the current dashboard session (**Bluetooth**, **Hotspot**, or **Wi-Fi**). Use the cog next to **Diesel Heater** for these settings.

- **Network** scans nearby 2.4 GHz networks and lets you choose one, enter a password, or join an open network. It reports the connected SSID and signal strength in dBm. You can also rename the fallback hotspot and set a new password. Leave its password field blank to keep the saved password. Changing a network can disconnect the current session. Reconnect through the new network, the fallback hotspot, or Bluetooth.
- **Date & Time** syncs from the phone when the ESP32 clock is unset, including on an offline hotspot or Bluetooth session. Use **Sync from phone** for a manual sync. **Use phone timezone** fills the timezone field for the next sync. The saved IANA timezone controls local-day history and follows the rules bundled with the firmware. NTP continues on home Wi-Fi. After a power loss, an offline ESP32 needs a fresh sync before it has valid wall-clock time.
- **Controller type** selects the verified **Standard BlueWire** protocol or **Listen-only (unknown controller)**. Restart after changing the type. Listen-only keeps the data pin in input mode and allows observations from the LCD and heater without transmitting. A controller with different commands needs a verified protocol definition before the app can control it.
- **Outside weather** saves a location for the [Open-Meteo](https://open-meteo.com/) outside temperature, which needs no account or key. **Use this device's location** works on the HTTPS Bluetooth page. Browsers block location on `http://heater.local`, so type a place, such as `Banff`, or coordinates, such as `51.18,-115.57`. On home Wi-Fi the ESP32 fetches the temperature every 15 minutes. On the hotspot or Bluetooth the open dashboard fetches it through the phone. The header shows it to the right of the cog while the reading is under 2 hours old.
- **Room sensor** shows the board this firmware was built for and selects the **DHT22** or the **DS18B20**. The classic build reads GPIO 32 or GPIO 33. The ESP32-C5 build reads GPIO 6 or GPIO 10. The change is saved and used immediately. Power either sensor from 3.3 V, not through a level shifter. The DHT22 reports humidity. The DS18B20 reports temperature only, and the thermostat uses that temperature the same way.

### Download logs

**Download logs** exports recent events and diagnostics over Wi-Fi or Bluetooth. **History → Heater log** sets the persistent log level and retention limit. Open History through Wi-Fi or the hotspot to download the full TSV.

| Level | Contents |
| --- | --- |
| Events | Commands and acknowledgments, phase and link changes, alerts, and faults |
| Telemetry (default) | Events plus chamber temperatures, equipment flags, heat level, standby voltage, and periodic status |
| Debug | Telemetry plus each complete PWM frame accepted by the receiver and each ESP32 transmission, including repeats and unrecognized hexadecimal codes |

Debug records distinguish LCD requests, heater frames and ESP32 transmissions. The export reports discarded decoder frames or queue overflows when detected. Use Debug and Listen-only together to observe an unfamiliar LCD/heater pair without ESP32 commands on the wire. A temperature measured privately by the LCD can only be recovered if the LCD or heater actually sends it over the bus.

Storage limits are **64, 128, 256, or 512 KiB** (default **256 KiB**). The oldest data rotates out automatically. Reducing the limit trims older entries immediately. The TSV includes UTC seconds, monotonic uptime within the current boot, and a local time column rendered in the heater's selected timezone at export. Unsynced rows retain their uptime and have no wall-clock timestamp. Use the time-sync event's UTC and uptime to correlate earlier rows from the same boot.

## The chamber temperature

The heater reports a raw count, not degrees. `CAL[]` in the ESP32 sketch maps it to °C using readings taken off the OEM display's own chamber screen. If your heater's numbers differ, swap in your own pairs.

The OEM display only asks for chamber temperature while you're on its chamber screen, so the ESP32 polls it every 5 s while the heater runs or cools (button on the page: 5 s / 30 s / off).

## API

The pages use a small JSON API you can use too:

| Endpoint | |
|----------|-|
| `GET /api/status` | everything: state, phase, level, flags, chamber °C, volts, fault code, stats, alert, log |
| `GET /api/history` | last hour of chamber °C, one point per 15 s, plus a state letter per point |
| `GET /api/heater-log` | Download the persistent heater log as TSV over Wi-Fi |
| `GET /api/heater-log/settings` | Current storage limit and bytes used |
| `POST /api/heater-log/settings` | Set `limitKiB` (64, 128, 256, or 512) and/or `level` (`events`, `telemetry`, or `debug`) |
| `GET /api/network`, `POST /api/network` | Connection details and saved Wi-Fi and hotspot settings |
| `POST /api/network/scan`, `GET /api/network/scan` | Start a scan and fetch its result |
| `GET /api/time`, `POST /api/time` | Read the clock or sync with `epoch` (UTC seconds) and optional `zone` (IANA timezone) |
| `GET /api/controller`, `POST /api/controller` | Read or select `type=standard\|monitor` |
| `GET /api/room-sensor`, `POST /api/room-sensor` | Read or select `sensor=dht22\|ds18b20` |
| `GET /api/cmd?c=on\|off\|up\|down` | send a command |
| `GET /api/cmd?c=level&n=1..6` | step to a level |
| `GET /api/cmd?c=chamber&n=0..60` | chamber poll interval in seconds (0 = off) |
| `GET /api/unit?u=C\|F`, `/api/theme?t=burner\|lcd\|dash` | saved settings |
| `GET /api/auto?mode=manual\|thermo\|frost` | pick the mode; add any of `sp ease onBand offBand frostOn frostOff frostLvl minRun minOff coldRest mtMin thSmooth` to change a setting |
| `GET /api/keep?...` | answer the "keep it running?" prompt |
| `GET /api/hist?...` | history data behind `/history` |
| `GET /api/weather`, `POST /api/weather` | Read the location and outside reading. POST `lat`, `lon`, `place` to save a location, `clear=1` to remove it, or `t` and `obs` (unix seconds) to send a reading. The ESP32 rejects observations older than 2 hours |
| `GET /diag` | the black box log |

On HTTP, network, clock, scan, controller, room-sensor, and weather POST requests use the `X-Heater-Settings: 1` header and form-encoded fields. The paired Bluetooth dashboard sends the same settings over its existing connection.

## Light show

<img src="docs/images/led_show.png" alt="LED colours for every state" width="700">

## Repo layout

```
firmware/heater_bridge_nano/   Original Nano bus bridge, kept for reference and simulation
firmware/heater_web_esp32/     ESP32 blue-wire and web controller
    board_profile.h                             classic ESP32 and ESP32-C5 pin maps
    bluewire.cpp / bluewire*.h                  GPIO capture, RMT transmission and bus scheduling
    thermostat.h / safety.h / chamber_guard.h   auto modes, master shut-off, chamber floor
    heater_log.h                              event, telemetry and raw PWM trace storage
    clock_config.h / time_zones.h              clock sync and IANA timezone rules
    weather.h                                   Open-Meteo outside temperature for the header and frost guard
    histlog.h / diag.h / dht22.h                history on LittleFS, black box, room sensor
    web_*.h                                     generated pages (don't edit - see web_src)
    led_show.h                                  the LED engine
web_src/                       page sources - edit these, then run build_pages.py to regenerate web_*.h
tools/bus_sim/                 PC simulation of the bus (display + heater + bridge) to check timing changes
tools/*_test.cpp               host tests: g++ -std=c++17 -o t tools/frost_guard_test.cpp && ./t
docs/                          protocol write-up and pictures
```

## Safety

This is a fuel-burning appliance. This project only sends the same button presses the original display sends - the heater's own controller still runs the burn, the safety shutdowns and the fault logic - but you are still remotely starting a combustion heater. Keep it installed properly with outside combustion air and exhaust, keep a CO alarm in the space, and don't run it unattended where that isn't safe. Use at your own risk.

## Still to do

- Try display byte `0x54` and see what the heater's answer means (see PROTOCOL.md).
- Verify GPIO27 timing, OEM display coexistence, and standalone operation on a physical heater.

## Credits

- [kellerman/vevor_pwm](https://github.com/kellerman/vevor_pwm) - an ESPHome take on the same pulse protocol; our bit values match theirs.
- [sashko2000/diesel-heater-esphome](https://github.com/sashko2000/diesel-heater-esphome) - a third independent decode of this bus, with a closed-form thermistor curve that agrees with our calibration table (details in PROTOCOL.md).
- [alxkalb/vevor-8kw-diesel-heater-esphome](https://github.com/alxkalb/vevor-8kw-diesel-heater-esphome) - their notes pointed us to the standby voltage, the phase flags and the fault words (they read the bits inverted).
- [zatakon/vevor_heater_control issue #7](https://github.com/zatakon/vevor_heater_control/issues/7) - the useful heads-up that the blue-LCD 3-wire controllers are not the 4800-baud UART kind.

Original project built by JR (valleyprn-stack) with Claude. MIT license.
