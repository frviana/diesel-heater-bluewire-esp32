# The "blue wire" protocol

This describes what we decoded on the 3-wire link between a cheap Chinese diesel air heater and its simple LCD controller (the kind with the red / blue / black cable). It was worked out on one heater with a logic analyzer and an Arduino, then confirmed by controlling the heater with it for real. Your heater may differ. Treat anything marked *tentative* as exactly that.

These heaters do **not** all speak the same language. Some use a 4800-baud UART, some (like the Afterburner-style controllers) use another serial scheme. This one is a slow pulse-width code on a single wire. If your logic analyzer shows 4 ms and 8 ms low pulses about 12 ms apart, you're in the right place.

## Wiring

| Wire  | What it is |
|-------|------------|
| Blue  | Data. One wire, both directions, idles HIGH at 5 V. |
| Black | Ground. |
| Red   | Supply for the display. Not used here. Meter it before you touch it. |

The data line is **open drain**: whoever is talking pulls it LOW, and the heater/display pull-ups bring it back HIGH. Never drive it HIGH. On an Arduino that means `digitalWrite(pin, LOW); pinMode(pin, OUTPUT);` to pull low and `pinMode(pin, INPUT_PULLUP)` to let go.

## Frame format

```
start      bit        bit        bit
____      ___    __   ___    __
    |    |   |  |  | |   |  |
    |____|   |__|  |_|   |__|  ...
    30 ms   gap+LOW  gap+LOW
```

- A frame starts with the line held **LOW for 30 ms**.
- Then each bit is a **12.05 ms slot**: the line goes HIGH (gap), then LOW for the rest of the slot.
- **LOW for 8 ms = 1, LOW for 4 ms = 0** (so the HIGH gap is about 4 ms for a 1 and 8 ms for a 0).
- Most significant bit first.
- Display to heater: **8 bits**, about once a second. Heater answers with **16 bits** straight after.
- A display frame takes about 126 ms, a heater reply about 223 ms.

Receive window we use: 2.5-5.5 ms LOW = 0, 6.5-9.5 ms LOW = 1, any edge gap over 12 ms ends the frame.

Bit convention note: the values here match [kellerman/vevor_pwm](https://github.com/kellerman/vevor_pwm). The notes in [alxkalb/vevor-8kw-diesel-heater-esphome](https://github.com/alxkalb/vevor-8kw-diesel-heater-esphome) read the pulses the other way round, so every value there is bit-inverted compared to this page (their `0x8CC9` is our `0x7336`).

[sashko2000/diesel-heater-esphome](https://github.com/sashko2000/diesel-heater-esphome/blob/main/docs/protocol.md) is a third independent decode of this same bus (a VEVOR with the 5-button LCD) and also reads the bits inverted. Their table lines up with ours exactly once you flip it:

| sashko2000 | this page | meaning |
|------------|-----------|---------|
| `A6` | `0x59` | heartbeat / status request |
| `A2` | `0x5D` | power |
| `A3` | `0x5C` | level up |
| `A4` | `0x5B` | level down |
| `AF` | `0x50` | chamber temperature request |
| `AB` | `0x54` | Supply voltage while running. The heater answers `0x5FF3` at 12 V and `0x5FF4` at 11 V, the same `0xFF - volts` encoding as standby. |
| `600D` idle, `6Cxx` running, `xxC0` purge | `0x9FF2`, `0x93xx`, `0xxx3F` | status words, same layout as below |

So this protocol is not one heater's oddity: at least three of us have found it on heaters sold under different names (ours is badged Ethovia, theirs VEVOR). If your 3-wire LCD has levels 1-6 and a 433 MHz icon, it is probably this bus.

**What this bus can't do.** The display only ever sends 8 bits, and five of the 256 values are spoken for. There is no room in a frame for "pump 1.4 Hz" or "fan 1500 RPM", so the pump / fan tuning that the 25000-baud Afterburner-style controllers carry in every frame (min/max pump Hz, min/max fan RPM, altitude) does not cross this wire. On these heaters the level tables appear to live in the heater's own board. If you find a hidden menu on your display, put a logic analyzer on the blue wire while you change a value - if nothing new appears, the setting never left the display.

## What the display sends

| Byte | Meaning |
|------|---------|
| `0x59` | Heartbeat / "give me your status". Sent about once a second. |
| `0x50` | "Give me the chamber temperature". The OEM display only sends this while it's on its chamber screen. Its OK button never goes on the wire - it just switches the display to asking for `0x50`. |

**Commands are a heartbeat with some bits flipped, for one frame:**

| Command | Byte | (= `0x59` XOR) |
|---------|------|----------------|
| Power (on / off / clear fault) | `0x5D` | `0x04` |
| Level down | `0x5B` | `0x02` |
| Level up | `0x5C` | `0x05` |
| LCD thermostat to manual | `0x5E` | `0x07` |

Power, level up, and level down are confirmed on a real heater. `0x5E` was captured once, while the heater was already lit on the LCD thermostat. The LCD sent it, and the next status word was a normal level (`0x93BD`, level 3). It has not been tried from idle or during startup.

While that thermostat screen is up, the LCD also sends `0x8F` about once a second. The heater answers `0x93B9`: fan and pump on, glow off, and a low byte one below the level range. The heartbeat in that mode is answered with `0xAFFA`, which is not a status word. The room temperature and the thermostat setpoint stay in the LCD and do not appear on this bus.

## What the heater answers

### Status word `0x9???` (answer to `0x59`)

```
 1001  F F F F  LLLL LLLL
 '9'   flags    low byte
```

**Flags nibble, active LOW (0 = on):**

| Bit | Meaning |
|-----|---------|
| 3 | Fan running |
| 2 | Fuel pump ticking |
| 1 | Unknown (always 1 so far) |
| 0 | Glow plug on |

**Low byte:**

| Value | State | Extra |
|-------|-------|-------|
| `0xE0`-`0xFF` | Standby | **supply volts = `0xFF - low`** (`0x9FF3` = 12 V, matches the OEM display) |
| `0xBA`-`0xBF` | Running | **level = `0xC0 - low`** (`0xBF` = level 1 ... `0xBA` = level 6) |
| `0xB9` | Running, LCD thermostat | Fan and pump on, no manual level. Seen as `0x93B9` while the LCD sets the heat from its own sensor. |
| `0x3F` | Cooling down / shutting down | |

Standby reports the supply voltage in the status word, in whole volts. While running, the LCD asks with `0x54` and the heater answers `0x5FFx`.

**Phases** come from the flags. These are the words we saw going through a start and a stop:

| Word | Flags on | Phase |
|------|----------|-------|
| `9FBD` | none | Start requested |
| `97xx` | fan | Fan spinning up |
| `96xx` | fan + glow | Preheat (glow plug heating) |
| `92xx` | fan + pump + glow | Ignition |
| `93xx` | fan + pump | Running (lit) |
| `9B3F` / `933F` | pump (+ fan) | Shutdown, last fuel burning off |
| `963F` | fan + glow | Clearing (glow plug burns off leftovers) |
| `973F` | fan | Purge / cool-down |
| `9FFx` | none | Standby again |

On our heater, from pressing ON to the glow plug switching off with the pump running ("lit") took **125 s**, twice in a row. A full stop from RUN to standby took about **4 minutes**.

### Chamber word `0xB???` (answer to `0x50`)

`0xB` + a **12-bit raw count** that **falls as the chamber heats**. Calibrated against the OEM display's own chamber readout:

| Raw | 3859 | 3722 | 3254 | 3144 | 3118 | 3110 | 3100 |
|-----|------|------|------|------|------|------|------|
| °C  | 34   | 50   | 114  | 160  | 180  | 190  | 200  |

Straight lines between the points work well. Outside 34-200 °C we extrapolate and mark the reading as approximate.

If you'd rather not calibrate, sashko2000 fitted a closed-form thermistor curve on their heater. Their raw count is the bit-inverse of ours, so with `r = 4095 - raw`:

```
T[K] = 4055.85 / ( ln(1023 / r - 1) + 12.0813 )        T[°C] = T[K] - 273.15
```

Run against our 7 calibration points it reads 2-4 °C low across the range (6 °C at the 160 °C point), and their own fit error is about 2 °C, so the two sensors are the same part. The table above is the better choice if you have an OEM display to read; the formula is good enough for "is the chamber hot enough" logic with no calibration at all.

The heater did not answer the chamber request during the CLEARING phase right after a stop (the OEM display won't show chamber temperature then either).

### Fault word `0x7???`

Same flags nibble as the status word. **E-code (tentative) = `((~low) & 0x3F) - 1`.**

The only fault sequence we have is alxkalb's empty-tank / no-ignition capture, converted to our bit convention: `7336` → `7636` → `7736` → `7FF6`, which works out to **E-08** with the formula. Per those same notes, pressing POWER while faulted clears the fault and restarts, like the OEM display does. We haven't had a fault on our heater to confirm either yet.

## Talking alongside the OEM display ("piggyback")

You can leave the original display plugged in and still send commands:

1. Listen. The display sends a byte, the heater answers.
2. About **25 ms after the heater's answer to the display**, send **one** frame of your own (a command or a `0x50`).
3. The heater answers you. Don't send again until the display's next cycle.
4. Never send right after the heater answered *your* frame, and never more than one extra frame per display cycle. The display keeps its 1-second rhythm and doesn't notice.

The display shows the new level when you send UP/DOWN this way, and starts / stops normally with POWER. With no display plugged in, just send `0x59` once a second yourself (we alternate it with `0x50` to get chamber temperature).

The bus simulator in `tools/bus_sim` replays these timings and checks for collisions if you change the scheduling.

## Still unknown

- Flags bit 1.
- The full E-code table (only E-08 is backed by a capture, and that one is borrowed).
- Whether the red wire is battery voltage or a regulated supply on every model.
- `0x54` (sashko2000's `AB`) - the one display byte seen on this bus that nobody has explained. The heater answers it.
- Whether anything on this bus can change the pump / fan tuning. We think not (see the bit convention note above).
- What other display bytes do. The bridge prints `REQ xx -> yyyy` the first time it sees a new byte, so walking through the OEM menus with it attached is an easy way to find them.
