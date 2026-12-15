// -----------------------------------------------------------------------------
// The "Test the connection" button of the Configuration screen, and the
// "Read the BYD battery" scene action. Both read the BMU now (or join the
// read in flight: one connection at a time).
//
// Gladys shows in green what a handler returns and in red what it throws: a
// failure throws an ActionFailure, whose message is the multi-language text.
// -----------------------------------------------------------------------------

import { bitsOf } from './byd/decode.js';
import { joinLines, localize } from './i18n.js';
import { bitList } from './model.js';
import { ACTION_TEXT, ActionFailure, ERROR_BITS, STATUS, bmuErrorText } from './messages.js';

export const ACTION_KEYS = { TEST_CONNECTION: 'test_connection' };
export const SCENE_ACTION_KEYS = { READ_BATTERY: 'read_battery' };

/** Read the BMU now, or throw an ActionFailure that says why not. */
async function readNow(hub) {
  if (!hub.client) {
    throw new ActionFailure(
      hub.configError && hub.configError !== 'notConfigured'
        ? STATUS[hub.configError]
        : ACTION_TEXT.notConfigured,
    );
  }
  try {
    return await hub.refresh();
  } catch (err) {
    const error = bmuErrorText(err);
    throw new ActionFailure(
      Object.fromEntries(
        Object.entries(ACTION_TEXT.failed).map(([lang, template]) => [lang, template(error[lang])]),
      ),
    );
  }
}

/** "Test the connection": who answers, and what it says. */
export async function testConnection(hub) {
  const r = await readNow(hub);
  const lines = [
    localize(
      ACTION_TEXT.identity,
      hub.modelName(),
      r.info.serial,
      r.info.bmuFirmware,
      r.info.bmsFirmware,
    ),
    localize(ACTION_TEXT.layout, r.info.towers, r.info.modulesPerTower),
  ];
  if (r.type.inverter) {
    lines.push(localize(ACTION_TEXT.inverter, r.type.inverter));
  }
  lines.push(localize(ACTION_TEXT.values, r.status.soc, r.status.soh, r.status.power));
  if (bitsOf(r.status.errorBits).length > 0) {
    lines.push(
      Object.fromEntries(
        Object.entries(ACTION_TEXT.errors).map(([lang, template]) => [
          lang,
          template(bitList(r.status.errorBits, ERROR_BITS, lang)),
        ]),
      ),
    );
  }
  return joinLines(lines);
}

/** "Read the BYD battery": the main values, as outputs for the next actions of the scene. */
export async function readBattery(hub) {
  const r = await readNow(hub);
  return {
    soc: r.status.soc,
    soh: r.status.soh,
    power: r.status.power,
    temperature_max: r.status.temperatureMax,
    cell_voltage_spread: r.status.cellVoltageSpreadMv,
    errors: bitList(r.status.errorBits, ERROR_BITS, hub.lang),
  };
}

export const SCENE_ACTIONS = {
  [SCENE_ACTION_KEYS.READ_BATTERY]: readBattery,
};
