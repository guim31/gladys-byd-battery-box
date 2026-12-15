// -----------------------------------------------------------------------------
// The "BYD battery" dashboard widget: the charge as a gauge and the live power
// and temperature tiles (they follow the published states), plus what a
// device box cannot say in one line: which way the battery goes, the errors,
// the cell spread, whether the BMU answers.
//
// Settings: the device (the battery, or a tower when there are several;
// empty: the battery), and a switch to hide each optional block (temperature
// tile, cell row). Budget of the core: 8 components at most; here 4 tiles and
// 1 status at most, no button (the integration commands nothing).
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { LANGUAGES, formatNumber, pick } from './i18n.js';
import { bitList } from './model.js';
import { ERROR_BITS, NONE } from './messages.js';

export const WIDGET_KEY = 'battery';

export const TEXT = {
  notReady: {
    en: 'No data yet: save the address of the BMU, then add the battery from the Discovery tab.',
    fr: 'Pas encore de données : enregistrez l’adresse de la BMU, puis ajoutez la batterie depuis l’onglet Découverte.',
    de: 'Noch keine Daten: Speichere die Adresse der BMU und füge die Batterie im Tab „Entdecken“ hinzu.',
    es: 'Aún no hay datos: guarde la dirección de la BMU y añada la batería desde la pestaña Descubrimiento.',
  },
  charge: { en: 'Charge', fr: 'Charge', de: 'Ladung', es: 'Carga' },
  charging: { en: 'Charging', fr: 'En charge', de: 'Lädt', es: 'Cargando' },
  discharging: { en: 'Discharging', fr: 'En décharge', de: 'Entlädt', es: 'Descargando' },
  current: { en: 'Current', fr: 'Courant', de: 'Strom', es: 'Corriente' },
  temperature: {
    en: 'Max temperature',
    fr: 'Température max',
    de: 'Max. Temperatur',
    es: 'Temperatura máx.',
  },
  battery: { en: 'Battery', fr: 'Batterie', de: 'Batterie', es: 'Batería' },
  idle: { en: 'Idle', fr: 'Au repos', de: 'Ruht', es: 'En reposo' },
  errors: { en: 'Errors', fr: 'Erreurs', de: 'Fehler', es: 'Errores' },
  warnings: { en: 'BMS warnings', fr: 'Alertes BMS', de: 'BMS-Warnungen', es: 'Avisos BMS' },
  cells: {
    en: 'Cell spread',
    fr: 'Écart des cellules',
    de: 'Zellspannungsdifferenz',
    es: 'Diferencia de celdas',
  },
  link: { en: 'BMU', fr: 'BMU', de: 'BMU', es: 'BMU' },
  silent: { en: 'Not answering', fr: 'Ne répond pas', de: 'Antwortet nicht', es: 'No responde' },
};

/** Watts as the language writes them: "1,2 kW", "850 W". */
function watts(value, lang) {
  return Math.abs(value) >= 1000
    ? `${formatNumber(value / 1000, lang, 1)} kW`
    : `${formatNumber(value, lang, 0)} W`;
}

/**
 * The content of the widget.
 * @param {import('./hub.js').BydHub} hub
 * @param {{ settings?: object, language?: string }} request
 */
export function batteryContent(hub, { settings = {}, language = 'en' } = {}) {
  const lang = LANGUAGES.includes(language) ? language : 'en';
  const runtime = (settings.device && hub.runtimeOf(settings.device)) || hub.battery();
  const created = runtime && hub.createdDevice(runtime);
  if (!created || !hub.reading) {
    return {
      ttl_seconds: 300,
      components: [{ type: 'text', variant: 'body', text: TEXT.notReady }],
    };
  }
  const showTemperature = settings.show_temperature !== false;
  const showCells = settings.show_cells !== false;
  const known = new Set((created.features ?? []).map((feature) => feature.external_id));
  const usable = (key) =>
    runtime.features.some((feature) => feature.key === key) &&
    (known.size === 0 || known.has(runtime.ids.feature(key)));
  const tile = (type, key, label) =>
    usable(key) ? [{ type, label, device_feature: runtime.ids.feature(key) }] : [];

  const components = [...tile('gauge', 'soc', TEXT.charge)];
  if (runtime.kind === 'battery') {
    components.push(
      ...tile('value', 'charge_power', TEXT.charging),
      ...tile('value', 'discharge_power', TEXT.discharging),
    );
  } else {
    components.push(...tile('value', 'current', TEXT.current));
  }
  if (showTemperature) {
    components.push(...tile('value', 'temperature_max', TEXT.temperature));
  }

  const values = hub.valuesOf(runtime);
  const items = [];
  if (runtime.kind === 'battery') {
    const power = hub.reading.status.power;
    items.push({
      label: TEXT.battery,
      value:
        power > 0
          ? `${pick(TEXT.charging, lang)}, ${watts(power, lang)}`
          : power < 0
            ? `${pick(TEXT.discharging, lang)}, ${watts(-power, lang)}`
            : pick(TEXT.idle, lang),
      color:
        power > 0 ? WIDGET_COLORS.SUCCESS : power < 0 ? WIDGET_COLORS.INFO : WIDGET_COLORS.NEUTRAL,
    });
    const bits = hub.reading.status.errorBits;
    items.push({
      label: TEXT.errors,
      value: truncate(bits ? bitList(bits, ERROR_BITS, lang) : pick(NONE, lang), 40),
      color: bits ? WIDGET_COLORS.DANGER : WIDGET_COLORS.SUCCESS,
    });
  }
  const warning = values.get('bms_warning');
  if (warning !== undefined) {
    items.push({
      label: TEXT.warnings,
      value: truncate(values.get('bms_warnings').text, 40),
      color: warning ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS,
    });
  }
  const spread = values.get('cell_voltage_spread');
  if (showCells && spread !== undefined) {
    items.push({ label: TEXT.cells, value: `${formatNumber(spread, lang, 0)} mV` });
  }
  if (hub.status.reachable === false) {
    items.push({ label: TEXT.link, value: pick(TEXT.silent, lang), color: WIDGET_COLORS.DANGER });
  }
  if (items.length > 0) {
    components.push({ type: 'status', items });
  }
  return { ttl_seconds: 60, components };
}

function truncate(text, max) {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
