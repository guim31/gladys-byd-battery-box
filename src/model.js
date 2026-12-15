// -----------------------------------------------------------------------------
// The Gladys devices of a BYD Battery-Box and their features.
//
// - The battery: the whole system as the BMU sums it up at every read
//   (charge, health, power, voltages, temperatures, extreme cells, energy
//   totals, errors).
// - With the tower and cell details on (HVS and HVM only), each tower
//   measures its cells every few minutes. With one tower, its details join the
//   battery (balancing cells, extreme cells with their number, BMS warnings);
//   with several, each tower is its own device (its charge, health, voltage,
//   current, extremes and the same details).
//
// One voltage per cell is not published: up to 160 cells per tower would make
// hundreds of features, far above the 300 states a minute Gladys accepts; the
// extreme cells and the spread say what matters (a weak or drifting cell).
//
// Feature keys are forever (they make the external ids): never rename one.
//
// Energy tracking (Gladys 5.2): the core derives a consumption from every
// `energy-sensor/index`; the charge and discharge totals of a battery use
// `battery-storage/*-index`, which it does not count as a consumer.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as C,
  DEVICE_FEATURE_TYPES as T,
  DEVICE_FEATURE_UNITS as U,
} from '@gladysassistant/integration-sdk';
import { bitsOf } from './byd/decode.js';
import { formatNumber, pick } from './i18n.js';
import { DEVICE_TEXT, ERROR_BITS, NONE, WARNING_BITS } from './messages.js';

/** Large enough for any cumulative index (kWh). */
const INDEX_MAX = 1_000_000_000;
/** Display bounds of the power and current (a signed value needs symmetric ones). */
const POWER_MAX = 30_000;
const CURRENT_MAX = 100;

const number = (key, category, type, unit, min, max, value, extra = {}) => ({
  key,
  category,
  type,
  unit,
  min,
  max,
  value,
  precision: 0,
  ...extra,
});

const text = (key, value) => ({
  key,
  category: C.TEXT,
  type: T.TEXT.TEXT,
  min: 0,
  max: 0,
  value,
});

const binary = (key, value) => ({
  key,
  category: C.INPUT,
  type: T.SENSOR.BINARY,
  min: 0,
  max: 1,
  value,
});

const temperature = (key, type, value) =>
  number(key, C.TEMPERATURE_SENSOR, type, U.CELSIUS, -40, 100, value);

/** The texts of the bits set in a word, joined; never empty (Gladys ignores an empty text). */
export function bitList(word, table, lang) {
  const names = bitsOf(word).map((bit) => pick(table[bit], lang) || `#${bit}`);
  return names.length > 0 ? names.join(', ') : pick(NONE, lang);
}

/** The details of a tower measurement, on the battery (one tower) or on a tower device. */
function detailFeatures(towerOf) {
  return [
    number(
      'balancing_cells',
      C.COUNTER_SENSOR,
      T.SENSOR.INTEGER,
      undefined,
      0,
      256,
      (r) => towerOf(r)?.balancingCells,
    ),
    text('cells', (r, lang) => {
      const t = towerOf(r);
      if (!t) {
        return undefined;
      }
      const volts = (mv) => formatNumber(mv / 1000, lang, 3);
      return {
        text: pick(DEVICE_TEXT.cells, lang)(
          volts(t.cellMvMax),
          t.cellMax,
          volts(t.cellMvMin),
          t.cellMin,
        ),
      };
    }),
    binary('bms_warning', (r) => {
      const t = towerOf(r);
      return t ? (t.warningBits ? 1 : 0) : undefined;
    }),
    text('bms_warnings', (r, lang) => {
      const t = towerOf(r);
      return t ? { text: bitList(t.warningBits, WARNING_BITS, lang) } : undefined;
    }),
  ];
}

/**
 * The features of the battery device.
 * @param {{ capacityKwh: number | null, singleTowerDetails: boolean }} layout
 *   r (the reading) has: info, status, type, towers
 */
export function batteryFeatures({ capacityKwh, singleTowerDetails }) {
  const s = (r) => r.status;
  const features = [
    number(
      'soc',
      C.BATTERY_STORAGE,
      T.BATTERY_STORAGE.BATTERY_LEVEL,
      U.PERCENT,
      0,
      100,
      (r) => s(r).soc,
    ),
    number('soh', C.MAINTENANCE, T.MAINTENANCE.LIFE_REMAINING, U.PERCENT, 0, 100, (r) => s(r).soh),
  ];
  if (capacityKwh) {
    features.push(
      number(
        'energy_remaining',
        C.BATTERY_STORAGE,
        T.BATTERY_STORAGE.BATTERY_ENERGY_REMAINING,
        U.KILOWATT_HOUR,
        0,
        Math.ceil(capacityKwh),
        (r) => (capacityKwh * Math.min(100, Math.max(0, s(r).soc))) / 100,
        { precision: 2 },
      ),
    );
  }
  features.push(
    number(
      'charge_power',
      C.BATTERY_STORAGE,
      T.BATTERY_STORAGE.CHARGE_POWER,
      U.WATT,
      0,
      POWER_MAX,
      (r) => Math.max(0, s(r).power),
    ),
    number(
      'discharge_power',
      C.BATTERY_STORAGE,
      T.BATTERY_STORAGE.DISCHARGE_POWER,
      U.WATT,
      0,
      POWER_MAX,
      (r) => Math.max(0, -s(r).power),
    ),
    number(
      'current',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.CURRENT,
      U.AMPERE,
      -CURRENT_MAX,
      CURRENT_MAX,
      (r) => s(r).current,
      { precision: 1 },
    ),
    number(
      'voltage',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.VOLTAGE,
      U.VOLT,
      0,
      1000,
      (r) => s(r).voltage,
      { precision: 1 },
    ),
    number(
      'output_voltage',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.VOLTAGE,
      U.VOLT,
      0,
      1000,
      (r) => s(r).outputVoltage,
      { precision: 1 },
    ),
    number(
      'cell_voltage_max',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.VOLTAGE,
      U.VOLT,
      0,
      5,
      (r) => s(r).cellVoltageMax,
      { precision: 2 },
    ),
    number(
      'cell_voltage_min',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.VOLTAGE,
      U.VOLT,
      0,
      5,
      (r) => s(r).cellVoltageMin,
      { precision: 2 },
    ),
    number(
      'cell_voltage_spread',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.VOLTAGE,
      U.MILLI_VOLT,
      0,
      1000,
      (r) => s(r).cellVoltageSpreadMv,
    ),
    temperature('temperature_max', T.TEMPERATURE_SENSOR.MAX, (r) => s(r).temperatureMax),
    temperature('temperature_min', T.TEMPERATURE_SENSOR.MIN, (r) => s(r).temperatureMin),
    temperature('temperature', T.SENSOR.DECIMAL, (r) => s(r).temperature),
    number(
      'charge_index',
      C.BATTERY_STORAGE,
      T.BATTERY_STORAGE.CHARGE_INDEX,
      U.KILOWATT_HOUR,
      0,
      INDEX_MAX,
      (r) => s(r).chargedKwh,
      { precision: 1, index: true },
    ),
    number(
      'discharge_index',
      C.BATTERY_STORAGE,
      T.BATTERY_STORAGE.DISCHARGE_INDEX,
      U.KILOWATT_HOUR,
      0,
      INDEX_MAX,
      (r) => s(r).dischargedKwh,
      { precision: 1, index: true },
    ),
    number(
      'modules',
      C.COUNTER_SENSOR,
      T.SENSOR.INTEGER,
      undefined,
      0,
      64,
      (r) => r.info.modulesPerTower * r.info.towers,
    ),
    binary('error', (r) => (s(r).errorBits ? 1 : 0)),
    text('errors', (r, lang) => ({ text: bitList(s(r).errorBits, ERROR_BITS, lang) })),
  );
  if (singleTowerDetails) {
    features.push(...detailFeatures((r) => r.towers?.[0]));
  }
  return features;
}

/**
 * The features of a tower device (several towers, details on).
 * @param {number} n the tower, 1 to 3
 */
export function towerFeatures(n) {
  const t = (r) => r.towers?.find((tower) => tower.tower === n);
  const of = (field) => (r) => t(r)?.[field];
  return [
    number(
      'soc',
      C.BATTERY_STORAGE,
      T.BATTERY_STORAGE.BATTERY_LEVEL,
      U.PERCENT,
      0,
      100,
      of('soc'),
      { precision: 1 },
    ),
    number('soh', C.MAINTENANCE, T.MAINTENANCE.LIFE_REMAINING, U.PERCENT, 0, 100, of('soh')),
    number(
      'current',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.CURRENT,
      U.AMPERE,
      -CURRENT_MAX,
      CURRENT_MAX,
      of('current'),
      { precision: 1 },
    ),
    number('voltage', C.ENERGY_SENSOR, T.ENERGY_SENSOR.VOLTAGE, U.VOLT, 0, 1000, of('voltage'), {
      precision: 1,
    }),
    number(
      'cell_voltage_max',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.VOLTAGE,
      U.VOLT,
      0,
      5,
      (r) => (t(r) ? t(r).cellMvMax / 1000 : undefined),
      { precision: 3 },
    ),
    number(
      'cell_voltage_min',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.VOLTAGE,
      U.VOLT,
      0,
      5,
      (r) => (t(r) ? t(r).cellMvMin / 1000 : undefined),
      { precision: 3 },
    ),
    number(
      'cell_voltage_spread',
      C.ENERGY_SENSOR,
      T.ENERGY_SENSOR.VOLTAGE,
      U.MILLI_VOLT,
      0,
      1000,
      (r) => (t(r) ? Math.max(0, t(r).cellMvMax - t(r).cellMvMin) : undefined),
    ),
    temperature('temperature_max', T.TEMPERATURE_SENSOR.MAX, of('temperatureMax')),
    temperature('temperature_min', T.TEMPERATURE_SENSOR.MIN, of('temperatureMin')),
    ...detailFeatures(t),
  ];
}
