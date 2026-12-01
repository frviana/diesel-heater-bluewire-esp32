# Blue-wire ESP32 USB-C controller · Rev C

> **Untested prototype.** Rev C passed KiCad electrical, layout, and schematic-to-board checks. The JLCPCB production placement still needs confirmation, and no assembled Rev C board has been bench-tested or tested with a heater.

Rev C is a single 58 × 44.5 mm board with an ESP32-WROOM-32E-N4 module, a 3.3 V regulator, and a USB-C port for 5 V power and firmware flashing. A CH340C connects USB to the ESP32 serial port, and BOOT and RESET buttons select download mode. The green PWR LED is wired to the regulated 3.3 V rail. Six rear pads provide probe access to 5 V, 3.3 V, ground, ESP32 TX and RX, and the heater's blue wire. [KiCad project](bluewire-usbc.kicad_pro) · [Schematic](schematic.pdf) · [Rear test pads](test-pads-bottom.pdf)

## Connect the board

The fully populated board uses keyed **JST SH 1.0 mm** sockets. Check the mating pigtail pin order before connecting it.

| Socket | Pin order | Circuit |
|---|---|---|
| **J2 HEATER** | 1 BLUE, 2 GND | BSS138 bidirectional interface to GPIO27. SW3 selects a 3.3 V or 5 V heater-side pull-up. |
| **J3 TEMP** | 1 3.3 V, 2 DQ, 3 GND | External DS18B20 input on GPIO33 with a 4.7 kΩ pull-up. |
| **J4 FUEL** | 1 sender signal, 2 sender return / GND | Passive two-wire resistive sender input on GPIO34 (ADC1), with a current-limiting divider, transient clamps, and a noise filter. |

With both devices powered off, set **SW3** to the heater controller's blue-wire idle voltage. Power the board from a regulated **5 V USB-C supply rated for at least 1 A**. Leave the heater's red supply wire on its original harness. Use an isolated, passive fuel sender whose manufacturer permits this excitation for the tank installation. The fuel input has a nominal short-circuit excitation of 3.33 mA and lacks intrinsic-safety certification.

The published firmware provides heater control, the web UI, and the J3 DS18B20 when Settings is set to that sensor. Reading J4 still requires firmware that supports the resistive sender input.

## Two-board JLCPCB test order

Extract the [test-batch package](manufacturing/bluewire-usbc-rev-c-jlcpcb-test-batch.zip). Upload the three files below to their respective fields.

| JLCPCB field | File |
|---|---|
| PCB file | [Rev C Gerbers and drills ZIP](manufacturing/bluewire-usbc-rev-c-gerbers.zip) |
| Assembly BOM | [Rev C test-batch BOM](manufacturing/bluewire-usbc-rev-c-test-bom.csv) |
| Component placement list (CPL) | [Rev C test-batch CPL](manufacturing/bluewire-usbc-rev-c-test-cpl.csv) |

Use **Economic PCBA**, **Top Side**, and **2 assembled boards**. The 58 × 44.5 mm PCB uses **2-layer FR-4, 1.6 mm, 1 oz copper, and green solder mask**. Use OSP if the checkout offers it with Economic assembly for this order. Lead-Free HASL and ENIG are the published alternatives. [JLCPCB assembly capabilities](https://jlcpcb.com/capabilities/pcb-assembly-capabilities)

The test-batch files specify **33 placements per board**, with the J2 heater and J4 fuel sockets intentionally unpopulated. Their pads are available for fitting the sockets later. For 35 placements with both sockets populated, use the [full BOM](manufacturing/bluewire-usbc-rev-c-bom.csv) and [full CPL](manufacturing/bluewire-usbc-rev-c-cpl.csv) together.

### Placement review

The CPL uses JLCPCB placement rotations and origin offsets based on the Rev B checkout preview. Compare the new preview and the production placement file to the [top assembly drawing](assembly-top.pdf). Enable **Confirm Parts Placement** in the order. [JLCPCB placement review](https://jlcpcb.com/blog/turnkey-pcb-assembly)

| Part | Check against the board |
|---|---|
| U1 · ESP32 | All three contact rows align and the antenna extends 6.24 mm past the board edge opposite USB-C. Pin 1 is at the left end of the antenna edge of the module. |
| J1 · USB-C | Port faces out and all signal contacts, locating posts, and shell tabs line up. |
| SW3 · voltage selector | Actuator points out and the three leads and two locating posts line up. |
| U2 · regulator | Large ground tab sits on the large pad to its left, with the USB-C edge at the bottom. |
| U3 · USB-to-UART | Long axis points toward USB-C, with pin 1 at the upper left. |
| D1, D3, Q1 and J3 | Match the numbered pads and polarity or pin 1 shown on the top drawing. |
| D5 · PWR LED | Cathode is the left pad with the USB-C edge at the bottom. |

Suggested PCBA remark

> The U1 antenna intentionally overhangs the board edge by 6.24 mm. Please verify U1, J1 and SW3 placement and tooling clearance against the Rev C top assembly drawing. The test-batch BOM leaves J2 and J4 unpopulated.

## Flash and bench-test

1. With the heater disconnected, connect a USB-C data cable to a computer. Check the PWR LED and measure the 3.3 V rail at the rear pad.
2. Follow the [firmware setup instructions](../../README.md#setup) using **ESP32 Dev Module** and **4 MB flash**. Set `LED_MAX` to `0` for this board's firmware build. The PWR LED is hardwired.
3. Hold **BOOT**, tap **RESET**, then release **BOOT** to enter download mode. Upload via the CH340C serial port. Tap **RESET** after upload. Confirm serial output at 115200 baud and Wi-Fi before connecting the heater. [ESP32 boot mode guide](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html)

The ESP32 footprint and CH340C symbol are derived from the KiCad libraries. The footprint allows the antenna to overhang the board, and the symbol reflects the CH340C's V3 pin wired to the 3.3 V supply. [KiCad library license](https://www.kicad.org/libraries/license/)
