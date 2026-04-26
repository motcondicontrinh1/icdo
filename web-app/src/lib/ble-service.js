import { buildReadRequest, buildWriteRequest } from './votol-protocol.js';

const NUS_SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dcca9e';
const NUS_RX_CHAR = '6e400002-b5a3-f393-e0a9-e50e24dcca9e'; // write
const NUS_TX_CHAR = '6e400003-b5a3-f393-e0a9-e50e24dcca9e'; // notify

let device = null;
let rxChar = null;
let dataCallback = null;
let pendingResolve = null;
let rxBuffer = new Uint8Array(0);

function xorChecksum(bytes) {
  let cs = 0;
  for (const b of bytes) cs ^= b;
  return cs;
}

function tryExtractFrame() {
  while (rxBuffer.length >= 24) {
    let idx = -1;
    for (let i = 0; i <= rxBuffer.length - 24; i++) {
      if ((rxBuffer[i] === 0xc0 || rxBuffer[i] === 0xc9) && rxBuffer[i + 1] === 0x14) {
        idx = i;
        break;
      }
    }
    if (idx === -1) {
      rxBuffer = rxBuffer.slice(-23);
      return null;
    }
    const candidate = rxBuffer.slice(idx, idx + 24);
    rxBuffer = rxBuffer.slice(idx + 24);
    const cs = xorChecksum(candidate.slice(0, 22));
    if (candidate[23] === 0x0d && cs === candidate[22]) {
      return candidate;
    }
    // bad frame — keep scanning
  }
  return null;
}

function handleIncoming(bytes) {
  const merged = new Uint8Array(rxBuffer.length + bytes.length);
  merged.set(rxBuffer);
  merged.set(bytes, rxBuffer.length);
  rxBuffer = merged;

  let frame;
  while ((frame = tryExtractFrame()) !== null) {
    if (pendingResolve) {
      const fn = pendingResolve;
      pendingResolve = null;
      fn(frame);
    } else if (dataCallback) {
      dataCallback(frame, null);
    }
  }
}

export function onData(callback) {
  dataCallback = callback;
}

export async function connect() {
  if (!navigator.bluetooth) {
    throw new Error('Web Bluetooth not supported. Use Chrome or Edge on Windows/Android.');
  }
  device = await navigator.bluetooth.requestDevice({
    filters: [{ services: [NUS_SERVICE] }],
  });

  device.addEventListener('gattserverdisconnected', () => {
    rxChar = null;
    pendingResolve = null;
    rxBuffer = new Uint8Array(0);
    if (dataCallback) dataCallback(null, new Error('Disconnected'));
  });

  const server  = await device.gatt.connect();
  const service = await server.getPrimaryService(NUS_SERVICE);
  rxChar        = await service.getCharacteristic(NUS_RX_CHAR);

  const txChar  = await service.getCharacteristic(NUS_TX_CHAR);
  await txChar.startNotifications();
  txChar.addEventListener('characteristicvaluechanged', (e) => {
    handleIncoming(new Uint8Array(e.target.value.buffer));
  });

  return device.name ?? 'ESP32';
}

export async function disconnect() {
  pendingResolve = null;
  rxBuffer = new Uint8Array(0);
  if (device?.gatt.connected) device.gatt.disconnect();
  rxChar = null;
}

export async function readConfig(pageId) {
  await sendCommand(buildReadRequest(pageId));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (pendingResolve) {
        pendingResolve = null;
        reject(new Error('Config read timeout'));
      }
    }, 3000);
    pendingResolve = (bytes) => {
      clearTimeout(timer);
      pendingResolve = null;
      resolve(bytes);
    };
  });
}

export async function writeConfig(pageId, params, baseFrame) {
  await sendCommand(buildWriteRequest(pageId, params, baseFrame));
}

export async function sendCommand(bytes) {
  if (!rxChar) throw new Error('Not connected');
  await rxChar.writeValueWithoutResponse(bytes);
}
