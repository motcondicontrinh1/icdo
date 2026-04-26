#!/usr/bin/env python3
"""Votol EM serial simulator — responds to SHOW requests with fake live data."""

import sys
import serial

PORT = "COM3"
BAUD = 9600
FRAME_LEN = 24

SHOW_REQUEST = bytes([
    0xc9, 0x14, 0x02, 0x53, 0x48, 0x4f, 0x57,
    0x00, 0x00, 0x00, 0x00, 0x00, 0xaa, 0x00,
    0x00, 0x00, 0x1e, 0xaa, 0x04, 0x67, 0x00,
    0xf3, 0x52, 0x0d,
])


def xor_checksum(data: bytes) -> int:
    result = 0
    for b in data:
        result ^= b
    return result


def build_response() -> bytes:
    frame = bytearray(24)
    frame[0] = 0xc0
    frame[1] = 0x14

    # B5~B6: voltage ~52.0 V  → 520 = 0x0208
    voltage = 520
    frame[5] = (voltage >> 8) & 0xFF
    frame[6] = voltage & 0xFF

    # B7~B8: current ~10.0 A  → 100 = 0x0064
    current = 100
    frame[7] = (current >> 8) & 0xFF
    frame[8] = current & 0xFF

    # B14~B15: RPM ~500
    rpm = 500
    frame[14] = (rpm >> 8) & 0xFF
    frame[15] = rpm & 0xFF

    # B16: controller temp ~35°C  → 35 + 50 = 85
    frame[16] = 85
    # B17: external temp ~30°C  → 30 + 50 = 80
    frame[17] = 80

    # B18~B19: temperature coefficient (0)
    frame[18] = 0x00
    frame[19] = 0x00

    # B20: gear=M (bit 1 set), no brake/reverse/park
    frame[20] = 0x01

    # B21: controller state = RUN (3)
    frame[21] = 0x03

    # B22: XOR checksum of B0~B21
    frame[22] = xor_checksum(frame[0:22])

    # B23: end byte
    frame[23] = 0x0d

    return bytes(frame)


def run(port: str) -> None:
    print(f"Votol simulator listening on {port} at {BAUD} baud. Ctrl+C to stop.")
    with serial.Serial(port, BAUD, timeout=1) as ser:
        buf = bytearray()
        while True:
            chunk = ser.read(FRAME_LEN - len(buf))
            if chunk:
                buf.extend(chunk)
            if len(buf) < FRAME_LEN:
                continue

            frame = bytes(buf[:FRAME_LEN])
            buf = buf[FRAME_LEN:]

            rx_hex = frame.hex(" ")
            print(f"RX: {rx_hex}")

            # Validate checksum
            if xor_checksum(frame[0:22]) != frame[22]:
                print("  -> BAD CHECKSUM, ignored")
                continue

            # Only handle SHOW command
            if frame[:7] != SHOW_REQUEST[:7]:
                print("  -> UNKNOWN COMMAND, ignored")
                continue

            response = build_response()
            ser.write(response)
            print(f"TX: {response.hex(' ')}")


if __name__ == "__main__":
    port = sys.argv[1] if len(sys.argv) > 1 else PORT
    try:
        run(port)
    except KeyboardInterrupt:
        print("\nStopped.")
    except serial.SerialException as e:
        print(f"Serial error: {e}", file=sys.stderr)
        sys.exit(1)
