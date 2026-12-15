// -----------------------------------------------------------------------------
// The whole integration against the SDK's fake Gladys and the fake BMU:
// discovery, states, towers, details, energy indexes, errors and triggers,
// connection status, devices added later, the container's own timer, calm
// logs.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DETAILS_PERIOD_MS, DETAILS_RETRY_MS, TRIGGERS } from '../src/hub.js';
import { captureLogs, createWorld } from './helpers/world.js';
import { capturedHvs, hvl, statusFrame, twoTowersHvs } from './fixtures/byd.js';

test('the captured HVS: one battery device, its values, its parameters', async () => {
  const world = await createWorld({ system: capturedHvs() });
  try {
    const devices = world.fake.discoveredDevices;
    assert.equal(devices.length, 1);
    const [battery] = devices;
    assert.equal(battery.name, 'BYD Battery-Box HVS 5.1');
    assert.equal(battery.external_id, 'ext:test-integration:battery:P030T020Z2001234567');
    assert.equal(battery.should_poll, false);
    assert.equal(battery.poll_frequency, undefined);
    const params = Object.fromEntries(battery.params.map((p) => [p.name, p.value]));
    assert.deepEqual(params, {
      SERIAL: 'P030T020Z2001234567',
      BMU_FIRMWARE: '3.15-B',
      BMS_FIRMWARE: '3.20-A',
      TOWERS: '1',
      MODULES_PER_TOWER: '2',
      INVERTER: 'Kostal HV',
      GRID_MODE: 'on_grid',
    });
    const expected = {
      soc: 67,
      soh: 99,
      energy_remaining: 3.43,
      charge_power: 0,
      discharge_power: 169,
      current: -0.8,
      voltage: 211.6,
      output_voltage: 211.1,
      cell_voltage_max: 3.3,
      cell_voltage_min: 3.3,
      cell_voltage_spread: 0,
      temperature_max: 21,
      temperature_min: 20,
      temperature: 20,
      charge_index: 589.1,
      discharge_index: 499.6,
      modules: 2,
      error: 0,
      errors: 'Aucune',
      // One tower, details on: its measurement joins the battery.
      balancing_cells: 2,
      cells: 'max 3,352 V (cellule 12), min 3,307 V (cellule 7)',
      bms_warning: 0,
      bms_warnings: 'Aucune',
    };
    for (const [key, value] of Object.entries(expected)) {
      assert.equal(world.state(key), value, key);
    }
    assert.equal(world.fake.connectionStatus.connected, true);
    assert.equal(world.fake.connectionStatus.message.en, 'BYD Battery-Box HVS 5.1 answers.');
  } finally {
    await world.stop();
  }
});

test('two towers: the battery plus one device per tower', async () => {
  const world = await createWorld({ system: twoTowersHvs(), config: () => ({ language: 'en' }) });
  try {
    const names = world.fake.discoveredDevices.map((device) => device.name);
    assert.deepEqual(names, [
      'BYD Battery-Box HVS 20.5',
      'BYD Battery-Box HVS 20.5 – tower 1',
      'BYD Battery-Box HVS 20.5 – tower 2',
    ]);
    const battery = world.device(0);
    assert.ok(!battery.features.some((f) => f.external_id.endsWith(':cells')));
    assert.equal(world.device(2).external_id, 'ext:test-integration:tower:P030T020Z2007654321-2');
    assert.equal(world.state('soc', 1), 81.5);
    assert.equal(world.state('soc', 2), 79.5);
    assert.equal(world.state('cell_voltage_max', 2), 3.348);
    assert.equal(world.state('cell_voltage_spread', 2), 58);
    assert.equal(world.state('cells', 2), 'max 3.348 V (cell 101), min 3.29 V (cell 33)');
    assert.equal(world.state('modules'), 8);
  } finally {
    await world.stop();
  }
});

test('details off, or an HVL: no measurement, no tower feature', async () => {
  for (const [system, config] of [
    [twoTowersHvs(), { cell_details: false }],
    [hvl(), {}],
  ]) {
    const world = await createWorld({ system, config: () => config });
    try {
      assert.equal(world.fake.discoveredDevices.length, 1);
      assert.ok(!world.bmu.log.some((entry) => entry.startsWith('startMeasure')));
      const keys = world.device(0).features.map((f) => f.external_id.split(':').pop());
      assert.ok(!keys.includes('cells') && !keys.includes('balancing_cells'));
    } finally {
      await world.stop();
    }
  }
});

test('the towers measure at most every 10 minutes and keep their values in between', async () => {
  let clock = 1_000_000;
  const world = await createWorld({ system: twoTowersHvs(), now: () => clock });
  try {
    const measures = () => world.bmu.log.filter((entry) => entry === 'startMeasure(1)').length;
    assert.equal(measures(), 1);
    clock += 60_000;
    await world.app.poller.cycle({ force: true });
    assert.equal(measures(), 1, 'no measurement a minute later');
    assert.equal(world.state('soc', 1), 81.5, 'kept');
    clock += DETAILS_PERIOD_MS;
    await world.app.poller.cycle({ force: true });
    assert.equal(measures(), 2);
  } finally {
    await world.stop();
  }
});

test('only the changes are published; an index never goes down nor to 0', async () => {
  const world = await createWorld({
    system: capturedHvs(),
    config: () => ({ cell_details: false }),
  });
  try {
    const before = world.fake.states.length;
    await world.app.poller.cycle({ force: true });
    assert.equal(world.fake.states.length, before, 'nothing changed, nothing sent');

    world.bmu.system.status = statusFrame({ chargedKwh: 0, dischargedKwh: 400, soc: 68 });
    await world.app.poller.cycle({ force: true });
    assert.equal(world.state('charge_index'), 589.1, 'a 0 is a glitch');
    assert.equal(world.state('discharge_index'), 499.6, 'an index going down is a glitch');
    assert.equal(world.state('soc'), 68);

    world.bmu.system.status = statusFrame({ chargedKwh: 590.4, dischargedKwh: 500.1 });
    await world.app.poller.cycle({ force: true });
    assert.equal(world.state('charge_index'), 590.4);
    assert.equal(world.state('discharge_index'), 500.1);
  } finally {
    await world.stop();
  }
});

test('a new BMU error fires battery_error once, with its text', async () => {
  const world = await createWorld({ system: capturedHvs() });
  try {
    world.bmu.system.status = statusFrame({ errorBits: 1 << 6 });
    await world.app.poller.cycle({ force: true });
    assert.equal(world.state('error'), 1);
    assert.equal(world.state('errors'), 'Déséquilibre des cellules');
    world.bmu.system.status = statusFrame({ errorBits: (1 << 6) | 1 });
    await world.app.poller.cycle({ force: true });
    await world.app.poller.cycle({ force: true });
    const events = world.fake.sceneEvents.filter((event) => event.key === TRIGGERS.ERROR);
    assert.deepEqual(
      events.map((event) => [event.data.error, event.data.errors]),
      [
        ['Déséquilibre des cellules', 'Déséquilibre des cellules'],
        ['Température haute en charge', 'Température haute en charge, Déséquilibre des cellules'],
      ],
    );
    assert.equal(events[0].data.device, world.device(0).external_id);
    assert.equal(events[0].data.device_name, 'BYD Battery-Box HVS 5.1');
    assert.equal(events[1].data.error_code, 65);
  } finally {
    await world.stop();
  }
});

test('an error already there at start-up is not news', async () => {
  const system = capturedHvs();
  system.status = statusFrame({ errorBits: 1 << 6 });
  const world = await createWorld({ system });
  try {
    await world.app.poller.cycle({ force: true });
    assert.equal(world.state('error'), 1);
    assert.deepEqual(world.fake.sceneEvents, []);
  } finally {
    await world.stop();
  }
});

test('BMU lost after two failed reads, then back: triggers and status', async () => {
  const world = await createWorld({ system: capturedHvs() });
  try {
    world.bmu.faults.info = 'silent';
    await world.app.poller.cycle({ force: true });
    assert.equal(world.fake.connectionStatus.connected, true, 'one failure is not a loss');
    await world.app.poller.cycle({ force: true });
    assert.equal(world.fake.connectionStatus.connected, false);
    assert.equal(
      world.fake.connectionStatus.message.fr,
      'Pas de réponse de la BMU : la BMU ne répond pas : un autre outil y est peut-être connecté.',
    );
    delete world.bmu.faults.info;
    await world.app.poller.cycle({ force: true });
    assert.equal(world.fake.connectionStatus.connected, true);
    assert.deepEqual(
      world.fake.sceneEvents.map((event) => event.key),
      [TRIGGERS.UNREACHABLE, TRIGGERS.REACHABLE],
    );
    assert.match(world.fake.sceneEvents[0].data.error, /ne répond pas/);
  } finally {
    await world.stop();
  }
});

test('no BMU at start-up, or no address: the status says why', async () => {
  const world = await createWorld({
    system: null,
    config: () => ({ host: '127.0.0.1', port: 1 }),
  });
  try {
    assert.equal(world.fake.connectionStatus.connected, false);
    assert.match(
      world.fake.connectionStatus.message.en,
      /^No answer from the BMU: connection refused/,
    );
    assert.deepEqual(world.fake.discoveredDevices, []);
  } finally {
    await world.stop();
  }
  const empty = await createWorld({ system: null });
  try {
    assert.equal(
      empty.fake.connectionStatus.message.en,
      'Enter the IP address of the BMU, then save.',
    );
  } finally {
    await empty.stop();
  }
});

test('a device added later gets all its values at once', async () => {
  const world = await createWorld({ system: twoTowersHvs(), createAll: false });
  try {
    assert.deepEqual(world.fake.states, [], 'nothing published for devices not added');
    const reads = world.bmu.log.length;
    await world.createDevices([world.device(2)]);
    assert.equal(world.state('soc', 2), 79.5);
    assert.equal(world.bmu.log.length, reads, 'from the last reading, without a new read');
    assert.ok(world.fake.widgetRefreshes.length > 0);
    await world.createDevices([world.device(0)]);
    assert.equal(world.state('soc', 0), 82);
  } finally {
    await world.stop();
  }
});

test('turning the details off updates the discovered devices', async () => {
  const world = await createWorld({ system: twoTowersHvs() });
  try {
    assert.equal(world.fake.discoveredDevices.length, 3);
    await world.fake.configUpdated({ ...world.fake.config, cell_details: false });
    assert.equal(world.fake.discoveredDevices.length, 1);
    await world.fake.configUpdated({ ...world.fake.config, language: 'de', cell_details: true });
    assert.equal(world.fake.discoveredDevices.length, 3);
    assert.equal(world.fake.discoveredDevices[1].name, 'BYD Battery-Box HVS 20.5 – Turm 1');
  } finally {
    await world.stop();
  }
});

test('the container reads by itself, without the core calling onPoll', async (t) => {
  const world = await createWorld({ system: capturedHvs(), timers: true, createAll: true });
  try {
    t.mock.method(world.hub, 'intervalMs', () => 40);
    world.app.poller.stop();
    await world.app.poller.restart();
    const reads = () => world.bmu.log.filter((entry) => entry === 'status').length;
    const start = reads();
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.ok(reads() >= start + 2, `${reads() - start} timer read(s)`);
    assert.equal(world.bmu.maxActive, 1, 'never two connections at once');
  } finally {
    await world.stop();
  }
});

test('simultaneous requests share one read', async () => {
  const world = await createWorld({ system: capturedHvs() });
  try {
    const before = world.bmu.connections;
    await Promise.all([
      world.hub.refresh(),
      world.hub.refresh(),
      world.fake.action('test_connection', {}),
    ]);
    assert.equal(world.bmu.connections, before + 1);
  } finally {
    await world.stop();
  }
});

test('calm logs: a normal read writes nothing at info level', async (t) => {
  const world = await createWorld({ system: twoTowersHvs() });
  try {
    const lines = await captureLogs(t, () => world.app.poller.cycle({ force: true }));
    assert.deepEqual(lines, []);
  } finally {
    await world.stop();
  }
});

test('a failure that repeats is logged once, and its end once', async (t) => {
  const world = await createWorld({ system: capturedHvs() });
  try {
    world.bmu.faults.info = 'exception';
    const failing = await captureLogs(t, async () => {
      for (let i = 0; i < 4; i += 1) {
        await world.app.poller.cycle({ force: true });
      }
    });
    assert.equal(failing.length, 1, failing.join('\n'));
    delete world.bmu.faults.info;
    const back = await captureLogs(t, () => world.app.poller.cycle({ force: true }));
    assert.equal(back.length, 1, back.join('\n'));
    assert.ok(![...failing, ...back].some((line) => line.includes(world.bmu.host)));
  } finally {
    await world.stop();
  }
});

test('a failed tower measurement keeps the values read, and is tried again later', async () => {
  let clock = 1_000_000;
  const system = twoTowersHvs();
  const world = await createWorld({
    system,
    faults: { startMeasure: 'exception' },
    now: () => clock,
  });
  try {
    assert.equal(world.fake.connectionStatus.connected, true);
    assert.equal(world.state('soc'), 82, 'the battery values are there');
    const measures = () => world.bmu.log.filter((entry) => entry === 'startMeasure(1)').length;
    await world.app.poller.cycle({ force: true });
    assert.equal(measures(), 1, 'not again at once');
    delete world.bmu.faults.startMeasure;
    clock += DETAILS_RETRY_MS;
    await world.app.poller.cycle({ force: true });
    assert.equal(measures(), 2);
    assert.equal(world.state('soc', 1), 81.5);
  } finally {
    await world.stop();
  }
});

test('a BMU busy at start-up is not "back" when it first answers', async () => {
  const world = await createWorld({ system: capturedHvs(), faults: { info: 'close' } });
  try {
    await world.createDevices();
    delete world.bmu.faults.info;
    await world.app.poller.cycle({ force: true });
    assert.equal(world.fake.connectionStatus.connected, true);
    assert.deepEqual(world.fake.sceneEvents, []);
  } finally {
    await world.stop();
  }
});

test('an index that stays lower three reads in a row is a counter reset: accepted', async () => {
  const world = await createWorld({
    system: capturedHvs(),
    config: () => ({ cell_details: false }),
  });
  try {
    world.bmu.system.status = statusFrame({ chargedKwh: 12.5, dischargedKwh: 499.6 });
    for (let i = 0; i < 2; i += 1) {
      await world.app.poller.cycle({ force: true });
      assert.equal(world.state('charge_index'), 589.1);
    }
    await world.app.poller.cycle({ force: true });
    assert.equal(world.state('charge_index'), 12.5);
  } finally {
    await world.stop();
  }
});

test('details turned off then on: the towers measure at the next read', async () => {
  const world = await createWorld({ system: twoTowersHvs() });
  try {
    const measures = () => world.bmu.log.filter((entry) => entry === 'startMeasure(1)').length;
    await world.fake.configUpdated({ ...world.fake.config, cell_details: false });
    await world.fake.configUpdated({ ...world.fake.config, cell_details: true });
    assert.equal(measures(), 2);
  } finally {
    await world.stop();
  }
});
