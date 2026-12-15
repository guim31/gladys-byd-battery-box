// -----------------------------------------------------------------------------
// "Test the connection" and the "Read the BYD battery" scene action: a success
// is returned (green), a failure thrown with its four-language text (red).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from './helpers/world.js';
import { capturedHvs, statusFrame } from './fixtures/byd.js';

test('test_connection: who answers and what it says', async () => {
  const world = await createWorld({ system: capturedHvs() });
  try {
    world.bmu.system.status = statusFrame({ errorBits: 1 << 6, soc: 82, current: 6.4 });
    const ack = await world.fake.action('test_connection', {});
    assert.equal(ack.success, true, JSON.stringify(ack.error));
    const message = ack.data.message ?? ack.data;
    assert.equal(
      message.en,
      [
        'BYD Battery-Box HVS 5.1 answers. Serial P030T020Z2001234567, BMU 3.15-B, BMS 3.20-A.',
        '1 tower(s) of 2 module(s).',
        'Inverter set in the BMU: Kostal HV.',
        'Charge 82 %, health 98 %, power 2625 W.',
        'Errors: Cell imbalance.',
      ].join('\n'),
    );
    assert.match(message.fr, /^BYD Battery-Box HVS 5.1 répond\. N° de série/);
  } finally {
    await world.stop();
  }
});

test('test_connection: a busy BMU fails in red, in four languages', async () => {
  const world = await createWorld({ system: capturedHvs() });
  try {
    world.bmu.faults.status = 'exception';
    const ack = await world.fake.action('test_connection', {});
    assert.equal(ack.success, false);
    assert.match(ack.error.fr, /^Pas de réponse de la BMU : la BMU est occupée/);
    assert.match(ack.error.es, /^Sin respuesta de la BMU: la BMU está ocupada/);
  } finally {
    await world.stop();
  }
});

test('test_connection without an address', async () => {
  const world = await createWorld({ system: null });
  try {
    const ack = await world.fake.action('test_connection', {});
    assert.equal(ack.success, false);
    assert.equal(ack.error.fr, 'Saisissez et enregistrez d’abord l’adresse IP de la BMU.');
  } finally {
    await world.stop();
  }
  const bad = await createWorld({ system: null, config: () => ({ host: 'http://x' }) });
  try {
    const ack = await bad.fake.action('test_connection', {});
    assert.equal(ack.success, false);
    assert.match(ack.error.en, /not valid/);
  } finally {
    await bad.stop();
  }
});

test('read_battery: the values as outputs; a failure fails the action only', async () => {
  const world = await createWorld({ system: capturedHvs() });
  try {
    const ack = await world.fake.sceneAction('read_battery', {});
    assert.equal(ack.success, true, JSON.stringify(ack.error));
    assert.deepEqual(ack.data.outputs ?? ack.data, {
      soc: 67,
      soh: 99,
      power: -169,
      temperature_max: 21,
      cell_voltage_spread: 0,
      errors: 'Aucune',
    });
    world.bmu.faults.info = 'close';
    const failed = await world.fake.sceneAction('read_battery', {});
    assert.equal(failed.success, false);
    assert.match(failed.error.fr, /a fermé la connexion/);
  } finally {
    await world.stop();
  }
});
