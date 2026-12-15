// -----------------------------------------------------------------------------
// What can go wrong talking to the BMU, as a code the messages translate
// (src/messages.js, BMU_ERRORS). The detail is for the logs only.
//
// - refused: nothing listens on the port (wrong port, BMU restarting);
// - unreachable: no route, or the TCP connection does not open in time;
// - closed: the BMU closed the connection; it serves one client at a time,
//   so another one (Be Connect, another home automation) is the usual cause;
// - timeout: no answer in time;
// - truncated: part of a frame, then nothing;
// - exception: a Modbus exception (busy BMU, firmware update);
// - badFrame: a bad CRC or a frame that does not match the request.
// -----------------------------------------------------------------------------

export const BMU_ERROR_CODES = [
  'refused',
  'unreachable',
  'closed',
  'timeout',
  'truncated',
  'exception',
  'badFrame',
  // Not from the BMU: a bug of the integration (its text says to look at the log).
  'internal',
];

export class BmuError extends Error {
  /**
   * @param {string} code one of BMU_ERROR_CODES
   * @param {string} [detail] for the logs
   * @param {object} [extra]
   */
  constructor(code, detail = code, extra = {}) {
    super(`${code}: ${detail}`);
    this.name = 'BmuError';
    this.code = code;
    Object.assign(this, extra);
  }
}

/** A socket error as a BmuError. */
export function socketError(err) {
  if (err instanceof BmuError) {
    return err;
  }
  switch (err?.code) {
    case 'ECONNREFUSED':
      return new BmuError('refused', err.code);
    case 'ECONNRESET':
    case 'EPIPE':
      return new BmuError('closed', err.code);
    default:
      // EHOSTUNREACH, ENETUNREACH, ENOTFOUND, EAI_AGAIN, ETIMEDOUT...
      return new BmuError('unreachable', err?.code ?? err?.message ?? 'socket error');
  }
}
