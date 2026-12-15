import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, normalizeConfig, pollIntervalMs, readTarget } from '../src/config.js';

test('normalizeConfig fills the defaults and fixes the types', () => {
  assert.deepEqual(normalizeConfig({}), DEFAULT_CONFIG);
  const config = normalizeConfig({
    host: ' 192.0.2.40 ',
    port: null,
    poll_interval: 30,
    cell_details: 'false',
    language: 'it',
  });
  assert.equal(config.host, '192.0.2.40');
  assert.equal(config.port, 8080);
  assert.equal(config.poll_interval, '30');
  assert.equal(config.cell_details, false);
  assert.equal(config.language, 'fr');
  assert.equal(pollIntervalMs(config), 30_000);
  // An interval the BMU would not stand falls back to the default.
  assert.equal(normalizeConfig({ poll_interval: '5' }).poll_interval, '60');
});

test('readTarget accepts an address and a port, and says what is wrong', () => {
  assert.deepEqual(readTarget(normalizeConfig({ host: 'bmu.lan' })), {
    target: { host: 'bmu.lan', port: 8080 },
    error: null,
  });
  assert.equal(readTarget(normalizeConfig({})).error, 'notConfigured');
  for (const host of ['http://192.0.2.40', '192.0.2.40:8080', 'admin:pw@192.0.2.40']) {
    assert.equal(readTarget(normalizeConfig({ host })).error, 'badHost', host);
  }
  assert.equal(readTarget(normalizeConfig({ host: '192.0.2.40', port: 70000 })).error, 'badPort');
});
