// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface (German says "du", Spanish "usted"): connection status, errors,
// feature and device names, the error and warning bits of the BMU, the
// results of the actions. test/i18n.test.js checks them all.
// -----------------------------------------------------------------------------

/** A failure shown in red: Gladys shows what a handler throws, its message being multi-language. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/** What went wrong talking to the BMU (src/byd/errors.js). */
export const BMU_ERRORS = {
  refused: {
    en: 'connection refused: check the port (8080) and that the BMU is on',
    fr: 'connexion refusée : vérifiez le port (8080) et que la BMU est allumée',
    de: 'Verbindung abgelehnt: Prüfe den Port (8080) und ob die BMU eingeschaltet ist',
    es: 'conexión rechazada: compruebe el puerto (8080) y que la BMU esté encendida',
  },
  unreachable: {
    en: 'the BMU cannot be reached: check its IP address and the network',
    fr: 'la BMU est injoignable : vérifiez son adresse IP et le réseau',
    de: 'die BMU ist nicht erreichbar: Prüfe ihre IP-Adresse und das Netzwerk',
    es: 'no se puede acceder a la BMU: compruebe su dirección IP y la red',
  },
  closed: {
    en: 'the BMU closed the connection: it serves one client at a time, close Be Connect or any other tool reading it',
    fr: 'la BMU a fermé la connexion : elle ne sert qu’un client à la fois, fermez Be Connect ou tout autre outil qui la lit',
    de: 'die BMU hat die Verbindung geschlossen: Die BMU bedient nur einen Client gleichzeitig, schließe Be Connect oder jedes andere Tool, das sie liest',
    es: 'la BMU ha cerrado la conexión: solo atiende a un cliente a la vez, cierre Be Connect o cualquier otra herramienta que la lea',
  },
  timeout: {
    en: 'the BMU does not answer: another tool may be connected to it',
    fr: 'la BMU ne répond pas : un autre outil y est peut-être connecté',
    de: 'die BMU antwortet nicht: Vielleicht ist ein anderes Tool mit ihr verbunden',
    es: 'la BMU no responde: puede que otra herramienta esté conectada a ella',
  },
  truncated: {
    en: 'the BMU sent an incomplete answer',
    fr: 'la BMU a envoyé une réponse incomplète',
    de: 'die BMU hat eine unvollständige Antwort gesendet',
    es: 'la BMU ha enviado una respuesta incompleta',
  },
  exception: {
    en: 'the BMU is busy (another client or a firmware update): next try at the next read',
    fr: 'la BMU est occupée (autre client ou mise à jour) : nouvel essai à la prochaine lecture',
    de: 'die BMU ist beschäftigt (anderer Client oder Firmware-Update): neuer Versuch bei der nächsten Abfrage',
    es: 'la BMU está ocupada (otro cliente o una actualización): nuevo intento en la próxima lectura',
  },
  internal: {
    en: 'internal error of the integration, see its log',
    fr: 'erreur interne de l’intégration, voir son journal',
    de: 'interner Fehler der Integration, siehe ihr Log',
    es: 'error interno de la integración, consulte su registro',
  },
  badFrame: {
    en: 'the BMU sent an unexpected answer: is it a BYD Battery-Box HVS, HVM or HVL?',
    fr: 'la BMU a envoyé une réponse inattendue : est-ce bien une BYD Battery-Box HVS, HVM ou HVL ?',
    de: 'die BMU hat eine unerwartete Antwort gesendet: Ist es eine BYD Battery-Box HVS, HVM oder HVL?',
    es: 'la BMU ha enviado una respuesta inesperada: ¿es una BYD Battery-Box HVS, HVM o HVL?',
  },
};

/** The text of a failure (a BmuError, or anything else: an error of the integration itself). */
export function bmuErrorText(err) {
  return BMU_ERRORS[err?.code] ?? BMU_ERRORS.internal;
}

/** The connection status of the Configuration screen. */
export const STATUS = {
  notConfigured: {
    en: 'Enter the IP address of the BMU, then save.',
    fr: 'Saisissez l’adresse IP de la BMU, puis enregistrez.',
    de: 'Gib die IP-Adresse der BMU ein und speichere.',
    es: 'Introduzca la dirección IP de la BMU y guarde.',
  },
  badHost: {
    en: 'The address of the BMU is not valid: an IP address or a host name, without http:// or port.',
    fr: 'L’adresse de la BMU n’est pas valide : une adresse IP ou un nom d’hôte, sans http:// ni port.',
    de: 'Die Adresse der BMU ist ungültig: eine IP-Adresse oder ein Hostname, ohne http:// und Port.',
    es: 'La dirección de la BMU no es válida: una dirección IP o un nombre de host, sin http:// ni puerto.',
  },
  badPort: {
    en: 'The port must be between 1 and 65535 (8080 on the BMU).',
    fr: 'Le port doit être compris entre 1 et 65535 (8080 sur la BMU).',
    de: 'Der Port muss zwischen 1 und 65535 liegen (8080 bei der BMU).',
    es: 'El puerto debe estar entre 1 y 65535 (8080 en la BMU).',
  },
  connecting: {
    en: 'Connecting to the BMU…',
    fr: 'Connexion à la BMU…',
    de: 'Verbindung zur BMU…',
    es: 'Conectando con la BMU…',
  },
  answering: {
    en: (model) => `${model} answers.`,
    fr: (model) => `${model} répond.`,
    de: (model) => `${model} antwortet.`,
    es: (model) => `${model} responde.`,
  },
  notAnswering: {
    en: (error) => `No answer from the BMU: ${error}.`,
    fr: (error) => `Pas de réponse de la BMU : ${error}.`,
    de: (error) => `Keine Antwort von der BMU: ${error}.`,
    es: (error) => `Sin respuesta de la BMU: ${error}.`,
  },
};

/** Error bits of the system (status register 0x050D), lowest first. */
export const ERROR_BITS = [
  {
    en: 'High temperature while charging',
    fr: 'Température haute en charge',
    de: 'Hohe Temperatur beim Laden',
    es: 'Temperatura alta en carga',
  },
  {
    en: 'Low temperature while charging',
    fr: 'Température basse en charge',
    de: 'Niedrige Temperatur beim Laden',
    es: 'Temperatura baja en carga',
  },
  {
    en: 'Discharge overcurrent',
    fr: 'Surintensité en décharge',
    de: 'Überstrom beim Entladen',
    es: 'Sobrecorriente en descarga',
  },
  {
    en: 'Charge overcurrent',
    fr: 'Surintensité en charge',
    de: 'Überstrom beim Laden',
    es: 'Sobrecorriente en carga',
  },
  {
    en: 'Main circuit failure',
    fr: 'Défaut du circuit principal',
    de: 'Fehler im Hauptstromkreis',
    es: 'Fallo del circuito principal',
  },
  {
    en: 'Short circuit alarm',
    fr: 'Alarme de court-circuit',
    de: 'Kurzschlussalarm',
    es: 'Alarma de cortocircuito',
  },
  {
    en: 'Cell imbalance',
    fr: 'Déséquilibre des cellules',
    de: 'Zellungleichgewicht',
    es: 'Desequilibrio de celdas',
  },
  {
    en: 'Current sensor failure',
    fr: 'Défaut du capteur de courant',
    de: 'Stromsensor defekt',
    es: 'Fallo del sensor de corriente',
  },
  {
    en: 'Battery overvoltage',
    fr: 'Surtension de la batterie',
    de: 'Batterie-Überspannung',
    es: 'Sobretensión de la batería',
  },
  {
    en: 'Battery undervoltage',
    fr: 'Sous-tension de la batterie',
    de: 'Batterie-Unterspannung',
    es: 'Subtensión de la batería',
  },
  {
    en: 'Cell overvoltage',
    fr: 'Surtension d’une cellule',
    de: 'Zellen-Überspannung',
    es: 'Sobretensión de celda',
  },
  {
    en: 'Cell undervoltage',
    fr: 'Sous-tension d’une cellule',
    de: 'Zellen-Unterspannung',
    es: 'Subtensión de celda',
  },
  {
    en: 'Voltage sensor failure',
    fr: 'Défaut du capteur de tension',
    de: 'Spannungssensor defekt',
    es: 'Fallo del sensor de tensión',
  },
  {
    en: 'Temperature sensor failure',
    fr: 'Défaut du capteur de température',
    de: 'Temperatursensor defekt',
    es: 'Fallo del sensor de temperatura',
  },
  {
    en: 'High temperature while discharging',
    fr: 'Température haute en décharge',
    de: 'Hohe Temperatur beim Entladen',
    es: 'Temperatura alta en descarga',
  },
  {
    en: 'Low temperature while discharging',
    fr: 'Température basse en décharge',
    de: 'Niedrige Temperatur beim Entladen',
    es: 'Temperatura baja en descarga',
  },
];

/** Warning bits of a tower (state word of the measurement), lowest first. */
export const WARNING_BITS = [
  ERROR_BITS[8],
  ERROR_BITS[9],
  ERROR_BITS[10],
  ERROR_BITS[11],
  ERROR_BITS[6],
  ERROR_BITS[0],
  ERROR_BITS[1],
  ERROR_BITS[14],
  ERROR_BITS[15],
  {
    en: 'Cell charge overcurrent',
    fr: 'Surintensité de charge des cellules',
    de: 'Zellen-Überstrom beim Laden',
    es: 'Sobrecorriente de carga de celdas',
  },
  {
    en: 'Cell discharge overcurrent',
    fr: 'Surintensité de décharge des cellules',
    de: 'Zellen-Überstrom beim Entladen',
    es: 'Sobrecorriente de descarga de celdas',
  },
  {
    en: 'Hardware charge overcurrent',
    fr: 'Surintensité de charge matérielle',
    de: 'Hardware-Überstrom beim Laden',
    es: 'Sobrecorriente de carga del hardware',
  },
  {
    en: 'Short circuit',
    fr: 'Court-circuit',
    de: 'Kurzschluss',
    es: 'Cortocircuito',
  },
  {
    en: 'Reverse polarity',
    fr: 'Inversion de polarité',
    de: 'Verpolung',
    es: 'Polaridad invertida',
  },
  {
    en: 'Interlock switch fault',
    fr: 'Défaut du contact de verrouillage',
    de: 'Verriegelungsschalter gestört',
    es: 'Fallo del interruptor de enclavamiento',
  },
  {
    en: 'Circuit breaker fault',
    fr: 'Défaut du disjoncteur',
    de: 'Leitungsschutzschalter gestört',
    es: 'Fallo del disyuntor',
  },
];

export const NONE = { en: 'None', fr: 'Aucune', de: 'Keine', es: 'Ninguna' };

/** Names of the features, per language. Keys are those of src/model.js. */
export const NAMES = {
  en: {
    soc: 'State of charge',
    soh: 'State of health',
    energy_remaining: 'Energy remaining',
    charge_power: 'Charge power',
    discharge_power: 'Discharge power',
    current: 'Current',
    voltage: 'Voltage',
    output_voltage: 'Output voltage',
    cell_voltage_max: 'Highest cell voltage',
    cell_voltage_min: 'Lowest cell voltage',
    cell_voltage_spread: 'Cell voltage spread',
    temperature_max: 'Highest temperature',
    temperature_min: 'Lowest temperature',
    temperature: 'Battery temperature',
    charge_index: 'Energy charged',
    discharge_index: 'Energy discharged',
    modules: 'Modules',
    error: 'Error',
    errors: 'Errors',
    balancing_cells: 'Balancing cells',
    cells: 'Extreme cells',
    bms_warning: 'BMS warning',
    bms_warnings: 'BMS warnings',
  },
  fr: {
    soc: 'État de charge',
    soh: 'État de santé',
    energy_remaining: 'Énergie restante',
    charge_power: 'Puissance de charge',
    discharge_power: 'Puissance de décharge',
    current: 'Courant',
    voltage: 'Tension',
    output_voltage: 'Tension de sortie',
    cell_voltage_max: 'Tension de cellule max',
    cell_voltage_min: 'Tension de cellule min',
    cell_voltage_spread: 'Écart de tension des cellules',
    temperature_max: 'Température max',
    temperature_min: 'Température min',
    temperature: 'Température de la batterie',
    charge_index: 'Énergie chargée',
    discharge_index: 'Énergie déchargée',
    modules: 'Modules',
    error: 'Erreur',
    errors: 'Erreurs',
    balancing_cells: 'Cellules en équilibrage',
    cells: 'Cellules extrêmes',
    bms_warning: 'Alerte BMS',
    bms_warnings: 'Alertes BMS',
  },
  de: {
    soc: 'Ladezustand',
    soh: 'Gesundheitszustand',
    energy_remaining: 'Verbleibende Energie',
    charge_power: 'Ladeleistung',
    discharge_power: 'Entladeleistung',
    current: 'Strom',
    voltage: 'Spannung',
    output_voltage: 'Ausgangsspannung',
    cell_voltage_max: 'Höchste Zellspannung',
    cell_voltage_min: 'Niedrigste Zellspannung',
    cell_voltage_spread: 'Zellspannungsdifferenz',
    temperature_max: 'Höchsttemperatur',
    temperature_min: 'Tiefsttemperatur',
    temperature: 'Batterietemperatur',
    charge_index: 'Geladene Energie',
    discharge_index: 'Entladene Energie',
    modules: 'Module',
    error: 'Fehler',
    errors: 'Fehlermeldungen',
    balancing_cells: 'Zellen im Ausgleich',
    cells: 'Extremzellen',
    bms_warning: 'BMS-Warnung',
    bms_warnings: 'BMS-Warnungen',
  },
  es: {
    soc: 'Estado de carga',
    soh: 'Estado de salud',
    energy_remaining: 'Energía restante',
    charge_power: 'Potencia de carga',
    discharge_power: 'Potencia de descarga',
    current: 'Corriente',
    voltage: 'Tensión',
    output_voltage: 'Tensión de salida',
    cell_voltage_max: 'Tensión de celda máx.',
    cell_voltage_min: 'Tensión de celda mín.',
    cell_voltage_spread: 'Diferencia de tensión de celdas',
    temperature_max: 'Temperatura máx.',
    temperature_min: 'Temperatura mín.',
    temperature: 'Temperatura de la batería',
    charge_index: 'Energía cargada',
    discharge_index: 'Energía descargada',
    modules: 'Módulos',
    error: 'Error',
    errors: 'Errores',
    balancing_cells: 'Celdas en equilibrado',
    cells: 'Celdas extremas',
    bms_warning: 'Aviso BMS',
    bms_warnings: 'Avisos BMS',
  },
};

export const DEVICE_TEXT = {
  tower: {
    en: (model, n) => `${model} – tower ${n}`,
    fr: (model, n) => `${model} – tour ${n}`,
    de: (model, n) => `${model} – Turm ${n}`,
    es: (model, n) => `${model} – torre ${n}`,
  },
  // The extreme cells of a tower, from its measurement.
  cells: {
    en: (max, cellMax, min, cellMin) =>
      `max ${max} V (cell ${cellMax}), min ${min} V (cell ${cellMin})`,
    fr: (max, cellMax, min, cellMin) =>
      `max ${max} V (cellule ${cellMax}), min ${min} V (cellule ${cellMin})`,
    de: (max, cellMax, min, cellMin) =>
      `max. ${max} V (Zelle ${cellMax}), min. ${min} V (Zelle ${cellMin})`,
    es: (max, cellMax, min, cellMin) =>
      `máx. ${max} V (celda ${cellMax}), mín. ${min} V (celda ${cellMin})`,
  },
};

/** The result of the "Test the connection" action and the grid modes it names. */
export const ACTION_TEXT = {
  identity: {
    en: (model, serial, bmu, bms) => `${model} answers. Serial ${serial}, BMU ${bmu}, BMS ${bms}.`,
    fr: (model, serial, bmu, bms) =>
      `${model} répond. N° de série ${serial}, BMU ${bmu}, BMS ${bms}.`,
    de: (model, serial, bmu, bms) =>
      `${model} antwortet. Seriennummer ${serial}, BMU ${bmu}, BMS ${bms}.`,
    es: (model, serial, bmu, bms) =>
      `${model} responde. N.º de serie ${serial}, BMU ${bmu}, BMS ${bms}.`,
  },
  layout: {
    en: (towers, modules) => `${towers} tower(s) of ${modules} module(s).`,
    fr: (towers, modules) => `${towers} tour(s) de ${modules} module(s).`,
    de: (towers, modules) => `${towers} Turm/Türme mit je ${modules} Modul(en).`,
    es: (towers, modules) => `${towers} torre(s) de ${modules} módulo(s).`,
  },
  inverter: {
    en: (inverter) => `Inverter set in the BMU: ${inverter}.`,
    fr: (inverter) => `Onduleur réglé dans la BMU : ${inverter}.`,
    de: (inverter) => `In der BMU eingestellter Wechselrichter: ${inverter}.`,
    es: (inverter) => `Inversor configurado en la BMU: ${inverter}.`,
  },
  values: {
    en: (soc, soh, power) => `Charge ${soc} %, health ${soh} %, power ${power} W.`,
    fr: (soc, soh, power) => `Charge ${soc} %, santé ${soh} %, puissance ${power} W.`,
    de: (soc, soh, power) => `Ladung ${soc} %, Gesundheitszustand ${soh} %, Leistung ${power} W.`,
    es: (soc, soh, power) => `Carga ${soc} %, estado de salud ${soh} %, potencia ${power} W.`,
  },
  errors: {
    en: (list) => `Errors: ${list}.`,
    fr: (list) => `Erreurs : ${list}.`,
    de: (list) => `Fehler: ${list}.`,
    es: (list) => `Errores: ${list}.`,
  },
  failed: {
    en: (error) => `No answer from the BMU: ${error}.`,
    fr: (error) => `Pas de réponse de la BMU : ${error}.`,
    de: (error) => `Keine Antwort von der BMU: ${error}.`,
    es: (error) => `Sin respuesta de la BMU: ${error}.`,
  },
  notConfigured: {
    en: 'Enter and save the IP address of the BMU first.',
    fr: 'Saisissez et enregistrez d’abord l’adresse IP de la BMU.',
    de: 'Gib zuerst die IP-Adresse der BMU ein und speichere sie.',
    es: 'Introduzca y guarde primero la dirección IP de la BMU.',
  },
};
