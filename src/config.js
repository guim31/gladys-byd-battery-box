// -----------------------------------------------------------------------------
// Integration configuration. DEFAULT_CONFIG mirrors the `default` values of
// the manifest (test/manifest.test.js checks both sides).
//
// One BYD Battery-Box per integration: the address of its BMU (the box on top
// of the tower that talks to the inverter and to Be Connect), its port (8080),
// the read interval and whether the towers measure their cells.
// -----------------------------------------------------------------------------

import { DEFAULT_LANGUAGE, LANGUAGES } from './i18n.js';

/** Seconds between two reads: 30 s at least, the BMU stalls when asked too fast. */
export const POLL_INTERVALS = ['30', '60', '120', '300', '600'];

export const DEFAULT_CONFIG = {
  language: DEFAULT_LANGUAGE,
  host: '',
  port: 8080,
  poll_interval: '60',
  cell_details: true,
};

/**
 * Merge the user config with the defaults, with the right types.
 * @param {Record<string, unknown>} raw config returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const config = { ...DEFAULT_CONFIG };
  for (const [key, value] of Object.entries(raw ?? {})) {
    // An emptied field arrives as null or "": keep the default.
    if (value !== null && value !== undefined && value !== '') {
      config[key] = value;
    }
  }
  if (!LANGUAGES.includes(config.language)) {
    config.language = DEFAULT_LANGUAGE;
  }
  config.poll_interval = String(config.poll_interval);
  if (!POLL_INTERVALS.includes(config.poll_interval)) {
    config.poll_interval = DEFAULT_CONFIG.poll_interval;
  }
  config.host = String(config.host).trim();
  config.cell_details = config.cell_details === true || config.cell_details === 'true';
  return config;
}

/** Milliseconds between two reads. */
export function pollIntervalMs(config) {
  return Number(config.poll_interval) * 1000;
}

/**
 * The BMU to read, or why there is none.
 * @param {object} config normalized
 * @returns {{ target: { host: string, port: number } | null, error: string | null }}
 *   error: a key of STATUS (src/messages.js)
 */
export function readTarget(config) {
  const host = config.host;
  if (host === '') {
    return { target: null, error: 'notConfigured' };
  }
  // A host name or an IPv4 address: no scheme, no port, no credentials.
  if (!/^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/.test(host)) {
    return { target: null, error: 'badHost' };
  }
  const port = Number(config.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { target: null, error: 'badPort' };
  }
  return { target: { host, port }, error: null };
}
