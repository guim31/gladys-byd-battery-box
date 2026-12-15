// -----------------------------------------------------------------------------
// Decoding the BMU responses. Offsets are those of the whole frame (address,
// function and byte count first, data from byte 3), as the community
// documentation of the protocol writes them (ioBroker `bydhvs`,
// docs/byd-hexstructure.md). 16-bit values are big-endian; the 32-bit energy
// totals put their low word first.
// -----------------------------------------------------------------------------

import { BmuError } from './errors.js';

const int16 = (frame, offset) => frame.readInt16BE(offset);
const uint16 = (frame, offset) => frame.readUInt16BE(offset);
/** Low word first: [offset] [offset + 1] are the low word, [offset + 2] [offset + 3] the high one. */
const uint32LowWordFirst = (frame, offset) =>
  frame.readUInt16BE(offset + 2) * 65536 + frame.readUInt16BE(offset);
const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits;

function need(frame, length, what) {
  if (frame.length < length) {
    throw new BmuError('badFrame', `${what}: ${frame.length} bytes, ${length} expected`);
  }
}

/** The battery lines, with the nominal energy of one module (kWh, BYD datasheets). */
export const BATTERY_TYPES = {
  HVS: { moduleKwh: 2.56 },
  HVM: { moduleKwh: 2.76 },
  HVL: { moduleKwh: 4.0 },
  LVS: { moduleKwh: 4.0 },
};

/** The lines whose cell measurement is known (Be Connect captures on HVS and HVM). */
export const DETAILED_TYPES = ['HVS', 'HVM'];

export const GRID_MODES = { 0: 'off_grid', 1: 'on_grid', 2: 'backup' };

/** Inverters configured in the BMU (Be Connect list, HVS/HVM/HVL). */
export const INVERTERS = [
  'Fronius HV',
  'Goodwe HV',
  'Fronius HV',
  'Kostal HV',
  'Goodwe HV',
  'SMA SBS3.7/5.0',
  'Kostal HV',
  'SMA SBS3.7/5.0',
  'Sungrow HV',
  'Sungrow HV',
  'Kaco HV',
  'Kaco HV',
  'Ingeteam HV',
  'Ingeteam HV',
  'SMA SBS 2.5 HV',
  null,
  'SMA SBS 2.5 HV',
  'Fronius HV',
  null,
  'SMA STP',
];

/** The same list on an LVS BMU. */
export const INVERTERS_LVS = [
  'Fronius HV',
  'Goodwe HV',
  'Goodwe HV',
  'Kostal HV',
  'Selectronic LV',
  'SMA SBS3.7/5.0',
  'SMA LV',
  'Victron LV',
  'Suntech LV',
  'Sungrow HV',
  'Kaco HV',
  'Studer LV',
  'Solar Edge LV',
  'Ingeteam HV',
  'Sungrow LV',
  'Schneider LV',
  'SMA SBS2.5 HV',
  'Solar Edge LV',
  'Solar Edge LV',
  'Solar Edge LV',
];

/**
 * Response to REQUESTS.info: identity and layout of the system.
 * The third character of the serial number tells the line: '3' HVS, '1' or
 * '2' LVS (the others say it in the type register).
 */
export function decodeInfo(frame) {
  need(frame, 41, 'info');
  const serial = frame
    .subarray(3, 22)
    .toString('latin1')
    .replace(/[^\x21-\x7e]/g, '');
  const bmuA = `${frame[27]}.${frame[28]}`;
  const bmuB = `${frame[29]}.${frame[30]}`;
  const layout = frame[36];
  return {
    serial,
    serialLine: frame[5] === 0x33 ? 'HVS' : frame[5] === 0x31 || frame[5] === 0x32 ? 'LVS' : null,
    bmuFirmware: frame[33] === 0 ? `${bmuA}-A` : `${bmuB}-B`,
    bmsFirmware: `${frame[31]}.${frame[32]}-${String.fromCharCode(65 + (frame[34] % 26))}`,
    // High nibble: towers in parallel; low nibble: modules per tower.
    towers: Math.max(1, layout >> 4),
    modulesPerTower: layout & 0x0f,
    gridMode: GRID_MODES[frame[38]] ?? null,
  };
}

/** Response to REQUESTS.status: the live values of the whole system. */
export function decodeStatus(frame) {
  need(frame, 47, 'status');
  const current = round(int16(frame, 11) / 10, 1);
  const outputVoltage = round(uint16(frame, 35) / 100, 2);
  const cellVoltageMax = round(int16(frame, 5) / 100, 2);
  const cellVoltageMin = round(int16(frame, 7) / 100, 2);
  return {
    soc: int16(frame, 3),
    cellVoltageMax,
    cellVoltageMin,
    cellVoltageSpreadMv: Math.max(0, Math.round((cellVoltageMax - cellVoltageMin) * 1000)),
    soh: int16(frame, 9),
    // Positive while charging, negative while discharging.
    current,
    voltage: round(uint16(frame, 13) / 100, 2),
    temperatureMax: int16(frame, 15),
    temperatureMin: int16(frame, 17),
    temperature: int16(frame, 19),
    errorBits: uint16(frame, 29),
    outputVoltage,
    power: Math.round(current * outputVoltage),
    chargedKwh: round(uint32LowWordFirst(frame, 37) / 10, 1),
    dischargedKwh: round(uint32LowWordFirst(frame, 41) / 10, 1),
  };
}

/** Response to REQUESTS.type: the inverter and the battery line. */
export function decodeType(frame, info) {
  need(frame, 9, 'type');
  const code = frame[5];
  const line =
    info?.serialLine === 'LVS' ? 'LVS' : ({ 0: 'HVL', 1: 'HVM', 2: 'HVS' }[code] ?? null);
  const inverters = line === 'LVS' ? INVERTERS_LVS : INVERTERS;
  return {
    line,
    inverter: inverters[frame[3]] ?? null,
  };
}

/**
 * First page of a tower measurement: the tower sums up its cells.
 * @param {Buffer} frame
 * @param {number} tower 1 to 3
 */
export function decodeTower(frame, tower) {
  need(frame, 61, 'tower');
  let balancing = 0;
  for (const byte of frame.subarray(17, 33)) {
    for (let bits = byte; bits; bits &= bits - 1) {
      balancing += 1;
    }
  }
  const cellMvMax = int16(frame, 5);
  const cellMvMin = int16(frame, 7);
  return {
    tower,
    cellMvMax,
    cellMvMin,
    cellMax: frame[9],
    cellMin: frame[10],
    temperatureMax: int16(frame, 11),
    temperatureMin: int16(frame, 13),
    temperatureCellMax: frame[15],
    temperatureCellMin: frame[16],
    balancingCells: balancing,
    chargedKwh: round(uint32LowWordFirst(frame, 33) / 1000, 3),
    dischargedKwh: round(uint32LowWordFirst(frame, 37) / 1000, 3),
    voltage: round(int16(frame, 45) / 10, 1),
    outputVoltage: round(int16(frame, 51) / 10, 1),
    soc: round(int16(frame, 53) / 10, 1),
    soh: int16(frame, 55),
    current: round(int16(frame, 57) / 10, 1),
    warningBits: uint16(frame, 59),
  };
}

/** The bits set in a 16-bit word, lowest first. */
export function bitsOf(word) {
  const bits = [];
  for (let bit = 0; bit < 16; bit += 1) {
    if (word & (1 << bit)) {
      bits.push(bit);
    }
  }
  return bits;
}

/** Nominal energy of the system in kWh (modules × the module energy of the line), or null. */
export function nominalKwh(info, type) {
  const spec = BATTERY_TYPES[type?.line];
  const modules = info.modulesPerTower * info.towers;
  return spec && modules > 0 ? round(modules * spec.moduleKwh, 2) : null;
}
