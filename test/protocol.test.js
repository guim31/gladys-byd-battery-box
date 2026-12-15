// -----------------------------------------------------------------------------
// The frames and their decoding, on the frames captured on a real HVS and on
// realistic built ones.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BmuError } from '../src/byd/errors.js';
import { REQUESTS, checkResponse, crc16, expectedLength, withCrc } from '../src/byd/frames.js';
import {
  bitsOf,
  decodeInfo,
  decodeStatus,
  decodeTower,
  decodeType,
  nominalKwh,
} from '../src/byd/decode.js';
import { REAL_FRAMES, infoFrame, statusFrame, towerFrame, typeFrame } from './fixtures/byd.js';

const hex = (buffer) => buffer.toString('hex');

test('the requests are byte for byte those Be Connect sends', () => {
  assert.equal(hex(REQUESTS.info), '010300000066c5e0');
  assert.equal(hex(REQUESTS.status), '01030500001984cc');
  assert.equal(hex(REQUESTS.type), '010300100003040e');
  assert.equal(hex(REQUESTS.startMeasure(1)), '0110055000020400018100f853');
  assert.equal(hex(REQUESTS.startMeasure(2)), '01100550000204000281000853');
  assert.equal(hex(REQUESTS.startMeasure(3)), '01100550000204000381005993');
  assert.equal(hex(REQUESTS.measureStatus), '010305510001d517');
  assert.equal(hex(REQUESTS.measurePage), '01030558004104e5');
});

test('the CRC of a captured frame checks out', () => {
  for (const frame of Object.values(REAL_FRAMES)) {
    assert.equal(crc16(frame), 0);
  }
  assert.equal(crc16(withCrc([1, 2, 3])), 0);
});

test('expectedLength: read, write and exception frames', () => {
  assert.equal(expectedLength(Buffer.from([1])), undefined);
  assert.equal(expectedLength(Buffer.from([1, 3])), undefined);
  assert.equal(expectedLength(REAL_FRAMES.status), 55);
  assert.equal(expectedLength(Buffer.from([1, 16])), 8);
  assert.equal(expectedLength(REAL_FRAMES.exception), 5);
});

test('checkResponse refuses a bad CRC, an exception and a frame of another size', () => {
  assert.equal(checkResponse(REAL_FRAMES.status, REQUESTS.status), REAL_FRAMES.status);
  const corrupted = Buffer.from(REAL_FRAMES.status);
  corrupted[10] ^= 0xff;
  assert.throws(() => checkResponse(corrupted, REQUESTS.status), { code: 'badFrame' });
  assert.throws(() => checkResponse(REAL_FRAMES.exception, REQUESTS.startMeasure(1)), {
    code: 'exception',
    exception: 4,
  });
  assert.throws(() => checkResponse(REAL_FRAMES.type, REQUESTS.status), { code: 'badFrame' });
  const echo = withCrc([...REQUESTS.startMeasure(1).subarray(0, 6)]);
  assert.equal(checkResponse(echo, REQUESTS.startMeasure(1)), echo);
  assert.ok(new BmuError('timeout') instanceof Error);
});

test('the captured status of a real HVS', () => {
  assert.deepEqual(decodeStatus(REAL_FRAMES.status), {
    soc: 67,
    cellVoltageMax: 3.3,
    cellVoltageMin: 3.3,
    cellVoltageSpreadMv: 0,
    soh: 99,
    current: -0.8,
    voltage: 211.6,
    temperatureMax: 21,
    temperatureMin: 20,
    temperature: 20,
    errorBits: 0,
    outputVoltage: 211.1,
    power: -169,
    chargedKwh: 589.1,
    dischargedKwh: 499.6,
  });
  const info = decodeInfo(infoFrame());
  assert.deepEqual(decodeType(REAL_FRAMES.type, info), { line: 'HVS', inverter: 'Kostal HV' });
});

test('the identity: serial, firmware, towers and modules, grid mode', () => {
  assert.deepEqual(decodeInfo(infoFrame({ towers: 2, modules: 3, bank: 0, grid: 2 })), {
    serial: 'P030T020Z2001234567',
    serialLine: 'HVS',
    bmuFirmware: '3.13-A',
    bmsFirmware: '3.20-A',
    towers: 2,
    modulesPerTower: 3,
    gridMode: 'backup',
  });
  const single = decodeInfo(infoFrame());
  assert.equal(single.bmuFirmware, '3.15-B');
  assert.equal(single.towers, 1);
  // An old BMU that does not fill the tower nibble: one tower.
  assert.equal(decodeInfo(infoFrame({ towers: 0, modules: 4 })).towers, 1);
  // The third character of the serial says LVS: the type register is not trusted.
  const lvs = decodeInfo(infoFrame({ serial: 'P021T000Z1800000001' }));
  assert.equal(decodeType(typeFrame({ battery: 2, inverter: 7 }), lvs).line, 'LVS');
  assert.equal(decodeType(typeFrame({ battery: 2, inverter: 7 }), lvs).inverter, 'Victron LV');
  assert.equal(decodeType(typeFrame({ battery: 9, inverter: 99 }), single).line, null);
  assert.equal(decodeType(typeFrame({ battery: 9, inverter: 99 }), single).inverter, null);
});

test('signed values and the 32-bit totals (low word first)', () => {
  const status = decodeStatus(
    statusFrame({
      current: -24.6,
      temperatureMin: -5,
      chargedKwh: 12345.6,
      outputVoltage: 410.2,
      errorBits: 0b1000000,
    }),
  );
  assert.equal(status.current, -24.6);
  assert.equal(status.power, -10091);
  assert.equal(status.temperatureMin, -5);
  assert.equal(status.chargedKwh, 12345.6);
  assert.deepEqual(bitsOf(status.errorBits), [6]);
  assert.equal(status.cellVoltageSpreadMv, 40);
});

test('the summary of a tower measurement', () => {
  const tower = decodeTower(towerFrame({ warningBits: 0b10000, current: -12.3 }), 2);
  assert.deepEqual(tower, {
    tower: 2,
    cellMvMax: 3352,
    cellMvMin: 3307,
    cellMax: 12,
    cellMin: 7,
    temperatureMax: 24,
    temperatureMin: 20,
    temperatureCellMax: 3,
    temperatureCellMin: 9,
    balancingCells: 2,
    chargedKwh: 2160.123,
    dischargedKwh: 1993.5,
    voltage: 409.6,
    outputVoltage: 410.2,
    soc: 81.5,
    soh: 98,
    current: -12.3,
    warningBits: 16,
  });
  assert.throws(() => decodeTower(REAL_FRAMES.type, 1), { code: 'badFrame' });
});

test('nominal energy and model name of each line', () => {
  const cases = [
    [{ towers: 1, modules: 2 }, 2, 5.12],
    [{ towers: 1, modules: 4 }, 2, 10.24],
    [{ towers: 2, modules: 4 }, 2, 20.48],
    [{ towers: 1, modules: 3 }, 1, 8.28],
    [{ towers: 1, modules: 8 }, 1, 22.08],
    [{ towers: 1, modules: 3 }, 0, 12],
  ];
  for (const [layout, battery, kwh] of cases) {
    const info = decodeInfo(infoFrame({ ...layout, serial: 'P040T000Z0000000000' }));
    assert.equal(nominalKwh(info, decodeType(typeFrame({ battery }), info)), kwh);
  }
  const unknown = decodeInfo(infoFrame({ modules: 0 }));
  assert.equal(nominalKwh(unknown, { line: 'HVS' }), null);
});
