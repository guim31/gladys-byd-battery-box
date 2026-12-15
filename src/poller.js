// -----------------------------------------------------------------------------
// The container's own reading timer.
//
// The devices are published with `should_poll: false`: the BMU serves one
// client at a time and stalls when asked too fast, so the container alone
// decides when to read it, at the configured pace (30 s to 10 min). Gladys
// 5.2.0 also never polls a device created without `should_poll`, whatever the
// version that follows (GladysAssistant/Gladys#3198): a timer of our own is
// the reliable path anyway. The core's onPoll, should it come, only reads when
// the timer has not just done it.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';

const logger = createLogger({ name: 'byd-poller' });

/**
 * @param {object} options
 * @param {object} options.gladys
 * @param {import('./hub.js').BydHub} options.hub
 * @param {boolean} [options.timers] run the periodic timer (tests may turn it off)
 * @param {() => number} [options.now]
 */
export function createPoller({ gladys, hub, timers = true, now = () => Date.now() }) {
  let timer = null;
  let stopped = true;
  let lastCycleAt;

  async function cycle({ force = false, minGap = 0.5 } = {}) {
    if (!hub.client) {
      return;
    }
    if (gladys.connected === false) {
      logger.debug('Gladys unreachable: read skipped');
      return;
    }
    if (!force && lastCycleAt !== undefined && now() - lastCycleAt < hub.intervalMs() * minGap) {
      logger.debug(`Read ${now() - lastCycleAt} ms ago, skipped`);
      return;
    }
    lastCycleAt = now();
    // A failure is logged and reported by the hub.
    await hub.refresh().catch(() => {});
  }

  function schedule() {
    clearTimeout(timer);
    timer = null;
    if (!timers || stopped) {
      return;
    }
    timer = setTimeout(async () => {
      timer = null;
      try {
        await cycle();
      } finally {
        schedule();
      }
    }, hub.intervalMs());
  }

  return {
    cycle,

    /** (Re)start: a new configuration, a (re)connection. Reads now. */
    async restart() {
      stopped = false;
      lastCycleAt = undefined;
      schedule();
      await cycle({ force: true });
    },

    /** The core's onPoll (fallback): reads unless the timer just did. */
    async pollFromCore(device) {
      if (hub.runtimeOf(device.external_id)) {
        await cycle({ minGap: 0.9 });
      }
    },

    stop() {
      stopped = true;
      clearTimeout(timer);
      timer = null;
    },
  };
}
