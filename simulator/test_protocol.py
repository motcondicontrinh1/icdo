"""Quick protocol sanity check — no hardware or COM port needed."""

SHOW_REQUEST = bytes([
    0xc9, 0x14, 0x02, 0x53, 0x48, 0x4f, 0x57,
    0x00, 0x00, 0x00, 0x00, 0x00, 0xaa, 0x00,
    0x00, 0x00, 0x1e, 0xaa, 0x04, 0x67, 0x00,
    0xf3, 0x52, 0x0d,
])


def xor_checksum(data):
    result = 0
    for b in data:
        result ^= b
    return result


def build_response():
    frame = bytearray(24)
    frame[0] = 0xc0; frame[1] = 0x14
    voltage = 520
    frame[5] = (voltage >> 8) & 0xFF; frame[6] = voltage & 0xFF
    current = 100
    frame[7] = (current >> 8) & 0xFF; frame[8] = current & 0xFF
    rpm = 500
    frame[14] = (rpm >> 8) & 0xFF; frame[15] = rpm & 0xFF
    frame[16] = 85; frame[17] = 80
    frame[20] = 0x01; frame[21] = 0x03
    frame[22] = xor_checksum(frame[0:22])
    frame[23] = 0x0d
    return bytes(frame)


print("=== Votol protocol test ===\n")

# 1. Validate the known SHOW request checksum
cs = xor_checksum(SHOW_REQUEST[0:22])
assert cs == SHOW_REQUEST[22], f"SHOW checksum mismatch: got {cs:#x}, expected {SHOW_REQUEST[22]:#x}"
print(f"SHOW request  : {SHOW_REQUEST.hex(' ')}")
print(f"Checksum OK   : {cs:#x}\n")

# 2. Build a response and decode every field
resp = build_response()
assert len(resp) == 24, "Response must be 24 bytes"
assert resp[0] == 0xc0 and resp[1] == 0x14, "Wrong header"
assert resp[23] == 0x0d, "Wrong end byte"
assert xor_checksum(resp[0:22]) == resp[22], "Response checksum bad"

voltage  = ((resp[5] << 8) | resp[6]) / 10
current  = ((resp[7] << 8) | resp[8]) / 10
rpm      = (resp[14] << 8) | resp[15]
ctrl_temp = resp[16] - 50
ext_temp  = resp[17] - 50
gear     = resp[20] & 0x03
state    = resp[21]

print(f"Response      : {resp.hex(' ')}")
print(f"Checksum OK   : {resp[22]:#x}\n")
print(f"Voltage       : {voltage} V")
print(f"Current       : {current} A")
print(f"RPM           : {rpm}")
print(f"Ctrl temp     : {ctrl_temp} °C")
print(f"Ext temp      : {ext_temp} °C")
print(f"Gear          : {['L','M','H','S'][gear]}")
print(f"State         : {['IDLE','INIT','START','RUN','STOP','BRAKE','WAIT','FAULT'][state]}")

print("\nAll checks passed.")
