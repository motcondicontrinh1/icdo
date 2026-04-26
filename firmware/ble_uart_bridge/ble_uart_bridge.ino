/*
 * Votol BLE-UART Bridge
 *
 * TEST_MODE: ESP32 tự sinh fake response — không cần IC Votol hay USB-to-TTL.
 * Tắt TEST_MODE (undefine) để chạy bridge thật qua Serial2 (9600 baud).
 *
 * Board : ESP32 Dev Module (ESP-WROOM-32)
 * Library: ESP32 BLE Arduino (built-in with esp32 board package)
 */

#define TEST_MODE

#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <string.h>

#define DEVICE_NAME   "Votol-Bridge"
#define NUS_SERVICE   "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
#define NUS_RX_CHAR   "6e400002-b5a3-f393-e0a9-e50e24dcca9e"  // write (app→ESP32)
#define NUS_TX_CHAR   "6e400003-b5a3-f393-e0a9-e50e24dcca9e"  // notify (ESP32→app)

#ifndef TEST_MODE
#define SERIAL2_RX 16
#define SERIAL2_TX 17
#define BAUD_RATE  9600
#endif

BLECharacteristic *txChar;
bool clientConnected = false;

class ServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer *srv) override {
    clientConnected = true;
    Serial.println("BLE client connected");
  }
  void onDisconnect(BLEServer *srv) override {
    clientConnected = false;
    Serial.println("BLE client disconnected — restarting advertising");
    srv->startAdvertising();
  }
};

#ifdef TEST_MODE
// Fake PAGE1 config (values match AGENTS.md example)
uint8_t page1Data[24] = {
  0xc0, 0x14, 0x00, 0x00, 0x02, 0x00, 0x1e, 0x2d,
  0x50, 0x64, 0x0f, 0xa0, 0x0f, 0xa0, 0x0b, 0xb8,
  0x39, 0x28, 0x10, 0x14, 0x1e, 0x3c, 0x00, 0x0d
};

uint8_t xorChecksum(const uint8_t* data, int len) {
  uint8_t cs = 0;
  for (int i = 0; i < len; i++) cs ^= data[i];
  return cs;
}

void buildShowResponse(uint8_t* out) {
  memset(out, 0, 24);
  out[0] = 0xc0; out[1] = 0x14;
  out[5] = 0x02; out[6] = 0x08;   // voltage 52.0 V  (520)
  out[7] = 0x00; out[8] = 0x64;   // current 10.0 A  (100)
  out[14] = 0x01; out[15] = 0xF4; // rpm 500
  out[16] = 85;                   // ctrl temp 35°C  (35+50)
  out[17] = 80;                   // ext temp 30°C   (30+50)
  out[20] = 0x01;                 // gear M
  out[21] = 0x03;                 // state RUN
  out[22] = xorChecksum(out, 22);
  out[23] = 0x0d;
}

void sendNotify(const uint8_t* data, size_t len) {
  txChar->setValue(const_cast<uint8_t*>(data), len);
  txChar->notify();
}

void handleTestRequest(const uint8_t* data, size_t len) {
  if (len < 4) return;

  // SHOW request: c9 14 02 53 ...
  if (data[0] == 0xc9 && data[1] == 0x14 && data[2] == 0x02 && data[3] == 0x53) {
    uint8_t resp[24];
    buildShowResponse(resp);
    sendNotify(resp, 24);
    Serial.println("TEST: sent SHOW response");
    return;
  }

  // PAGE1: c9 14 02 50 ...
  if (data[0] == 0xc9 && data[1] == 0x14 && data[2] == 0x02 && data[3] == 0x50) {
    bool isWrite = false;
    for (size_t i = 4; i <= 21 && i < len; i++) {
      if (data[i] != 0) { isWrite = true; break; }
    }
    if (isWrite && len == 24) {
      memcpy(page1Data, data, 24);
      page1Data[0] = 0xc0;                 // switch header to response
    }
    page1Data[22] = xorChecksum(page1Data, 22);
    sendNotify(page1Data, 24);
    Serial.println(isWrite ? "TEST: wrote PAGE1" : "TEST: sent PAGE1 read response");
    return;
  }

  // PAGE2: c9 14 02 51 ...
  if (data[0] == 0xc9 && data[1] == 0x14 && data[2] == 0x02 && data[3] == 0x51) {
    uint8_t resp[24] = {
      0xc0, 0x14, 0x00, 0x00, 0xAA, 0xBB, 0xCC, 0xDD,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0d
    };
    resp[22] = xorChecksum(resp, 22);
    sendNotify(resp, 24);
    Serial.println("TEST: sent PAGE2 read response");
    return;
  }

  // PAGE3: c9 14 02 52 ...
  if (data[0] == 0xc9 && data[1] == 0x14 && data[2] == 0x02 && data[3] == 0x52) {
    uint8_t resp[24] = {
      0xc0, 0x14, 0x00, 0x00, 0x11, 0x22, 0x33, 0x44,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
      0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x0d
    };
    resp[22] = xorChecksum(resp, 22);
    sendNotify(resp, 24);
    Serial.println("TEST: sent PAGE3 read response");
    return;
  }
}
#endif

// Called when Web App writes to RX characteristic
class RxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *chr) override {
    String val = chr->getValue();
    if (val.length() > 0) {
#ifdef TEST_MODE
      handleTestRequest((const uint8_t*)val.c_str(), val.length());
#else
      Serial2.write((const uint8_t *)val.c_str(), val.length());
#endif
    }
  }
};

void setup() {
  Serial.begin(115200);
#ifndef TEST_MODE
  Serial2.begin(BAUD_RATE, SERIAL_8N1, SERIAL2_RX, SERIAL2_TX);
#endif

  BLEDevice::init(DEVICE_NAME);
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new ServerCallbacks());

  BLEService *nus = server->createService(NUS_SERVICE);

  // TX characteristic — notify app when bytes arrive from Serial2
  txChar = nus->createCharacteristic(NUS_TX_CHAR, BLECharacteristic::PROPERTY_NOTIFY);
  txChar->addDescriptor(new BLE2902());

  // RX characteristic — receive writes from app and forward to Serial2
  BLECharacteristic *rxChar = nus->createCharacteristic(
    NUS_RX_CHAR,
    BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR
  );
  rxChar->setCallbacks(new RxCallbacks());

  nus->start();

  BLEAdvertising *adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(NUS_SERVICE);
  adv->setScanResponse(true);
  BLEDevice::startAdvertising();

  Serial.println("Votol-Bridge advertising...");
}

void loop() {
#ifndef TEST_MODE
  // Forward any bytes arriving from Serial2 → BLE TX notify
  if (clientConnected && Serial2.available()) {
    uint8_t buf[64];
    int len = 0;
    while (Serial2.available() && len < (int)sizeof(buf)) {
      buf[len++] = Serial2.read();
    }
    txChar->setValue(buf, len);
    txChar->notify();
  }
#endif
}
