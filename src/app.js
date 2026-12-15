// -----------------------------------------------------------------------------
// Registers every SDK handler on a GladysIntegration (or the SDK's fake
// Gladys) and returns the pieces, so index.js stays a few lines and the tests
// drive the very same wiring.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { ACTION_KEYS, SCENE_ACTIONS, testConnection } from './actions.js';
import { normalizeConfig } from './config.js';
import { BydHub } from './hub.js';
import { createPoller } from './poller.js';
import { WIDGET_KEY, batteryContent } from './widgets.js';

const logger = createLogger({ name: 'byd-app' });

/**
 * @param {object} gladys GladysIntegration instance
 * @param {object} [options] test seams: createSocket, timing, timers, now
 */
export function registerHandlers(gladys, options = {}) {
  const refreshWidget = () => gladys.requestWidgetRefresh(WIDGET_KEY);
  const hub = new BydHub({
    gladys,
    now: options.now,
    createSocket: options.createSocket,
    timing: options.timing,
    // The direction, the errors or the link changed.
    onChange: refreshWidget,
  });
  const poller = createPoller({ gladys, hub, timers: options.timers ?? true, now: options.now });

  // Resolved once the first configuration is applied: an event arriving
  // during the first read waits for it instead of finding no device.
  let resolveReady;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });
  const whenReady =
    (fn) =>
    async (...args) => {
      await ready;
      return fn(...args);
    };

  gladys.on('connected', async () => {
    try {
      poller.stop();
      await hub.configure(normalizeConfig(await gladys.getConfig()));
      await poller.restart();
      refreshWidget();
    } catch (err) {
      logger.error('Initialization failed', err);
    } finally {
      resolveReady();
    }
  });

  gladys.on('disconnected', () => {
    poller.stop();
  });

  gladys.onConfigUpdated(
    whenReady(async (newConfig) => {
      logger.info('Configuration updated');
      poller.stop();
      await hub.configure(normalizeConfig(newConfig));
      await poller.restart();
      refreshWidget();
    }),
  );

  gladys.onScanRequest(whenReady(() => poller.cycle({ force: true })));

  gladys.onPoll(whenReady((device) => poller.pollFromCore(device)));

  // A device just added (or updated): its values are sent again, the widgets re-pull.
  const added = whenReady(async (device) => {
    if (await hub.deviceAdded(device)) {
      refreshWidget();
    }
  });
  gladys.onDeviceCreated(added);
  gladys.onDeviceUpdated(added);
  gladys.onDeviceDeleted(() => refreshWidget());

  gladys.onAction(
    ACTION_KEYS.TEST_CONNECTION,
    whenReady(() => testConnection(hub)),
  );

  for (const [key, handler] of Object.entries(SCENE_ACTIONS)) {
    gladys.onSceneAction(
      key,
      whenReady(() => handler(hub)),
    );
  }

  gladys.onWidgetGet(
    WIDGET_KEY,
    whenReady(async (request) => batteryContent(hub, request)),
  );

  return {
    hub,
    poller,
    ready,
    stop() {
      poller.stop();
    },
  };
}
