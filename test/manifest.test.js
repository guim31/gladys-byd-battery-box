// -----------------------------------------------------------------------------
// Consistency checks between `gladys-assistant-integration.json` and the code.
// The manifest is validated by the store indexer, but nothing there can know
// which handlers the code actually registers — these tests keep both in sync.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { ACTION_KEYS, SCENE_ACTIONS } from '../src/actions.js';
import { registerHandlers } from '../src/app.js';
import { DEFAULT_CONFIG, POLL_INTERVALS } from '../src/config.js';
import { TRIGGERS } from '../src/hub.js';
import { LANGUAGES } from '../src/i18n.js';
import { WIDGET_KEY } from '../src/widgets.js';

process.env.LOG_LEVEL ??= 'silent';

const manifest = JSON.parse(
  await readFile(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
);
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

// Every list of form fields the manifest can declare (same field grammar).
const allFields = [
  ...(manifest.config_schema ?? []),
  ...[
    ...(manifest.actions ?? []),
    ...(manifest.scene_triggers ?? []),
    ...(manifest.scene_actions ?? []),
  ].flatMap((item) => item.fields ?? []),
  ...(manifest.widgets ?? []).flatMap((widget) => widget.settings ?? []),
];

// The handlers the integration actually registers on the SDK.
const registered = createFakeGladys();
const app = registerHandlers(registered, { timers: false });
app.stop();
const handlerKeys = (prefix) =>
  Object.keys(registered.handlers)
    .filter((key) => key.startsWith(prefix))
    .map((key) => key.slice(prefix.length));

const keysOf = (list) => (list ?? []).map((entry) => entry.key);
const field = (key) => manifest.config_schema.find((entry) => entry.key === key);

function minGladysVersion() {
  const match = manifest.gladys_version.match(/>=\s*(\d+)\.(\d+)\.(\d+)/);
  assert.ok(match, 'gladys_version must declare a minimum version');
  return match.slice(1).map(Number);
}

test('the identity of the integration', () => {
  assert.equal(manifest.name, 'BYD Battery-Box');
  assert.equal(manifest.type, 'device');
  assert.deepEqual(manifest.transports, ['local']);
  assert.deepEqual(manifest.categories, ['energy']);
  assert.equal(manifest.docker_image, `ghcr.io/guim31/gladys-byd-battery-box:${manifest.version}`);
  assert.equal(
    manifest.cover_image,
    'https://raw.githubusercontent.com/guim31/gladys-byd-battery-box/main/cover.png',
  );
});

test('the manifest version is the package version, and the image is tagged with it', () => {
  assert.equal(manifest.version, pkg.version, 'manifest version must match package.json');
  assert.ok(manifest.docker_image.endsWith(`:${manifest.version}`));
});

test('Gladys 5.2.0 at least: the battery-storage features appeared in 5.2.0', () => {
  assert.deepEqual(minGladysVersion(), [5, 2, 0]);
  // No widget button opens a form, no manifest field of 5.3 (countries, keywords).
  assert.ok(!JSON.stringify(manifest.widgets).includes('"fields"'));
  assert.equal(manifest.countries, undefined);
  assert.equal(manifest.keywords, undefined);
});

test('every action of the manifest has a handler, and vice versa', () => {
  assert.deepEqual(keysOf(manifest.actions), Object.values(ACTION_KEYS));
  assert.deepEqual(handlerKeys('action:'), Object.values(ACTION_KEYS));
});

test('every widget has its handler, and vice versa', () => {
  assert.deepEqual(keysOf(manifest.widgets), [WIDGET_KEY]);
  assert.deepEqual(handlerKeys('widget:'), [WIDGET_KEY]);
  // No button: no widget action handler.
  assert.deepEqual(handlerKeys('widgetAction:'), []);
});

test('the scene triggers the code fires are the declared ones', () => {
  assert.deepEqual(keysOf(manifest.scene_triggers).sort(), Object.values(TRIGGERS).sort());
  for (const trigger of manifest.scene_triggers) {
    // The filter field matches the `device` key of the event data.
    assert.deepEqual(keysOf(trigger.fields), ['device']);
    assert.ok(keysOf(trigger.variables).includes('device_name'));
  }
});

test('every scene action has a handler, and its outputs are what the handler returns', () => {
  assert.deepEqual(keysOf(manifest.scene_actions), Object.keys(SCENE_ACTIONS));
  assert.deepEqual(handlerKeys('sceneAction:'), Object.keys(SCENE_ACTIONS));
  const outputs = keysOf(manifest.scene_actions[0].outputs);
  assert.deepEqual(outputs, [
    'soc',
    'soh',
    'power',
    'temperature_max',
    'cell_voltage_spread',
    'errors',
  ]);
});

test('config_schema defaults stay consistent with DEFAULT_CONFIG', () => {
  for (const entry of manifest.config_schema) {
    if (entry.default !== undefined) {
      assert.equal(DEFAULT_CONFIG[entry.key], entry.default, `DEFAULT_CONFIG.${entry.key}`);
    }
  }
  for (const key of Object.keys(DEFAULT_CONFIG)) {
    assert.ok(field(key), `DEFAULT_CONFIG.${key} is not in the manifest`);
  }
});

test('the select options are the values the code knows', () => {
  const values = (key) => field(key).options.map((option) => option.value);
  assert.deepEqual(values('language'), LANGUAGES);
  assert.deepEqual(values('poll_interval'), POLL_INTERVALS);
  assert.equal(field('language').default, 'fr');
});

test('number fields: integer bounds and defaults (the form renders them without a step)', () => {
  for (const entry of allFields.filter((candidate) => candidate.type === 'number')) {
    for (const key of ['min', 'max', 'default']) {
      if (entry[key] !== undefined) {
        assert.ok(Number.isInteger(entry[key]), `${entry.key}.${key}`);
      }
    }
  }
});

test('nothing secret is asked, and no action field relies on a default', () => {
  assert.ok(!allFields.some((entry) => entry.type === 'secret'));
  for (const action of [...manifest.actions, ...manifest.scene_actions]) {
    for (const entry of action.fields ?? []) {
      assert.ok(entry.default === undefined || !entry.required, `${action.key}.${entry.key}`);
    }
  }
});

test('the catalog description holds 10 to 100 characters in every language', () => {
  for (const [lang, text] of Object.entries(manifest.description)) {
    assert.ok(text.length >= 10 && text.length <= 100, `description.${lang}: ${text.length}`);
  }
});

test('every placeholder is a multi-language object', () => {
  for (const entry of allFields.filter((candidate) => candidate.placeholder !== undefined)) {
    assert.equal(typeof entry.placeholder, 'object', entry.key);
    assert.ok(entry.placeholder.en, entry.key);
  }
});
