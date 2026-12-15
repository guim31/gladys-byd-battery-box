// -----------------------------------------------------------------------------
// The BMU client against the fake BMU (test/helpers/fakeBmu.js): the sequence
// of requests, one connection closed at the end, and every failure: busy BMU
// (another client, Modbus exception), truncated answer, silence, refused port.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { createBmuClient } from '../src/byd/client.js';
import { createFakeBmu } from './helpers/fakeBmu.js';
import { FAST } from './helpers/world.js';
import { capturedHvs, hvl, hvm, twoTowersHvs } from './fixtures/byd.js';

async function withBmu(system, faults, run) {
  const bmu = await createFakeBmu({ system, faults });
  try {
    await run(bmu, createBmuClient({ host: bmu.host, port: bmu.port, timing: FAST }));
  } finally {
    await bmu.close();
  }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

test('a read without details: three requests on one connection, closed at the end', async () => {
  await withBmu(capturedHvs(), {}, async (bmu, client) => {
    const reading = await client.read();
    assert.deepEqual(bmu.log, ['info', 'status', 'type']);
    assert.equal(reading.status.soc, 67);
    assert.equal(reading.type.line, 'HVS');
    assert.equal(reading.towers, null);
    await settle();
    assert.equal(bmu.open, 0, 'the connection is closed');
    assert.equal(bmu.connections, 1);
  });
});

test('a read with details measures every tower, as Be Connect does', async () => {
  await withBmu(twoTowersHvs(), {}, async (bmu, client) => {
    const reading = await client.read({ details: true });
    const tower = (n) => [
      `startMeasure(${n})`,
      'measureStatus',
      'measurePage',
      'measurePage',
      'measurePage',
      'measurePage',
    ];
    assert.deepEqual(bmu.log, ['info', 'status', 'type', ...tower(1), ...tower(2)]);
    assert.deepEqual(
      reading.towers.map((t) => [t.tower, t.soc, t.cellMax, t.cellMin]),
      [
        [1, 81.5, 12, 7],
        [2, 79.5, 101, 33],
      ],
    );
    assert.equal(bmu.maxActive, 1);
  });
});

test('HVM measures its cells too; HVL has no known measurement', async () => {
  await withBmu(hvm(), {}, async (bmu, client) => {
    const reading = await client.read({ details: true });
    assert.equal(reading.type.line, 'HVM');
    assert.equal(reading.type.inverter, 'SMA STP');
    assert.equal(reading.towers.length, 1);
  });
  await withBmu(hvl(), {}, async (bmu, client) => {
    const reading = await client.read({ details: true });
    assert.equal(reading.type.line, 'HVL');
    assert.equal(reading.towers, null);
    assert.deepEqual(bmu.log, ['info', 'status', 'type']);
  });
});

test('a busy BMU: another client holds it, the connection is closed at once', async () => {
  await withBmu(capturedHvs(), {}, async (bmu, client) => {
    const release = await bmu.occupy();
    try {
      await assert.rejects(client.read(), { code: 'closed' });
      assert.equal(bmu.refused, 1);
    } finally {
      release();
    }
    await settle();
    assert.equal((await client.read()).status.soc, 67, 'free again');
  });
});

test('a busy BMU: Modbus exception', async () => {
  await withBmu(capturedHvs(), { status: 'exception' }, async (bmu, client) => {
    await assert.rejects(client.read(), { code: 'exception', exception: 4 });
    await settle();
    assert.equal(bmu.open, 0, 'closed after a failure too');
  });
  // A failed measurement keeps the values already read.
  await withBmu(twoTowersHvs(), { startMeasure: 'exception' }, async (bmu, client) => {
    const reading = await client.read({ details: true });
    assert.equal(reading.towers, null);
    assert.equal(reading.detailsError.code, 'exception');
    assert.equal(reading.status.soc, 82);
    assert.deepEqual(bmu.log, ['info', 'status', 'type', 'startMeasure(1)']);
  });
});

test('a truncated answer, silence, a connection cut', async () => {
  await withBmu(capturedHvs(), { status: 'truncate' }, async (bmu, client) => {
    await assert.rejects(client.read(), { code: 'truncated' });
  });
  await withBmu(capturedHvs(), { type: 'silent' }, async (bmu, client) => {
    await assert.rejects(client.read(), { code: 'timeout' });
    await settle();
    assert.equal(bmu.open, 0);
  });
  await withBmu(capturedHvs(), { info: 'close' }, async (bmu, client) => {
    await assert.rejects(client.read(), { code: 'closed' });
  });
});

test('a corrupted answer is refused', async () => {
  const system = capturedHvs();
  system.status = Buffer.from(system.status);
  system.status[8] ^= 0x01;
  await withBmu(system, {}, async (bmu, client) => {
    await assert.rejects(client.read(), { code: 'badFrame' });
  });
});

test('nothing listens: refused', async () => {
  const server = net.createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));
  const client = createBmuClient({ host: '127.0.0.1', port, timing: FAST });
  await assert.rejects(client.read(), { code: 'refused' });
});

test('the connection does not open in time: unreachable', async () => {
  // A socket that never connects.
  const client = createBmuClient({
    host: '192.0.2.1',
    port: 8080,
    timing: { ...FAST, connectTimeoutMs: 50 },
    createSocket: () => {
      const socket = new net.Socket();
      socket.connect = () => socket;
      return socket;
    },
  });
  await assert.rejects(client.read(), { code: 'unreachable' });
});
