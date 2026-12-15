// -----------------------------------------------------------------------------
// A fake BYD Battery-Box BMU on 127.0.0.1, faithful to what the protocol
// documentation and the Be Connect captures show:
//
// - Modbus RTU frames over TCP, unit 1, CRC checked on every request (a bad
//   one gets no answer, like a real RTU device);
// - one client at a time: a second connection is closed at once;
// - the measurement of tower n starts with a write to 0x0550, then the FIFO
//   (0x0558) gives its four pages in order;
// - faults on demand: a Modbus exception (busy), a truncated answer, silence,
//   the connection closed by the BMU.
// -----------------------------------------------------------------------------

import net from 'node:net';
import { crc16, withCrc } from '../../src/byd/frames.js';

const NAMES = {
  0x0000: 'info',
  0x0500: 'status',
  0x0010: 'type',
  0x0551: 'measureStatus',
  0x0558: 'measurePage',
};

/**
 * @param {object} options
 * @param {object} options.system frames (test/fixtures/byd.js system())
 * @param {Record<string, 'exception' | 'truncate' | 'silent' | 'close'>} [options.faults]
 *   by request name (info, status, type, startMeasure, measureStatus, measurePage)
 * @param {string} [options.listen] address to listen on (another container in a Docker check)
 * @param {number} [options.port] 0: any free port
 */
export async function createFakeBmu({ system, faults = {}, listen = '127.0.0.1', port = 0 } = {}) {
  const log = [];
  let active = 0;
  let maxActive = 0;
  let connections = 0;
  let refused = 0;
  const sockets = new Set();

  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    if (active > 0) {
      // The BMU serves one client at a time.
      refused += 1;
      socket.destroy();
      return;
    }
    active += 1;
    connections += 1;
    maxActive = Math.max(maxActive, active);
    socket.once('close', () => {
      active -= 1;
    });

    let buffer = Buffer.alloc(0);
    let tower = null;
    let page = 0;

    const answer = (name, response) => {
      const fault = fake.faults[name];
      if (fault === 'silent') {
        return;
      }
      if (fault === 'close') {
        socket.destroy();
        return;
      }
      if (fault === 'exception') {
        socket.write(withCrc([1, response[1] | 0x80, 4]));
        return;
      }
      if (fault === 'truncate') {
        socket.write(response.subarray(0, Math.floor(response.length / 2)));
        return;
      }
      socket.write(response);
    };

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (buffer.length < 8) {
          return;
        }
        const length = buffer[1] === 16 ? 9 + buffer[6] : 8;
        if (buffer.length < length) {
          return;
        }
        const request = buffer.subarray(0, length);
        buffer = buffer.subarray(length);
        if (crc16(request) !== 0 || request[0] !== 1) {
          log.push('bad request');
          continue;
        }
        const address = request.readUInt16BE(2);
        if (request[1] === 16 && address === 0x0550) {
          tower = request.readUInt16BE(7);
          page = 0;
          log.push(`startMeasure(${tower})`);
          answer('startMeasure', withCrc([...request.subarray(0, 6)]));
          continue;
        }
        const name = request[1] === 3 ? NAMES[address] : undefined;
        log.push(name ?? `unknown ${request.toString('hex')}`);
        if (name === 'measureStatus') {
          answer(name, withCrc([1, 3, 2, 0, 0]));
        } else if (name === 'measurePage') {
          const pages = fake.system.towers?.[tower];
          if (pages) {
            answer(name, pages[page % pages.length]);
            page += 1;
          }
        } else if (name) {
          answer(name, fake.system[name]);
        }
      }
    });
  });

  await new Promise((resolve) => server.listen(port, listen, resolve));

  const fake = {
    host: '127.0.0.1',
    port: server.address().port,
    system,
    faults,
    /** The requests received, in order (names). */
    log,
    get connections() {
      return connections;
    },
    get maxActive() {
      return maxActive;
    },
    get refused() {
      return refused;
    },
    get open() {
      return active;
    },
    /** Hold the only client slot, as Be Connect would. */
    async occupy() {
      const socket = net.connect({ host: '127.0.0.1', port: fake.port });
      await new Promise((resolve) => socket.once('connect', resolve));
      await new Promise((resolve) => setTimeout(resolve, 20));
      return () => socket.destroy();
    },
    async close() {
      for (const socket of sockets) {
        socket.destroy();
      }
      await new Promise((resolve) => server.close(resolve));
    },
  };
  return fake;
}
