// -----------------------------------------------------------------------------
// The frames of the BYD Battery-Box BMU.
//
// The BMU (port 8080) speaks Modbus RTU frames carried as-is over TCP: unit
// address 1, function 3 (read holding registers) or 16 (write registers),
// CRC-16/Modbus at the end, no MBAP header. The register map is not public:
// it was captured from BYD's "Be Connect" tool by the community (ioBroker
// adapter `bydhvs`, MIT; see the README for the credits). The requests below
// are the exact frames those captures show; a test checks byte for byte that
// building them gives the captured hex.
// -----------------------------------------------------------------------------

import { BmuError } from './errors.js';

export const UNIT_ADDRESS = 1;
export const READ = 3;
export const WRITE = 16;
const EXCEPTION_FLAG = 0x80;

/** CRC-16/Modbus (polynomial 0xA001 reflected, initial 0xFFFF). 0 over a frame and its CRC. */
export function crc16(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 1 ? (crc >>> 1) ^ 0xa001 : crc >>> 1;
    }
  }
  return crc;
}

/** The bytes followed by their CRC, low byte first. */
export function withCrc(bytes) {
  const crc = crc16(bytes);
  return Buffer.from([...bytes, crc & 0xff, crc >>> 8]);
}

/** Read `count` registers from `address` (function 3). */
export function readRequest(address, count) {
  return withCrc([UNIT_ADDRESS, READ, address >> 8, address & 0xff, count >> 8, count & 0xff]);
}

/** Write 16-bit `words` from `address` (function 16). */
export function writeRequest(address, words) {
  const data = words.flatMap((word) => [word >> 8, word & 0xff]);
  return withCrc([
    UNIT_ADDRESS,
    WRITE,
    address >> 8,
    address & 0xff,
    words.length >> 8,
    words.length & 0xff,
    data.length,
    ...data,
  ]);
}

/** The highest tower number the measurement request knows (Be Connect captures: 1 to 3). */
export const MAX_TOWERS = 3;

export const REQUESTS = {
  // Serial number, firmware versions, towers and modules, grid mode (102 registers).
  info: readRequest(0x0000, 0x66),
  // State of charge, voltages, current, temperatures, errors, energy totals (25 registers).
  status: readRequest(0x0500, 0x19),
  // Inverter brand and battery type (3 registers).
  type: readRequest(0x0010, 0x03),
  // Starts the cell measurement of tower n (1 to 3): the BMU fills a FIFO.
  startMeasure: (tower) => writeRequest(0x0550, [tower, 0x8100]),
  // State of the measurement.
  measureStatus: readRequest(0x0551, 0x01),
  // One page of the measurement FIFO (65 registers); the first one sums up the tower.
  measurePage: readRequest(0x0558, 0x41),
};

/** How many pages Be Connect reads after a measurement (the FIFO is drained the same way). */
export const MEASURE_PAGES = 4;

/**
 * The length of the frame starting the buffer, once enough of it arrived.
 * @param {Buffer} buffer the bytes received so far
 * @returns {number | undefined} undefined: not enough bytes to tell yet
 */
export function expectedLength(buffer) {
  if (buffer.length < 2) {
    return undefined;
  }
  if (buffer[1] & EXCEPTION_FLAG) {
    return 5; // address, function | 0x80, exception code, CRC
  }
  if (buffer[1] === WRITE) {
    return 8; // address, function, address, count, CRC
  }
  if (buffer.length < 3) {
    return undefined;
  }
  return buffer[2] + 5; // address, function, byte count, data, CRC
}

/**
 * Checks a response against its request. Returns the frame (offsets as
 * documented, data from byte 3), or throws a BmuError.
 * @param {Buffer} frame exactly `expectedLength` bytes
 * @param {Buffer} request
 */
export function checkResponse(frame, request) {
  if (crc16(frame) !== 0) {
    throw new BmuError('badFrame', 'CRC mismatch');
  }
  if (frame[0] !== UNIT_ADDRESS) {
    throw new BmuError('badFrame', `unit address ${frame[0]}`);
  }
  if (frame[1] === (request[1] | EXCEPTION_FLAG)) {
    // 4 (server device failure) or 6 (busy): the BMU is busy (another client,
    // a firmware update) or refuses the request.
    throw new BmuError('exception', `Modbus exception ${frame[2]}`, { exception: frame[2] });
  }
  if (frame[1] !== request[1]) {
    throw new BmuError('badFrame', `function ${frame[1]} for ${request[1]}`);
  }
  if (request[1] === READ) {
    const expected = ((request[4] << 8) | request[5]) * 2;
    if (frame[2] !== expected) {
      throw new BmuError('badFrame', `${frame[2]} data bytes, ${expected} expected`);
    }
  } else if (frame[2] !== request[2] || frame[3] !== request[3]) {
    throw new BmuError('badFrame', 'write echo of another address');
  }
  return frame;
}
