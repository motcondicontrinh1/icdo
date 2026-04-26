# AGENTS.md — Votol BT Diagnostic Web App

## Mục tiêu dự án

Xây dựng Web App chạy trên trình duyệt (Chrome/Edge) để giao tiếp, chẩn đoán và cấu hình IC điều tốc **Votol dòng EM** thông qua **Web Bluetooth API (BLE GATT)**.

Giao tiếp với IC Votol thật được thực hiện qua một **ESP32 đóng vai bridge**: nhận lệnh BLE từ browser, forward xuống UART Serial, rồi trả response ngược lại.

---

## Kiến trúc hệ thống

```
[Browser - Chrome/Edge Win10]
        ↕ Web Bluetooth API (BLE GATT)
[ESP32 WROOM-32 — BLE↔UART Bridge Firmware]
        ↕ UART Serial (TX/RX chéo, GND chung, 9600 baud)
[USB to TTL CP2102 — cổng COM trên máy]
        ↕ pyserial (Python)
[Python Simulator — giả lập IC Votol EM]
```

### Hardware đã chốt

| Thiết bị | Chip | Cổng | Vai trò |
|---|---|---|---|
| ESP32 DevKit 38-pin | ESP-WROOM-32 + CP2102 | Type-C | BLE ↔ Serial bridge |
| USB to TTL | CP2102 | Type-C (qua OTG) | Kết nối Python ↔ Serial |
| Dây jumper cái-cái 20cm | — | — | TX↔RX chéo + GND chung |

---

## Tech Stack

| Layer | Công nghệ | Ghi chú |
|---|---|---|
| Frontend | React + Vite | Web App chính |
| Wireless API | Web Bluetooth API | Chỉ BLE GATT — không phải Classic SPP |
| BLE Profile | Nordic UART Service (NUS) | UUID chuẩn để giả lập serial-over-BLE |
| Firmware | C++ (Arduino framework) | Dùng `BLEDevice.h`, KHÔNG dùng `BluetoothSerial.h` |
| Simulation | Python 3 + pyserial | Giả lập response hex của IC Votol |
| Serial baud rate | 9600 | Đây là baud rate của IC Votol thật |

---

## Giao thức Votol EM (Serial Protocol)

Tất cả giao tiếp đều là **mảng byte thô (raw hex)**, frame dài **24 bytes**.

### SHOW Request — đọc live data (24 bytes)

Có 2 variant đều hoạt động tùy firmware version:
```
c9 14 02 53 48 4f 57 00 00 00 00 00 aa 00 00 00 1e aa 04 67 00 f3 52 0d  (variant A)
c9 14 02 53 48 4f 57 00 00 00 00 00 aa 00 00 00 18 aa 00 00 00 00 c4 0d  (variant B - bananu7)
```

Dùng variant A làm default. Fallback sang B nếu không response.

### Response từ IC → host (24 bytes)

```
c0 14 [data...] [checksum] 0d
```

| Bytes | Ý nghĩa | Cách tính |
|---|---|---|
| B0~B1 | Header (`c0 14`) | Cố định |
| B5~B6 | Điện áp (Voltage) | `uint16 / 10` → Volt |
| B7~B8 | Dòng điện (Current) | `uint16 / 10` → Ampere |
| B14~B15 | Tốc độ (RPM) | `uint16` nguyên |
| B16 | Nhiệt độ bộ điều tốc | `value - 50` → °C |
| B17 | Nhiệt độ ngoài | `value - 50` → °C |
| B18~B19 | Temperature coefficient | `uint16` |
| B20 | Trạng thái gear/phanh | Bitmask (xem bên dưới) |
| B21 | Trạng thái controller | Enum (xem bên dưới) |
| B22 | Checksum | XOR của B0~B21 |
| B23 | End byte (`0d`) | Cố định |

### B20 — Gear/Status Bitmask

```
bit 0~1 : Gear  (0=L, 1=M, 2=H, 3=S)
bit 2   : Reverse (R)
bit 3   : Park (P)
bit 4   : Brake
bit 5   : Antitheft
bit 6   : Side stand
bit 7   : Regen
```

### B21 — Controller State Enum

```
0 = IDLE
1 = INIT
2 = START
3 = RUN
4 = STOP
5 = BRAKE
6 = WAIT
7 = FAULT
```

### Checksum

```python
checksum = 0
for b in frame[0:22]:
    checksum ^= b
# checksum == frame[22]
```

---

## Write Config Protocol (PAGE1/2/3)

Frame write cùng cấu trúc 24 bytes, header `c9 14`, checksum XOR giống SHOW.

```
c9 14 [page_hi] [page_lo] [B4..B21] [checksum] 0d

Page IDs:
  PAGE1 = 02 50
  PAGE2 = 02 51
  PAGE3 = 02 52
```

### PAGE1 Byte Map (đã decode từ community sniffing)

Ví dụ thực tế từ EM-150:
```
c9 14 02 50 | 02 | 00 | 1e | 2d | 50 | 64 | 0f a0 | 0f a0 | 0b b8 | 39 | 28 | 10 | 14 | 1e | 3c | [cs] 0d
```

| Byte | Tên param | Ví dụ | Đơn vị / Ghi chú |
|---|---|---|---|
| B4 | Battery type | `02` | 0=Lead-acid, 1=Li-ion, 2=Li-NMC |
| B5 | Nominal voltage | `00` | raw |
| B6 | Current limit | `1e`=30 | Ampere trực tiếp |
| B7 | Boost current | `2d`=45 | Ampere trực tiếp |
| B8 | Speed limit % | `50`=80 | Phần trăm (0-100) |
| B9 | Throttle start | `64`=100 | raw ADC |
| B10~B11 | Overvoltage | `0f a0`=4000 | ×10mV |
| B12~B13 | Undervoltage | `0f a0`=4000 | ×10mV |
| B14~B15 | Soft undervoltage | `0b b8`=3000 | ×10mV |
| B16 | Acceleration delay | `39`=57 | 0–350 |
| B17 | Throttle end | `28`=40 | raw ADC |
| B18 | KP | `10`=16 | KP = 10×KI |
| B19 | KI | `14`=20 | torque coefficient |
| B20 | Phase config | `1e` | raw |
| B21 | Hall config | `3c` | raw |

**PAGE2 và PAGE3: chưa decode đầy đủ — hiển thị raw hex.**

---

## Fault Code Map (B10~B13, 32-bit)

| Bit mask | Tên | Mô tả |
|---|---|---|
| `0x00000001` | E_BRAKE_ON | Phanh bật khi khởi động |
| `0x00000002` | OVER_CURRENT_HW | Quá dòng phần cứng (MOSFET/motor short) |
| `0x00000004` | UNDER_VOLTAGE | Điện áp thấp |
| `0x00000008` | HALL_ERROR | Lỗi cảm biến Hall motor |
| `0x00000010` | OVER_VOLTAGE | Quá điện áp |
| `0x00000020` | MCU_ERROR | Lỗi MCU |
| `0x00000040` | MOTOR_BLOCK | Motor bị kẹt |
| `0x00000080` | THROTTLE_ERR | Tay ga ngoài dải (ADC fault) |
| `0x00000200` | WRITING_EEPROM | Lỗi ghi EEPROM — cần RESET |
| `0x00000800` | STARTUP_FAILURE | RPM vượt giới hạn phần cứng |
| `0x00001000` | OVERHEAT_IC | Quá nhiệt IC điều tốc |
| `0x00002000` | OVER_CURRENT_SW | Quá dòng phần mềm |
| `0x00800000` | MCU_CHIP_ERROR | Lỗi chip MCU — cần reflash hoặc thay IC |
| `0x01000000` | PRE_CHARGE_ERROR | Lỗi sạc tụ |
| `0x08000000` | OVERHEAT_MOTOR | Quá nhiệt motor |
| `0x80000000` | SOC_ZERO_ERROR | Pin hết |

---

## Port Setting List (64 ports)

Dùng để hiển thị trong ConfigPanel — Port Settings tab.

| Port | Tên | Mô tả |
|---|---|---|
| 1 | empty_func | Trống |
| 2 | low_speed_switch | Số 1 khi nối GND |
| 6 | high_speed_switch | Số 3 khi nối GND |
| 7 | egear_button | Bấm lên số |
| 8 | stealavoid | Chống trộm (nối GND = không thể dắt xe) |
| 9 | lamehome | Tự đi nửa tốc độ max khi tay ga lỗi |
| 10 | reverse_set | Số lùi (tốc độ max % định nghĩa ở PAGE3) |
| 11 | single_wire_comm | Giao tiếp 1 dây với táplô |
| 12 | side_sustain | Chân chống / phanh thấp |
| 15 | cruise_button | Giữ tốc độ |
| 16 | high_brake | Phanh cao |
| 17 | park_input | Số P |
| 18 | sport_input | Số S |
| 22 | LY_e_gear | Dây tự học |
| 24 | speed_limit | Bật/tắt giới hạn tốc độ |
| 25 | eabs_on_off | Bật/tắt phanh tái tạo |
| 26 | cruise_with_lamehome | Cruise + lamehome |
| 27 | egear_with_lamehome | E-gear + lamehome |
| 31 | reverse_pressed_run | Bấm mới lùi |
| 33 | voltage_select | Double voltage (60→72, 72→84...) |
| 35 | DRN_switch_D | Drive switch (tiến) — cần có port 36 |
| 36 | DRN_switch_R | Reverse switch (lùi) — cần có port 35 |
| 38 | Ext_temp_KTY83_122 | Cảm biến nhiệt độ KTY83-122 |
| 43 | change_motor_direct | Đảo chiều động cơ |
| 44 | low_speed_switch_btn | Bấm để chọn số 1 |
| 45 | 120_change_motor | Đổi chiều preset |
| 47 | two_egear | E-gear 2 số (L, M) |
| 48 | four_egear | E-gear 4 số (L, M, H, S) |
| 52 | Ext_temp_KTY84_150 | Cảm biến nhiệt KTY84-150 |
| 53 | Ext_temp_MF52_103 | Cảm biến nhiệt MF52-103-B3380 |
| 54 | egear_add | Bấm lên số |
| 55 | egear_sub | Bấm xuống số |
| 56 | park_auto | Park tự động sau 5 giây không đi |

---

## Nguồn tham khảo protocol

- `endless-sphere.com` — thread "VOTOL serial communication protocol" (reverse engineering cộng đồng)
- `github.com/bananu7/votol` — reverse engineering notes, reference frames
- `github.com/Ming2k8-Coder/VotolAIO` — decoded protocols, packet sniff data
- `github.com/virgilm/votol_bt_interface` — BT interface reference

---

## Nordic UART Service (NUS) UUIDs

ESP32 firmware expose BLE service này để Web Bluetooth kết nối:

```
Service UUID    : 6E400001-B5A3-F393-E0A9-E50E24DCCA9E
TX Characteristic (notify): 6E400003-B5A3-F393-E0A9-E50E24DCCA9E
RX Characteristic (write) : 6E400002-B5A3-F393-E0A9-E50E24DCCA9E
```

Web App **write** vào RX Characteristic để gửi lệnh xuống ESP32.  
Web App **subscribe notify** trên TX Characteristic để nhận response từ ESP32.

---

## Cấu trúc thư mục dự án (đề xuất)

```
votol-bt-diagnostic/
├── AGENTS.md                  ← file này
├── web-app/                   ← React + Vite frontend
│   ├── src/
│   │   ├── components/
│   │   │   ├── BluetoothManager.jsx   ← scan/connect/disconnect
│   │   │   ├── LiveData.jsx           ← hiển thị real-time data
│   │   │   └── ConfigPanel.jsx        ← đọc/ghi cấu hình
│   │   ├── lib/
│   │   │   ├── votol-protocol.js      ← encode/decode hex frames
│   │   │   └── ble-service.js         ← Web Bluetooth wrapper
│   │   └── App.jsx
│   └── package.json
├── firmware/                  ← ESP32 Arduino C++
│   └── ble_uart_bridge/
│       └── ble_uart_bridge.ino        ← BLE GATT ↔ Serial bridge
└── simulator/                 ← Python
    ├── votol_simulator.py             ← giả lập IC Votol EM
    └── requirements.txt               ← pyserial
```

---

## Thứ tự triển khai

### Bước 1 — Python Simulator (không cần hardware)
- Viết `votol_simulator.py`
- Đọc COM port, parse 24-byte request, validate checksum
- Trả về 24-byte response với data giả lập (voltage, rpm, temp...)
- Test bằng virtual COM port hoặc loopback trước khi có hardware

### Bước 2 — React Web App (không cần hardware)
- Viết `ble-service.js` — wrapper Web Bluetooth API
- Viết `votol-protocol.js` — encode request / decode response
- Viết `BluetoothManager.jsx` — UI scan + connect
- Viết `LiveData.jsx` — hiển thị data parse từ hex frame
- Test UI flow bằng mock data trước khi có ESP32

### Bước 3 — ESP32 Firmware (cần hardware)
- Implement BLE GATT server với NUS service
- Bridge: nhận write từ RX characteristic → forward qua `Serial2`
- Bridge: nhận byte từ `Serial2` → notify qua TX characteristic
- Baud rate Serial2: **9600**
- Pin UART: GPIO16 (RX2), GPIO17 (TX2) — kết nối chéo với USB-TTL

### Bước 4 — Integration Test
- Cắm dây: ESP32 TX2(GPIO17) → TTL RX, ESP32 RX2(GPIO16) → TTL TX, GND chung
- Chạy Python simulator trên COM port của USB-TTL
- Web App kết nối BLE với ESP32
- Gửi lệnh SHOW, verify response hiển thị đúng trên UI

---

## Lưu ý kỹ thuật quan trọng

1. **KHÔNG dùng `BluetoothSerial.h`** trong firmware — đó là Classic SPP, Web Bluetooth không kết nối được.
2. **Phải dùng `BLEDevice.h`** — BLE GATT với NUS service.
3. Web Bluetooth **chỉ hoạt động trên HTTPS hoặc localhost** — khi dev dùng `vite dev` là đủ.
4. Web Bluetooth **yêu cầu user gesture** để trigger `requestDevice()` — phải có nút bấm, không thể gọi tự động.
5. Serial baud rate **phải là 9600** — đây là baud rate IC Votol thật.
6. Checksum là **XOR** của 22 bytes đầu — bắt buộc phải đúng, IC sẽ không response nếu sai.
7. ESP32 GPIO dùng 3.3V logic — USB-TTL CP2102 cũng 3.3V → kết nối trực tiếp được, không cần level shifter.

---

## Coding Guidelines (Karpathy)

Behavioral guidelines để giảm các lỗi LLM coding phổ biến. Áp dụng cho toàn bộ project này.

**Tradeoff:** Các guidelines này ưu tiên caution hơn speed. Với task đơn giản thì dùng judgment.

### 1. Think Before Coding

**Đừng assume. Đừng giấu confusion. Surface tradeoffs.**

Trước khi implement:
- Nêu rõ assumptions. Nếu không chắc, hỏi.
- Nếu có nhiều cách hiểu, trình bày tất cả — không tự chọn im lặng.
- Nếu có approach đơn giản hơn, nói ra. Push back khi cần.
- Nếu có gì unclear, dừng lại. Nêu rõ điểm confusing. Hỏi.

### 2. Simplicity First

**Code tối thiểu giải quyết được vấn đề. Không speculative.**

- Không thêm feature ngoài những gì được yêu cầu.
- Không abstract hóa code chỉ dùng một lần.
- Không thêm "flexibility" hay "configurability" nếu không được yêu cầu.
- Không xử lý error cho các scenario không thể xảy ra.
- Nếu viết 200 dòng mà có thể làm trong 50 dòng, viết lại.

Tự hỏi: *"Một senior engineer có nói cái này overcomplicated không?"* Nếu có, simplify.

### 3. Surgical Changes

**Chỉ touch những gì bắt buộc phải touch. Dọn dẹp mess do chính mình tạo ra.**

Khi edit code có sẵn:
- Không "improve" code, comment, hay formatting xung quanh.
- Không refactor những thứ không bị broken.
- Match style hiện tại, dù bạn có cách làm khác.
- Nếu thấy dead code không liên quan, mention — không xóa.

Khi changes của bạn tạo ra orphans:
- Xóa imports/variables/functions mà **chính changes của bạn** làm unused.
- Không xóa dead code có sẵn trừ khi được yêu cầu.

Test: Mỗi dòng thay đổi phải trace trực tiếp về yêu cầu của user.

### 4. Goal-Driven Execution

**Định nghĩa success criteria. Loop cho đến khi verified.**

Transform tasks thành verifiable goals:
- "Add validation" → "Viết test cho invalid inputs, rồi make them pass"
- "Fix the bug" → "Viết test reproduce bug, rồi make it pass"
- "Refactor X" → "Đảm bảo tests pass trước và sau"

Với multi-step tasks, nêu brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Success criteria rõ ràng cho phép loop độc lập. Criteria mơ hồ ("make it work") cần clarification liên tục.

---

**Guidelines này đang hoạt động khi:** diff ít unnecessary changes hơn, ít rewrite do overcomplicate hơn, và clarifying questions xuất hiện trước khi implement thay vì sau khi mắc lỗi.
