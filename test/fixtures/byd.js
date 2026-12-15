// -----------------------------------------------------------------------------
// BMU responses for the tests.
//
// REAL_FRAMES are frames captured on a real BYD Battery-Box HVS (2 modules,
// Kostal inverter), published in the ioBroker `bydhvs` adapter (MIT,
// lib/constants.js); their CRCs are the original ones. The identity frame of
// that capture had a masked serial number: here the serial is invented and
// the CRC recomputed. Everything else is built from realistic values with
// the layout of the protocol documentation (offsets of the whole frame).
// -----------------------------------------------------------------------------

import { withCrc } from '../../src/byd/frames.js';

const hex = (text) => Buffer.from(text.replace(/\s+/g, ''), 'hex');

export const REAL_FRAMES = {
  // SoC 67 %, cells 3.30 / 3.30 V, SoH 99 %, -0.8 A, 211.6 V, 21 / 20 / 20 °C,
  // no error, output 211.1 V, 589.1 kWh charged, 499.6 kWh discharged.
  status: hex(
    '01 03 32 00 43 01 4a 01 4a 00 63 ff f8 52 a8 00 15 00 14 00 14 00 00 03 0f 00 00 00 00 00 00 09 02 00 02 52 76 17 03 00 00 13 84 00 00 00 02 09 02 00 00 04 2c 92 5b',
  ),
  // Inverter 3 (Kostal HV), battery type 2 (HVS).
  type: hex('01 03 06 03 12 02 01 01 00 c8 ad'),
  // A Modbus exception (function 16, code 4) the BMU sent during a firmware update.
  exception: hex('01 90 04 4d c3'),
};

const frame = (payload) => withCrc([1, 3, payload.length, ...payload]);

const int16 = (buffer, offset, value) => buffer.writeInt16BE(value, offset - 3);
const uint32LowWordFirst = (buffer, offset, value) => {
  buffer.writeUInt16BE(value % 65536, offset - 3);
  buffer.writeUInt16BE(Math.floor(value / 65536), offset - 1);
};

/**
 * Identity frame (102 registers). Offsets are those of the whole frame.
 * The serial number is invented; its third character tells the line ('3' HVS).
 */
export function infoFrame({
  serial = 'P030T020Z2001234567',
  bmuA = [3, 13],
  bmuB = [3, 15],
  bms = [3, 20],
  bank = 1,
  towers = 1,
  modules = 2,
  grid = 1,
} = {}) {
  const payload = Buffer.alloc(204);
  payload.write(serial.padEnd(19, ' ').slice(0, 19), 0, 'latin1');
  payload.fill(0x78, 19, 24); // as captured
  [payload[24], payload[25]] = bmuA;
  [payload[26], payload[27]] = bmuB;
  [payload[28], payload[29]] = bms;
  payload[30] = bank;
  payload[31] = 0; // BMS "A"
  payload[32] = 3;
  payload[33] = (towers << 4) | modules;
  payload[34] = 2;
  payload[35] = grid;
  return frame(payload);
}

/** Status frame (25 registers) from values. */
export function statusFrame({
  soc = 82,
  cellMax = 3.35,
  cellMin = 3.31,
  soh = 98,
  current = 6.4,
  voltage = 409.6,
  temperatureMax = 24,
  temperatureMin = 21,
  temperature = 22,
  errorBits = 0,
  outputVoltage = 410.2,
  chargedKwh = 4321.7,
  dischargedKwh = 3987.4,
} = {}) {
  const payload = Buffer.alloc(50);
  int16(payload, 3, soc);
  int16(payload, 5, Math.round(cellMax * 100));
  int16(payload, 7, Math.round(cellMin * 100));
  int16(payload, 9, soh);
  int16(payload, 11, Math.round(current * 10));
  payload.writeUInt16BE(Math.round(voltage * 100), 13 - 3);
  int16(payload, 15, temperatureMax);
  int16(payload, 17, temperatureMin);
  int16(payload, 19, temperature);
  payload.writeUInt16BE(errorBits, 29 - 3);
  payload[31 - 3] = 9;
  payload[32 - 3] = 2;
  payload.writeUInt16BE(Math.round(outputVoltage * 100), 35 - 3);
  uint32LowWordFirst(payload, 37, Math.round(chargedKwh * 10));
  uint32LowWordFirst(payload, 41, Math.round(dischargedKwh * 10));
  return frame(payload);
}

/** Type frame (3 registers): inverter code and battery type (0 HVL, 1 HVM, 2 HVS). */
export function typeFrame({ inverter = 3, battery = 2 } = {}) {
  return frame([inverter, 0x12, battery, 0x01, 0x01, 0x00]);
}

/** First page of a tower measurement (65 registers). */
export function towerFrame({
  cellMvMax = 3352,
  cellMvMin = 3307,
  cellMax = 12,
  cellMin = 7,
  temperatureMax = 24,
  temperatureMin = 20,
  balancing = [0x80, 0, 0, 0x01],
  chargedKwh = 2160.123,
  dischargedKwh = 1993.5,
  voltage = 409.6,
  outputVoltage = 410.2,
  soc = 81.5,
  soh = 98,
  current = 3.2,
  warningBits = 0,
} = {}) {
  const payload = Buffer.alloc(130);
  int16(payload, 5, cellMvMax);
  int16(payload, 7, cellMvMin);
  payload[9 - 3] = cellMax;
  payload[10 - 3] = cellMin;
  int16(payload, 11, temperatureMax);
  int16(payload, 13, temperatureMin);
  payload[15 - 3] = 3;
  payload[16 - 3] = 9;
  Buffer.from(balancing).copy(payload, 17 - 3);
  uint32LowWordFirst(payload, 33, Math.round(chargedKwh * 1000));
  uint32LowWordFirst(payload, 37, Math.round(dischargedKwh * 1000));
  int16(payload, 45, Math.round(voltage * 10));
  int16(payload, 51, Math.round(outputVoltage * 10));
  int16(payload, 53, Math.round(soc * 10));
  int16(payload, 55, soh);
  int16(payload, 57, Math.round(current * 10));
  payload.writeUInt16BE(warningBits, 59 - 3);
  // Cells 1 to 16, in mV, from byte 101.
  for (let cell = 0; cell < 16; cell += 1) {
    payload.writeInt16BE(3310 + cell, 101 - 3 + cell * 2);
  }
  return frame(payload);
}

/** Another page of the measurement FIFO (cell voltages and temperatures). */
export function cellPageFrame(seed = 0) {
  const payload = Buffer.alloc(130);
  for (let i = 0; i < 64; i += 1) {
    payload.writeInt16BE(3300 + ((i + seed) % 40), i * 2);
  }
  return frame(payload);
}

/** A system the fake BMU serves: its frames. */
export function system({ info = {}, status = {}, type = {}, towers } = {}) {
  const count = info.towers ?? 1;
  return {
    info: infoFrame(info),
    status: statusFrame(status),
    type: typeFrame(type),
    towers: Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        i + 1,
        [towerFrame(towers?.[i] ?? {}), cellPageFrame(1), cellPageFrame(2), cellPageFrame(3)],
      ]),
    ),
  };
}

/** The real HVS of the capture: 1 tower, 2 modules, the captured status and type. */
export function capturedHvs() {
  return {
    ...system({ info: { towers: 1, modules: 2 } }),
    status: REAL_FRAMES.status,
    type: REAL_FRAMES.type,
  };
}

/** Two HVS towers of 4 modules (2 × HVS 10.2). */
export function twoTowersHvs(overrides = {}) {
  return system({
    info: { towers: 2, modules: 4, serial: 'P030T020Z2007654321' },
    towers: [
      {},
      { soc: 79.5, cellMvMax: 3348, cellMvMin: 3290, cellMax: 101, cellMin: 33, warningBits: 0 },
    ],
    ...overrides,
  });
}

/** One HVM tower of 5 modules (HVM 13.8): the third character of the serial says nothing, the type register says HVM. */
export function hvm(overrides = {}) {
  return system({
    info: { towers: 1, modules: 5, serial: 'P040T010Z1900001111' },
    type: { inverter: 19, battery: 1 },
    ...overrides,
  });
}

/** An HVL (no known cell measurement). */
export function hvl() {
  return system({
    info: { towers: 1, modules: 3, serial: 'P050T040Z1900002222' },
    type: { inverter: 8, battery: 0 },
  });
}
