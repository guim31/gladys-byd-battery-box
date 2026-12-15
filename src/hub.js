// -----------------------------------------------------------------------------
// The integration state: the configuration, the last reading of the BMU, the
// devices it makes, what was published, the triggers.
//
// One read at a time, whoever asks (the timer, a device just added, the "Test
// the connection" button, a scene): `refresh()` shares the read in flight.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { DETAILED_TYPES, nominalKwh } from './byd/decode.js';
import { createBmuClient } from './byd/client.js';
import { MAX_TOWERS } from './byd/frames.js';
import { pollIntervalMs, readTarget } from './config.js';
import { joinLines, localize, pick } from './i18n.js';
import { createIssueLog } from './issues.js';
import { batteryFeatures, bitList, towerFeatures } from './model.js';
import { DEVICE_TEXT, ERROR_BITS, NAMES, STATUS, bmuErrorText } from './messages.js';

const logger = createLogger({ name: 'byd-hub' });

export const TRIGGERS = {
  ERROR: 'battery_error',
  UNREACHABLE: 'bmu_unreachable',
  REACHABLE: 'bmu_reachable',
};

/** The towers measure their cells at most this often (a write and a pause of a few seconds each). */
export const DETAILS_PERIOD_MS = 10 * 60 * 1000;
/** Failures in a row before the BMU is said unreachable (one failure is often another client). */
export const UNREACHABLE_AFTER = 2;
/** A failed tower measurement is tried again after this long. */
export const DETAILS_RETRY_MS = 2 * 60 * 1000;
/** A cumulative index lower than the last one is accepted when it stays so this many reads in a row (a counter reset). */
const INDEX_DROP_READS = 3;
/** An unchanged value is sent again after this long (Gladys says "no recent value" after 48 h). */
const HEARTBEAT_MS = 6 * 60 * 60 * 1000;

const roundTo = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits;

export class BydHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake Gladys)
   * @param {() => number} [options.now]
   * @param {Function} [options.createSocket] test seam
   * @param {object} [options.timing] test seam (src/byd/client.js DEFAULT_TIMING)
   * @param {() => void} [options.onChange] something a widget shows changed
   */
  constructor({ gladys, now = () => Date.now(), createSocket, timing, onChange = () => {} }) {
    this.gladys = gladys;
    this.now = now;
    this.createSocket = createSocket;
    this.timing = timing;
    this.onChange = onChange;
    this.issues = createIssueLog(logger);
    this.config = null;
    this.client = null;
    this.reset();
  }

  reset() {
    this.reading = null;
    this.towersAt = undefined;
    this.detailsRetryAt = undefined;
    this.everReachable = false;
    this.indexDrops = new Map();
    this.runtimes = [];
    this.lastDevices = null;
    this.lastIndex = new Map();
    this.errorBits = undefined;
    this.status = { reachable: null, failures: 0, error: null };
    this.configError = null;
    this.lastStatus = null;
    this.inFlight = null;
  }

  get lang() {
    return this.config?.language ?? 'fr';
  }

  /** A new configuration: a new BMU, maybe. */
  async configure(config) {
    const previous = this.client && `${this.client.host}:${this.client.port}`;
    if (this.config && Boolean(this.config.cell_details) !== Boolean(config.cell_details)) {
      // Details turned on again: measure at the next read, not 10 minutes later.
      this.towersAt = undefined;
      this.detailsRetryAt = undefined;
    }
    this.config = config;
    const { target, error } = readTarget(config);
    this.configError = error;
    if (!target) {
      this.client = null;
      this.reset();
      this.configError = error;
    } else if (previous !== `${target.host}:${target.port}`) {
      this.reset();
      this.client = createBmuClient({
        ...target,
        timing: this.timing,
        createSocket: this.createSocket,
      });
    }
    // The names follow the language, the details setting changes the devices.
    this.buildRuntimes();
    if (this.reading) {
      await this.publishDevices();
    }
    await this.reportStatus();
  }

  /** Delay between two reads. */
  intervalMs() {
    return pollIntervalMs(this.config ?? { poll_interval: '60' });
  }

  // --- Reading ----------------------------------------------------------------------

  /**
   * Read the BMU now (or join the read in flight), publish what changed.
   * @param {{ details?: boolean }} [options] details: measure the towers now
   * @returns {Promise<object>} the reading; throws the BmuError of a failed read
   */
  refresh({ details = false } = {}) {
    if (!this.inFlight) {
      const read = this.read({ details }).finally(() => {
        // Only this read: a new configuration may have started another one.
        if (this.inFlight === read) {
          this.inFlight = null;
        }
      });
      this.inFlight = read;
    }
    return this.inFlight;
  }

  detailsDue() {
    return (
      Boolean(this.config?.cell_details) &&
      (this.detailsRetryAt === undefined || this.now() >= this.detailsRetryAt) &&
      (this.towersAt === undefined || this.now() - this.towersAt >= DETAILS_PERIOD_MS)
    );
  }

  async read({ details }) {
    const client = this.client;
    if (!client) {
      throw new Error('not configured');
    }
    // Even when asked (a tower device just added), a failed measurement waits for its retry.
    const retryOk = this.detailsRetryAt === undefined || this.now() >= this.detailsRetryAt;
    const withDetails =
      Boolean(this.config?.cell_details) && retryOk && (details || this.detailsDue());
    let reading;
    try {
      reading = await client.read({ details: withDetails });
    } catch (err) {
      if (client === this.client) {
        this.markFailure(err);
        await this.reportStatus();
      }
      throw err;
    }
    if (client !== this.client) {
      return reading; // the configuration changed meanwhile
    }
    if (reading.towers) {
      this.towersAt = this.now();
      this.detailsRetryAt = undefined;
      this.issues.ok('details', 'The towers measure their cells again');
    } else if (reading.detailsError) {
      this.detailsRetryAt = this.now() + DETAILS_RETRY_MS;
      this.issues.fail('details', `Measuring the towers failed: ${reading.detailsError.message}`);
    }
    if (!reading.towers && this.reading?.towers && this.config.cell_details) {
      // Between two measurements, the towers keep their last values.
      reading.towers = this.reading.towers;
    }
    if (this.reading && this.reading.info.serial !== reading.info.serial) {
      // Another BMU at the same address: start over.
      this.lastIndex.clear();
      this.errorBits = undefined;
    }
    this.reading = reading;
    this.buildRuntimes();
    await this.publishDevices();
    this.markSuccess();
    this.checkErrors();
    await this.publishStates();
    await this.reportStatus();
    return reading;
  }

  // --- Devices ----------------------------------------------------------------------

  /** The model name, e.g. "BYD Battery-Box HVS 10.2". */
  modelName() {
    const r = this.reading;
    if (!r) {
      return 'BYD Battery-Box';
    }
    const kwh = nominalKwh(r.info, r.type);
    const line = r.type.line ?? '';
    return `BYD Battery-Box ${line}${kwh ? ` ${kwh.toFixed(1)}` : ''}`.trim();
  }

  buildRuntimes() {
    const r = this.reading;
    if (!r || !r.info.serial) {
      this.runtimes = [];
      return;
    }
    const detailed = Boolean(this.config?.cell_details) && DETAILED_TYPES.includes(r.type.line);
    const towers = Math.min(r.info.towers, MAX_TOWERS);
    this.runtimes = [
      {
        kind: 'battery',
        ids: this.gladys.externalIds('battery', r.info.serial),
        features: batteryFeatures({
          capacityKwh: nominalKwh(r.info, r.type),
          singleTowerDetails: detailed && towers === 1,
        }),
      },
    ];
    if (detailed && towers > 1) {
      for (let n = 1; n <= towers; n += 1) {
        this.runtimes.push({
          kind: 'tower',
          tower: n,
          ids: this.gladys.externalIds('tower', `${r.info.serial}-${n}`),
          features: towerFeatures(n),
        });
      }
    }
  }

  battery() {
    return this.runtimes.find((runtime) => runtime.kind === 'battery');
  }

  buildDevice(runtime) {
    const r = this.reading;
    const lang = this.lang;
    const model = this.modelName();
    const params = [
      { name: 'SERIAL', value: r.info.serial },
      { name: 'BMU_FIRMWARE', value: r.info.bmuFirmware },
      { name: 'BMS_FIRMWARE', value: r.info.bmsFirmware },
      { name: 'TOWERS', value: String(r.info.towers) },
      { name: 'MODULES_PER_TOWER', value: String(r.info.modulesPerTower) },
    ];
    if (r.type.inverter) {
      params.push({ name: 'INVERTER', value: r.type.inverter });
    }
    if (r.info.gridMode) {
      params.push({ name: 'GRID_MODE', value: r.info.gridMode });
    }
    return {
      name: runtime.kind === 'tower' ? pick(DEVICE_TEXT.tower, lang)(model, runtime.tower) : model,
      external_id: runtime.ids.device,
      model,
      // Read by the container's own timer (src/poller.js), at the configured
      // pace: the core must not poll a BMU that serves one client at a time.
      should_poll: false,
      params:
        runtime.kind === 'tower'
          ? [...params, { name: 'TOWER', value: String(runtime.tower) }]
          : params,
      features: runtime.features.map((feature) => {
        const published = {
          name: NAMES[lang]?.[feature.key] ?? NAMES.en[feature.key],
          external_id: runtime.ids.feature(feature.key),
          category: feature.category,
          type: feature.type,
          min: feature.min,
          max: feature.max,
          read_only: true,
          has_feedback: false,
          keep_history: true,
        };
        if (feature.unit) {
          published.unit = feature.unit;
        }
        return published;
      }),
    };
  }

  buildDevices() {
    return this.runtimes.map((runtime) => this.buildDevice(runtime));
  }

  /** Publish the discovered devices when they changed. */
  async publishDevices() {
    const devices = this.buildDevices();
    const signature = JSON.stringify(devices);
    if (signature === this.lastDevices) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.lastDevices = signature;
      this.issues.ok('discovery', 'Gladys accepts the discovered devices again');
    } catch (err) {
      this.issues.fail('discovery', `Publishing the discovered devices failed: ${err.message}`);
    }
  }

  /** The runtime of a Gladys device, by its external id. */
  runtimeOf(externalId) {
    return this.runtimes.find((runtime) => runtime.ids.device === externalId);
  }

  /** The Gladys device of a runtime, when the user added it. */
  createdDevice(runtime) {
    return (this.gladys.devices ?? []).find((device) => device.external_id === runtime?.ids.device);
  }

  // --- States -----------------------------------------------------------------------

  /** The value of every feature of a runtime, from the last reading. */
  valuesOf(runtime) {
    const values = new Map();
    if (!this.reading) {
      return values;
    }
    for (const feature of runtime.features) {
      try {
        values.set(feature.key, feature.value(this.reading, this.lang));
      } catch (err) {
        logger.debug(`${feature.key}: cannot compute (${err.message})`);
      }
    }
    return values;
  }

  /** Publish the changed states of the devices the user added. */
  async publishStates() {
    const states = [];
    for (const runtime of this.runtimes) {
      const created = this.createdDevice(runtime);
      if (!created) {
        continue;
      }
      // Only the features the device was created with: the core drops the others.
      const known = new Set((created.features ?? []).map((feature) => feature.external_id));
      const values = this.valuesOf(runtime);
      for (const feature of runtime.features) {
        const value = values.get(feature.key);
        const externalId = runtime.ids.feature(feature.key);
        if (value === undefined || value === null || (known.size > 0 && !known.has(externalId))) {
          continue;
        }
        if (typeof value === 'object') {
          states.push({ device_feature_external_id: externalId, text: value.text });
          continue;
        }
        if (!Number.isFinite(value)) {
          continue;
        }
        if (feature.index && !this.acceptIndex(externalId, value)) {
          continue;
        }
        states.push({
          device_feature_external_id: externalId,
          state: roundTo(value, feature.precision ?? 0),
        });
      }
    }
    if (states.length === 0) {
      return;
    }
    try {
      const { count } = await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
      logger.debug(`${count} state(s) published`);
      this.issues.ok('publish', 'Gladys accepts the states again');
    } catch (err) {
      this.issues.fail('publish', `Publishing the states failed: ${err.message}`);
    }
  }

  /** An index that reads 0 or goes down is a reading glitch: not published. */
  acceptIndex(externalId, value) {
    const previous = this.lastIndex.get(externalId);
    if (value <= 0) {
      return false;
    }
    if (previous !== undefined && value < previous) {
      // A glitch passes; a drop that lasts is a counter reset (or a too high glitch before).
      const drops = (this.indexDrops.get(externalId) ?? 0) + 1;
      this.indexDrops.set(externalId, drops);
      if (drops < INDEX_DROP_READS) {
        logger.debug(`${externalId}: ${value} kWh ignored (last ${previous})`);
        return false;
      }
    }
    this.indexDrops.delete(externalId);
    this.lastIndex.set(externalId, value);
    return true;
  }

  /** A device was just added (or updated) in Gladys: its values are sent again. */
  async deviceAdded(device) {
    const runtime = this.runtimeOf(device.external_id);
    if (!runtime) {
      return false;
    }
    if (runtime.kind === 'tower' && !this.reading?.towers) {
      const answered = await this.refresh({ details: true }).then(
        () => true,
        () => false,
      );
      if (answered && !this.reading?.towers) {
        // The read joined was one without the measurement.
        await this.refresh({ details: true }).catch(() => {});
      }
    }
    // The SDK forgot what it published for this device: everything goes again.
    await this.publishStates();
    return true;
  }

  // --- Errors and triggers ---------------------------------------------------------

  /** Fire `battery_error` for every error bit that was not set at the previous read. */
  checkErrors() {
    const bits = this.reading.status.errorBits;
    const previous = this.errorBits;
    this.errorBits = bits;
    if (previous === bits) {
      return;
    }
    this.onChange();
    const names = (word) => bitList(word, ERROR_BITS, 'en');
    if (previous === undefined) {
      // First read: what is already there is not news (a restart).
      if (bits) {
        logger.warn(`The BMU reports: ${names(bits)}`);
      }
      return;
    }
    const raised = bits & ~previous;
    if (bits === 0) {
      logger.info('The BMU reports no error any more');
    }
    if (!raised) {
      return;
    }
    logger.warn(`The BMU reports: ${names(raised)}`);
    const battery = this.createdDevice(this.battery());
    if (battery) {
      this.fireTrigger(TRIGGERS.ERROR, battery, {
        error: bitList(raised, ERROR_BITS, this.lang),
        errors: bitList(bits, ERROR_BITS, this.lang),
        error_code: bits,
      });
    }
  }

  markSuccess() {
    const { status } = this;
    const wasLost = status.reachable === false;
    status.failures = 0;
    status.error = null;
    this.issues.ok('read', 'The BMU answers again');
    if (status.reachable === true) {
      return;
    }
    status.reachable = true;
    this.onChange();
    // "Answers again" only for a BMU that answered before (not a busy BMU at start-up).
    if (wasLost && this.everReachable) {
      const battery = this.createdDevice(this.battery());
      if (battery) {
        this.fireTrigger(TRIGGERS.REACHABLE, battery, {});
      }
    } else if (!this.everReachable) {
      logger.info(`${this.modelName()} answers (BMU ${this.reading.info.bmuFirmware})`);
    }
    this.everReachable = true;
  }

  markFailure(err) {
    const { status } = this;
    status.failures += 1;
    status.error = bmuErrorText(err);
    this.issues.fail('read', `Reading the BMU failed: ${err.message}`);
    const declare =
      status.reachable === null ||
      (status.reachable === true && status.failures >= UNREACHABLE_AFTER);
    if (!declare) {
      return;
    }
    const wasReachable = status.reachable === true;
    status.reachable = false;
    this.onChange();
    const battery = this.createdDevice(this.battery());
    if (wasReachable && battery) {
      this.fireTrigger(TRIGGERS.UNREACHABLE, battery, { error: pick(status.error, this.lang) });
    }
  }

  fireTrigger(key, device, extra) {
    const data = { device: device.external_id, device_name: device.name ?? '', ...extra };
    for (const [name, value] of Object.entries(data)) {
      if (typeof value === 'string') {
        data[name] = value.slice(0, 1000);
      }
    }
    this.gladys.publishSceneEvent(key, data).catch((err) => {
      logger.warn(`Scene trigger ${key} refused: ${err.message}`);
    });
  }

  // --- Status -----------------------------------------------------------------------

  /** The connection status shown in the Configuration screen, sent when it changes. */
  async reportStatus() {
    let connected;
    let message;
    if (this.configError) {
      connected = false;
      message = STATUS[this.configError];
    } else if (this.status.reachable === false) {
      connected = false;
      message = localize(
        {
          en: (error) => STATUS.notAnswering.en(error.en),
          fr: (error) => STATUS.notAnswering.fr(error.fr),
          de: (error) => STATUS.notAnswering.de(error.de),
          es: (error) => STATUS.notAnswering.es(error.es),
        },
        this.status.error,
      );
    } else if (this.status.reachable === true) {
      connected = true;
      message = localize(STATUS.answering, this.modelName());
    } else {
      connected = false;
      message = STATUS.connecting;
    }
    message = joinLines([message]);
    const key = JSON.stringify([connected, message]);
    if (key === this.lastStatus) {
      return;
    }
    this.lastStatus = key;
    try {
      await this.gladys.setConnectionStatus(connected, message);
    } catch (err) {
      logger.debug(`Connection status not sent: ${err.message}`);
      this.lastStatus = null;
    }
  }
}
