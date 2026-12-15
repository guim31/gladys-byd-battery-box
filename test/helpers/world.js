// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake BMU on 127.0.0.1, and
// the integration wired on top through registerHandlers — the very wiring
// index.js uses. Timings are shortened (no 5 s measurement pause).
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { createFakeBmu } from './fakeBmu.js';

// Keep the test output readable (LOG_LEVEL is read on every log call).
// LOG_LEVEL=debug npm test shows them.
process.env.LOG_LEVEL ??= 'silent';

export const FAST = {
  connectTimeoutMs: 500,
  timeoutMs: 200,
  gapMs: 0,
  measureMs: 0,
  reconnectMs: 10,
};

/**
 * @param {object} options
 * @param {object | null} [options.system] the frames the BMU serves (null: no BMU)
 * @param {object} [options.faults]
 * @param {(bmu) => object} [options.config]
 * @param {boolean} [options.connect]
 * @param {boolean} [options.createAll] add every discovered device to Gladys
 * @param {() => number} [options.now]
 * @param {boolean} [options.timers]
 */
export async function createWorld({
  system,
  faults,
  config = () => ({}),
  connect = true,
  createAll = true,
  now,
  timers = false,
  timing = FAST,
} = {}) {
  const bmu = system ? await createFakeBmu({ system, faults }) : null;
  const gladys = createFakeGladys({
    config: {
      ...(bmu ? { host: bmu.host, port: bmu.port } : {}),
      ...config(bmu),
    },
  });
  const app = registerHandlers(gladys, { timing, timers, now });
  const world = {
    gladys,
    fake: gladys.fake,
    app,
    hub: app.hub,
    bmu,
    /** Add the discovered devices to Gladys, as the user does from the Discovery tab. */
    async createDevices(devices = gladys.fake.discoveredDevices) {
      for (const device of devices) {
        await gladys.fake.deviceCreated(device);
      }
    },
    device(index = 0) {
      return gladys.fake.discoveredDevices[index];
    },
    /** The last state published for a feature, by device index and feature key. */
    state(key, index = 0) {
      const device = world.device(index);
      const feature = device?.features.find((f) => f.external_id.endsWith(`:${key}`));
      if (!feature) {
        throw new Error(`No feature ${key} on device ${index}`);
      }
      return gladys.fake.lastState(feature.external_id);
    },
    async stop() {
      app.stop();
      await bmu?.close();
    },
  };
  if (connect) {
    await gladys.connect();
    if (createAll) {
      await world.createDevices();
    }
  }
  return world;
}

/**
 * Capture the log lines written at `level` and above while `run` runs.
 * @returns {Promise<string[]>}
 */
export async function captureLogs(t, run, level = 'info') {
  const lines = [];
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const record = (...args) => lines.push(args.map(String).join(' '));
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  try {
    await run();
  } finally {
    process.env.LOG_LEVEL = previous;
    console.log.mock.restore();
    console.error.mock.restore();
  }
  return lines;
}
