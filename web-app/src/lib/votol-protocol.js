const PAGE_IDS = {
  PAGE1: [0x02, 0x50],
  PAGE2: [0x02, 0x51],
  PAGE3: [0x02, 0x52],
};

const SHOW_REQUEST = new Uint8Array([
  0xc9, 0x14, 0x02, 0x53, 0x48, 0x4f, 0x57,
  0x00, 0x00, 0x00, 0x00, 0x00, 0xaa, 0x00,
  0x00, 0x00, 0x1e, 0xaa, 0x04, 0x67, 0x00,
  0xf3, 0x52, 0x0d,
]);

const GEARS = ['L', 'M', 'H', 'S'];
const STATES = ['IDLE', 'INIT', 'START', 'RUN', 'STOP', 'BRAKE', 'WAIT', 'FAULT'];

function xorChecksum(bytes) {
  let cs = 0;
  for (const b of bytes) cs ^= b;
  return cs;
}

export function buildShowRequest() {
  return SHOW_REQUEST.slice();
}

export function buildReadRequest(pageId) {
  const [hi, lo] = PAGE_IDS[pageId];
  const frame = new Uint8Array(24);
  frame[0] = 0xc9; frame[1] = 0x14;
  frame[2] = hi;   frame[3] = lo;
  // B4-B21 = 0x00 (read — no payload)
  frame[22] = xorChecksum(frame.slice(0, 22));
  frame[23] = 0x0d;
  return frame;
}

export function buildWriteRequest(pageId, params, baseFrame = null) {
  const [hi, lo] = PAGE_IDS[pageId];
  const frame = baseFrame ? new Uint8Array(baseFrame) : new Uint8Array(24);
  if (!baseFrame) {
    frame[0] = 0xc9; frame[1] = 0x14;
    frame[2] = hi;   frame[3] = lo;
  }
  if (params.batteryType !== undefined)       frame[4]  = params.batteryType & 0xFF;
  if (params.nominalVoltage !== undefined)    frame[5]  = params.nominalVoltage & 0xFF;
  if (params.currentLimit !== undefined)      frame[6]  = params.currentLimit & 0xFF;
  if (params.boostCurrent !== undefined)      frame[7]  = params.boostCurrent & 0xFF;
  if (params.speedLimit !== undefined)        frame[8]  = params.speedLimit & 0xFF;
  if (params.throttleStart !== undefined)     frame[9]  = params.throttleStart & 0xFF;
  if (params.overvoltage !== undefined)       { frame[10] = (params.overvoltage >> 8) & 0xFF; frame[11] = params.overvoltage & 0xFF; }
  if (params.undervoltage !== undefined)      { frame[12] = (params.undervoltage >> 8) & 0xFF; frame[13] = params.undervoltage & 0xFF; }
  if (params.softUndervoltage !== undefined)  { frame[14] = (params.softUndervoltage >> 8) & 0xFF; frame[15] = params.softUndervoltage & 0xFF; }
  if (params.accelDelay !== undefined)        frame[16] = params.accelDelay & 0xFF;
  if (params.throttleEnd !== undefined)       frame[17] = params.throttleEnd & 0xFF;
  if (params.kp !== undefined)                frame[18] = params.kp & 0xFF;
  if (params.ki !== undefined)                frame[19] = params.ki & 0xFF;
  if (params.phaseConfig !== undefined)       frame[20] = params.phaseConfig & 0xFF;
  if (params.hallConfig !== undefined)        frame[21] = params.hallConfig & 0xFF;
  frame[22] = xorChecksum(frame.slice(0, 22));
  frame[23] = 0x0d;
  return frame;
}

export function parseConfigResponse(bytes, pageId) {
  if (bytes.length !== 24) throw new Error(`Expected 24 bytes, got ${bytes.length}`);
  if (bytes[23] !== 0x0d) throw new Error('Bad end byte');
  const cs = xorChecksum(bytes.slice(0, 22));
  if (cs !== bytes[22]) throw new Error(`Bad checksum: ${cs.toString(16)} vs ${bytes[22].toString(16)}`);
  const rawHex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join(' ');
  const result = { rawHex, rawBytes: bytes.slice() };
  if (pageId !== 'PAGE1') return result;
  const b = bytes;
  return {
    batteryType:       b[4],
    nominalVoltage:    b[5],
    currentLimit:      b[6],
    boostCurrent:      b[7],
    speedLimit:        b[8],
    throttleStart:     b[9],
    overvoltage:       (b[10] << 8) | b[11],
    undervoltage:      (b[12] << 8) | b[13],
    softUndervoltage:  (b[14] << 8) | b[15],
    accelDelay:        b[16],
    throttleEnd:       b[17],
    kp:                b[18],
    ki:                b[19],
    phaseConfig:       b[20],
    hallConfig:        b[21],
    ...result,
  };
}

export function parseResponse(bytes) {
  if (bytes.length !== 24) throw new Error(`Expected 24 bytes, got ${bytes.length}`);
  if (bytes[0] !== 0xc0 || bytes[1] !== 0x14) throw new Error('Bad header');
  if (bytes[23] !== 0x0d) throw new Error('Bad end byte');

  const cs = xorChecksum(bytes.slice(0, 22));
  if (cs !== bytes[22]) throw new Error(`Bad checksum: got ${cs.toString(16)}, expected ${bytes[22].toString(16)}`);

  const b = bytes;
  return {
    voltage:      ((b[5] << 8) | b[6]) / 10,
    current:      ((b[7] << 8) | b[8]) / 10,
    rpm:          (b[14] << 8) | b[15],
    ctrlTemp:     b[16] - 50,
    extTemp:      b[17] - 50,
    gear:         GEARS[b[20] & 0x03],
    reverse:      !!(b[20] & 0x04),
    park:         !!(b[20] & 0x08),
    brake:        !!(b[20] & 0x10),
    antitheft:    !!(b[20] & 0x20),
    sideStand:    !!(b[20] & 0x40),
    regen:        !!(b[20] & 0x80),
    state:        STATES[b[21]] ?? `0x${b[21].toString(16)}`,
    faultCode:    ((b[10] << 24) | (b[11] << 16) | (b[12] << 8) | b[13]) >>> 0,
  };
}
