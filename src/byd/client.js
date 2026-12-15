// -----------------------------------------------------------------------------
// One read of the BYD Battery-Box BMU.
//
// The BMU serves a single TCP client and stalls when it is asked too fast. So
// a read is one connection, one request at a time with a short pause between
// two, and the connection is closed at the end, whatever happens: between two
// reads the BMU is free for Be Connect or another tool.
//
// A read always asks the identity, the live values and the battery line (3
// short requests). With `details`, each tower then measures its cells, as Be
// Connect does: start the measurement (a write), wait for it (a few seconds),
// read its state, then the four pages of the FIFO. Only the first page is
// decoded (the summary of the tower: extremes, balancing, state); the next
// ones (one voltage per cell, one temperature per sensor) are read only to
// leave the FIFO as Be Connect leaves it.
// -----------------------------------------------------------------------------

import net from 'node:net';
import { BmuError, socketError } from './errors.js';
import { MAX_TOWERS, MEASURE_PAGES, REQUESTS, checkResponse, expectedLength } from './frames.js';
import { DETAILED_TYPES, decodeInfo, decodeStatus, decodeTower, decodeType } from './decode.js';

export const DEFAULT_TIMING = {
  connectTimeoutMs: 5000,
  // The BMU answers within a second; a tower measurement page may take longer.
  timeoutMs: 5000,
  // Pause before each request (the BMU stalls when asked too fast).
  gapMs: 200,
  // Time the BMU needs to measure a tower before its FIFO can be read.
  measureMs: 5000,
  // Pause between closing a connection and opening the next one: the BMU
  // refuses a new client until it has let the previous one go.
  reconnectMs: 1000,
};

const sleep = (ms) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : null);

/**
 * @param {object} options
 * @param {string} options.host
 * @param {number} options.port
 * @param {Partial<typeof DEFAULT_TIMING>} [options.timing]
 * @param {() => net.Socket} [options.createSocket] test seam
 */
export function createBmuClient({
  host,
  port,
  timing = {},
  createSocket = () => new net.Socket(),
}) {
  const t = { ...DEFAULT_TIMING, ...timing };
  let closing = null;

  async function open() {
    // The previous connection is fully closed, and the BMU had a moment to let it go.
    await closing;
    const socket = createSocket();
    let buffer = Buffer.alloc(0);
    let waiter = null;
    let ended = null;

    const settle = (fn) => {
      const current = waiter;
      waiter = null;
      if (current) {
        clearTimeout(current.timer);
        fn(current);
      }
    };
    const fail = (err) => {
      ended ??= err;
      settle((current) => current.reject(err));
    };
    const check = () => {
      if (!waiter) {
        return;
      }
      const length = expectedLength(buffer);
      if (length === undefined || buffer.length < length) {
        return;
      }
      const frame = buffer.subarray(0, length);
      // Anything after the frame is a late answer to nothing: dropped.
      buffer = Buffer.alloc(0);
      settle((current) => {
        try {
          current.resolve(checkResponse(frame, current.request));
        } catch (err) {
          current.reject(err);
        }
      });
    };

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      check();
    });
    socket.on('error', (err) => fail(socketError(err)));
    socket.on('close', () => fail(new BmuError('closed', 'connection closed by the BMU')));

    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new BmuError('unreachable', `no connection after ${t.connectTimeoutMs} ms`));
      }, t.connectTimeoutMs);
      socket.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once('error', (err) => {
        clearTimeout(timer);
        reject(socketError(err));
      });
      socket.connect({ host, port });
    });
    socket.setNoDelay(true);

    return {
      async request(request) {
        await sleep(t.gapMs);
        if (ended) {
          throw ended;
        }
        buffer = Buffer.alloc(0);
        return new Promise((resolve, reject) => {
          waiter = {
            request,
            resolve,
            reject,
            timer: setTimeout(() => {
              const partial = buffer.length;
              settle((current) =>
                current.reject(
                  partial > 0
                    ? new BmuError('truncated', `${partial} bytes then silence`)
                    : new BmuError('timeout', `no answer after ${t.timeoutMs} ms`),
                ),
              );
            }, t.timeoutMs),
          };
          socket.write(request);
        });
      },
      /** FIN first; the socket is destroyed when the BMU closes too, or a second later. */
      close() {
        ended ??= new BmuError('closed', 'closed');
        socket.removeAllListeners('data');
        socket.on('error', () => {});
        closing = new Promise((resolve) => {
          const timer = setTimeout(() => socket.destroy(), 1000);
          socket.once('close', () => {
            clearTimeout(timer);
            setTimeout(resolve, t.reconnectMs);
          });
          if (socket.destroyed) {
            clearTimeout(timer);
            setTimeout(resolve, t.reconnectMs);
            return;
          }
          socket.end();
        });
      },
    };
  }

  return {
    host,
    port,

    /**
     * @param {{ details?: boolean }} [options]
     * @returns {Promise<{ info, status, type, towers: object[] | null, detailsError?: Error }>}
     */
    async read({ details = false } = {}) {
      const session = await open();
      try {
        const info = decodeInfo(await session.request(REQUESTS.info));
        const status = decodeStatus(await session.request(REQUESTS.status));
        const type = decodeType(await session.request(REQUESTS.type), info);
        const reading = { info, status, type, towers: null };
        if (details && DETAILED_TYPES.includes(type.line)) {
          // A failed measurement does not spoil the values already read.
          try {
            const towers = [];
            for (let tower = 1; tower <= Math.min(info.towers, MAX_TOWERS); tower += 1) {
              await session.request(REQUESTS.startMeasure(tower));
              await sleep(t.measureMs);
              await session.request(REQUESTS.measureStatus);
              const summary = await session.request(REQUESTS.measurePage);
              for (let page = 1; page < MEASURE_PAGES; page += 1) {
                await session.request(REQUESTS.measurePage);
              }
              towers.push(decodeTower(summary, tower));
            }
            reading.towers = towers;
          } catch (err) {
            reading.detailsError = err;
          }
        }
        return reading;
      } finally {
        session.close();
      }
    },
  };
}
