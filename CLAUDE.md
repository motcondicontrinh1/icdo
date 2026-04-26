# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A web-based diagnostic tool for **Votol EM series** electric bike controllers. The system uses a browser (Chrome/Edge) communicating over Web Bluetooth (BLE GATT) to an ESP32 bridge, which relays commands over UART to the Votol IC — or to a Python simulator during development.

## System Architecture

```
[Browser - Chrome/Edge]
    ↕ Web Bluetooth API (BLE GATT)
[ESP32 WROOM-32 — BLE↔UART Bridge]
    ↕ UART Serial (9600 baud, TX/RX crossed)
[USB-TTL CP2102]
    ↕ pyserial
[Python Simulator — Votol EM emulation]
```

Three independent components built in this order:
1. **`simulator/`** — Python 3, reads COM port, responds with fake IC data
2. **`web-app/`** — React + Vite, Web Bluetooth wrapper + live data UI
3. **`firmware/`** — ESP32 Arduino C++, BLE GATT ↔ Serial2 bridge

## Development Commands

> Commands below will apply once the project is scaffolded per the proposed structure.

**Web app** (`web-app/`):
```bash
npm install
npm run dev       # Vite dev server — Web Bluetooth works on localhost
npm run build
```

**Simulator** (`simulator/`):
```bash
pip install -r requirements.txt
python votol_simulator.py
```

**Firmware** (`firmware/ble_uart_bridge/`): Use Arduino IDE or PlatformIO to compile and upload to ESP32.

## Votol EM Serial Protocol

All communication is **raw hex bytes**, 24-byte frames.

**Request (host → IC):**
```
c9 14 02 53 48 4f 57 00 00 00 00 00 aa 00 00 00 1e aa 04 67 00 f3 52 0d
```

**Response (IC → host):**

| Bytes | Field | Decode |
|---|---|---|
| B0~B1 | Header | `c0 14` (fixed) |
| B5~B6 | Voltage | `uint16 / 10` → Volts |
| B7~B8 | Current | `uint16 / 10` → Amps |
| B14~B15 | RPM | `uint16` raw |
| B16 | Controller temp | `value - 50` → °C |
| B17 | External temp | `value - 50` → °C |
| B20 | Gear/status bitmask | see below |
| B21 | Controller state enum | see below |
| B22 | Checksum | XOR of B0~B21 |
| B23 | End byte | `0d` (fixed) |

**B20 bitmask:** bits 0–1 = Gear (0=L,1=M,2=H,3=S), bit 2 = Reverse, bit 3 = Park, bit 4 = Brake, bit 5 = Antitheft, bit 6 = Side stand, bit 7 = Regen

**B21 enum:** 0=IDLE, 1=INIT, 2=START, 3=RUN, 4=STOP, 5=BRAKE, 6=WAIT, 7=FAULT

**Checksum:**
```python
checksum = 0
for b in frame[0:22]:
    checksum ^= b
# checksum == frame[22]
```
IC will not respond if checksum is wrong.

## Nordic UART Service (NUS) UUIDs

```
Service UUID    : 6E400001-B5A3-F393-E0A9-E50E24DCCA9E
TX Char (notify): 6E400003-B5A3-F393-E0A9-E50E24DCCA9E
RX Char (write) : 6E400002-B5A3-F393-E0A9-E50E24DCCA9E
```

Web app **writes** to RX to send commands; **subscribes notify** on TX to receive responses.

## Critical Technical Constraints

- **ESP32 firmware MUST use `BLEDevice.h`** — `BluetoothSerial.h` is Classic SPP and is incompatible with Web Bluetooth.
- **Serial baud rate MUST be 9600** — this is the Votol IC hardware requirement.
- **Web Bluetooth only works on HTTPS or localhost** — `vite dev` is sufficient during development.
- **`requestDevice()` requires a user gesture** — always trigger from a button click, never automatically.
- ESP32 GPIO is 3.3V; CP2102 USB-TTL is also 3.3V — no level shifter needed.
- ESP32 UART pins: GPIO16 (RX2), GPIO17 (TX2) — connect crossed to USB-TTL.

## Design System

UI follows a Tesla-inspired design system (documented in `DESIGN.md`). Key rules:

- **Colors:** Electric Blue `#3E6AE1` for primary CTAs only; `#FFFFFF` backgrounds; `#171A20` headings; `#393C41` body text; `#5C5E62` tertiary; `#F4F4F4` alternate surface.
- **Typography:** Universal Sans Display (hero, 40px/500) and Universal Sans Text (UI, 14px/400–500). No bold, no italic, no uppercase transforms.
- **Components:** 4px border-radius on all interactive elements; no shadows, no gradients, no decorative borders anywhere.
- **Transitions:** 0.33s cubic-bezier universally for all interactive state changes.
- **Layout:** 8px base spacing unit; viewport-height hero sections; at most two CTAs per screen.

## Coding Guidelines

- **Think before coding:** surface assumptions, name ambiguities, and tradeoffs before implementing. Ask if unclear.
- **Simplicity first:** minimum code to solve the problem — no speculative features, no one-off abstractions, no unnecessary configurability.
- **Surgical changes:** only touch what the task requires. Match existing style. Don't refactor unrelated code. Clean up only the orphans your own changes create.
- **Goal-driven:** define verifiable success criteria before starting. For multi-step tasks, state a brief plan with a check for each step.

## Protocol References

- `endless-sphere.com` — community reverse engineering thread "VOTOL serial communication protocol"
- `github.com/bananu7/votol` — reverse engineering notes and reference frames
- `github.com/Ming2k8-Coder/VotolAIO` — decoded protocols, packet sniff data
- `github.com/virgilm/votol_bt_interface` — BT interface reference
