// -----------------------------------------------------------------------------
// The "BYD battery" widget: rendered exactly as sent (vocabulary and budget
// of the core, validateWidgetContent), its live tiles bound to features the
// devices really have, its optional blocks hidden by their settings.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { createWorld } from './helpers/world.js';
import { capturedHvs, statusFrame, twoTowersHvs } from './fixtures/byd.js';

async function content(world, { language = 'fr', settings = {} } = {}) {
  const ack = await world.fake.widgetGet('battery', { settings, language, units: 'metric' });
  assert.equal(ack.success, true, ack.error);
  return ack.data.content ?? ack.data;
}

function boundFeatures(world, widget) {
  const ids = new Set(
    world.fake.discoveredDevices.flatMap((device) => device.features.map((f) => f.external_id)),
  );
  for (const component of widget.components.filter((c) => c.device_feature)) {
    assert.ok(ids.has(component.device_feature), `${component.device_feature} does not exist`);
  }
}

test('the battery: gauge, power and temperature tiles, status; fits the core budget', async () => {
  const world = await createWorld({ system: capturedHvs() });
  try {
    for (const language of ['en', 'fr', 'de', 'es']) {
      const widget = await content(world, { language });
      assert.deepEqual(validateWidgetContent(widget), [], language);
      boundFeatures(world, widget);
      assert.deepEqual(
        widget.components.map((component) => component.type),
        ['gauge', 'value', 'value', 'value', 'status'],
      );
    }
    const status = (await content(world)).components.at(-1);
    assert.deepEqual(
      status.items.map((item) => item.value),
      ['En décharge, 169 W', 'Aucune', 'Aucune', '0 mV'],
    );
  } finally {
    await world.stop();
  }
});

test('the optional blocks hide; errors and a silent BMU show', async () => {
  const world = await createWorld({ system: capturedHvs(), config: () => ({ language: 'en' }) });
  try {
    const hidden = await content(world, {
      language: 'en',
      settings: { show_temperature: false, show_cells: false },
    });
    assert.deepEqual(
      hidden.components.map((component) => component.type),
      ['gauge', 'value', 'value', 'status'],
    );
    assert.ok(!hidden.components.at(-1).items.some((item) => item.value.endsWith('mV')));

    world.bmu.system.status = statusFrame({ errorBits: 1 << 13, current: 12.5 });
    await world.app.poller.cycle({ force: true });
    let items = (await content(world, { language: 'en' })).components.at(-1).items;
    assert.equal(items[0].value, 'Charging, 5.1 kW');
    assert.equal(items[1].value, 'Temperature sensor failure');
    assert.equal(items[1].color, 'danger');

    world.bmu.faults.info = 'silent';
    await world.app.poller.cycle({ force: true });
    await world.app.poller.cycle({ force: true });
    items = (await content(world, { language: 'en' })).components.at(-1).items;
    assert.deepEqual(items.at(-1), {
      label: { en: 'BMU', fr: 'BMU', de: 'BMU', es: 'BMU' },
      value: 'Not answering',
      color: 'danger',
    });
    assert.ok(world.fake.widgetRefreshes.length > 0);
  } finally {
    await world.stop();
  }
});

test('a tower chosen in the settings: its own tiles', async () => {
  const world = await createWorld({ system: twoTowersHvs() });
  try {
    const tower = world.device(2);
    const widget = await content(world, { settings: { device: tower.external_id } });
    assert.deepEqual(validateWidgetContent(widget), []);
    boundFeatures(world, widget);
    assert.ok(
      widget.components.every(
        (c) => !c.device_feature || c.device_feature.startsWith(tower.external_id),
      ),
    );
    assert.deepEqual(
      widget.components.map((component) => component.type),
      ['gauge', 'value', 'value', 'status'],
    );
  } finally {
    await world.stop();
  }
});

test('nothing added yet: a hint, valid too', async () => {
  const world = await createWorld({ system: capturedHvs(), createAll: false });
  try {
    const widget = await content(world, { language: 'de' });
    assert.deepEqual(validateWidgetContent(widget), []);
    assert.equal(widget.components[0].type, 'text');
  } finally {
    await world.stop();
  }
});
