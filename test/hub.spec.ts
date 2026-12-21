// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { BsMem } from '@rljson/bs';
import { hip } from '@rljson/hash';
import { IoMem } from '@rljson/io';
import { Route } from '@rljson/rljson';
import { Client, SocketIoBridge } from '@rljson/server';
import { io as connect, Socket } from 'socket.io-client';

import { defaultHubRoute, Hub, hubCfg, hubPath } from '../src/hub';
import { hub, ready, start } from '../src/start';
import { checkTableCfg, Storage, type StorageCfg } from '../src/storage';

/** Opens in-memory stores instead of the real ones */
const openMem = async (cfg: StorageCfg) => {
  const io = new IoMem();
  await io.init();
  await io.isReady();
  return new Storage(cfg.variant, io, new BsMem());
};

const port = (server: Server) => (server.address() as AddressInfo).port;
const url = (server: Server, path: string) =>
  `http://localhost:${port(server)}${path}`;

const close = (server: Server) =>
  new Promise((done) => server.close(() => done(undefined)));

/** A client of the hub with an empty local store */
const clientOf = async (server: Server, route = defaultHubRoute) => {
  const socket = connect(`http://localhost:${port(server)}`, {
    path: hubPath,
    forceNew: true,
    transports: ['websocket'],
  });
  const io = new IoMem();
  await io.init();
  await io.isReady();
  const client = new Client(
    new SocketIoBridge(socket),
    io,
    new BsMem(),
    Route.fromFlat(route),
  );
  await client.init();
  return { client, socket, io };
};

describe('hubCfg()', () => {
  it('serves no hub by default', () => {
    expect(hubCfg({})).toEqual({
      enabled: false,
      route: defaultHubRoute,
      upload: false,
    });
    expect(hubCfg({ CARS_HUB: 'yes' }).enabled).toBe(false);
  });

  it('serves the hub with CARS_HUB=on on CARS_HUB_ROUTE', () => {
    expect(hubCfg({ CARS_HUB: 'on', CARS_HUB_ROUTE: 'origin' })).toEqual({
      enabled: true,
      route: 'origin',
      upload: false,
    });
  });

  it('lets clients upload with CARS_HUB_UPLOAD=on', () => {
    expect(hubCfg({ CARS_HUB: 'on', CARS_HUB_UPLOAD: 'on' }).upload).toBe(true);
    expect(hubCfg({ CARS_HUB: 'on', CARS_HUB_UPLOAD: 'yes' }).upload).toBe(
      false,
    );
  });
});

describe('the hub of start()', () => {
  let server: Server | undefined;
  let socket: Socket | undefined;

  afterEach(async () => {
    socket?.disconnect();
    socket = undefined;
    if (server?.listening) await close(server);
    server = undefined;
  });

  it('is not served without CARS_HUB=on', async () => {
    server = await start({ env: { PORT: '0' }, log: () => {}, open: openMem });
    await ready(server);
    expect(hub(server)).toBeUndefined();
    const res = await fetch(url(server, `${hubPath}/?EIO=4&transport=polling`));
    expect(res.status).toBe(404);
  });

  it('lets clients read the storage beside the HTTP routes', async () => {
    const messages: string[] = [];
    server = await start({
      env: { PORT: '0', CARS_HUB: 'on' },
      log: (m) => messages.push(m),
      open: openMem,
    });
    const storage = (await ready(server))!;
    expect(hub(server)).toBeInstanceOf(Hub);
    expect(messages).toContain(`cars-master serves the hub cars at ${hubPath}`);

    // The HTTP routes still answer
    const check = await (
      await fetch(url(server, '/api/storage/check'), { method: 'POST' })
    ).json();
    expect(check.database).toBe(true);
    const catalogs = await fetch(url(server, '/api/preview/catalogs'));
    expect((await catalogs.json()).catalogs).toHaveLength(8);

    // A client reads what the master stored
    const c = await clientOf(server);
    socket = c.socket;
    const read = await c.client.io.readRows({
      table: checkTableCfg.key,
      where: { value: check.value },
    });
    expect(read[checkTableCfg.key]._data).toHaveLength(1);

    // What a client writes reaches the storage once the hub reads it
    await c.io.createOrExtendTable({ tableCfg: checkTableCfg });
    await c.io.write({
      data: {
        [checkTableCfg.key]: {
          _type: 'components',
          _data: [{ value: 'from a client' }],
        },
      },
    });
    const where = { table: checkTableCfg.key, where: { value: 'from a client' } };
    expect((await storage.io.readRows(where))[checkTableCfg.key]._data).toEqual(
      [],
    );
    const pulled = await hub(server)!.server.io.readRows(where);
    expect(pulled[checkTableCfg.key]._data).toHaveLength(1);
    expect(
      (await storage.io.readRows(where))[checkTableCfg.key]._data,
    ).toHaveLength(1);
  });

  it('takes uploads into the storage with CARS_HUB_UPLOAD=on', async () => {
    const messages: string[] = [];
    server = await start({
      env: { PORT: '0', CARS_HUB: 'on', CARS_HUB_UPLOAD: 'on' },
      log: (m) => messages.push(m),
      open: openMem,
    });
    const storage = (await ready(server))!;
    expect(messages).toContain('cars-master accepts uploads');

    const c = await clientOf(server);
    socket = c.socket;
    const master = c.client.peerStores.io!;
    const row = hip({ value: 'uploaded' });

    // Announced before its row is there: held back, the row named missing
    const early = await c.client.announce(row._hash);
    expect(early).toEqual({
      r: row._hash,
      held: false,
      missing: [{ hash: row._hash }],
    });

    // Written into the storage of the master, then held
    await master.createOrExtendTable({ tableCfg: checkTableCfg });
    await master.write({
      data: { [checkTableCfg.key]: { _type: 'components', _data: [row] } },
    });
    const where = { table: checkTableCfg.key, where: { value: 'uploaded' } };
    expect(
      (await storage.io.readRows(where))[checkTableCfg.key]._data,
    ).toHaveLength(1);
    expect(await c.client.announce(row._hash)).toEqual({
      r: row._hash,
      held: true,
    });

    // A batch above the limits is refused
    const many = Array.from({ length: 1001 }, (_, i) => ({ value: `v${i}` }));
    await expect(
      master.write({
        data: { [checkTableCfg.key]: { _type: 'components', _data: many } },
      }),
    ).rejects.toMatchObject({ message: expect.stringMatching(/1001 rows/) });
  });

  it('closes the storage and tries again when the hub fails to start', async () => {
    const messages: string[] = [];
    const closed: string[] = [];
    vi.spyOn(Hub, 'start').mockRejectedValueOnce(new Error('no hub'));
    server = await start({
      env: { PORT: '0', CARS_HUB: 'on' },
      log: (m) => messages.push(m),
      open: async (cfg) => {
        const storage = await openMem(cfg);
        const close = storage.close.bind(storage);
        storage.close = async () => {
          closed.push('closed');
          await close();
        };
        return storage;
      },
      retryDelayMs: 1,
    });
    await ready(server);
    expect(closed).toEqual(['closed']);
    expect(messages).toContain(
      'cars-master could not open its storage, tries again in 0.001 s: no hub',
    );
    expect(hub(server)).toBeInstanceOf(Hub);
  });

  it('sends a client away that fails to join', async () => {
    server = await start({
      env: { PORT: '0', CARS_HUB: 'on' },
      log: () => {},
      open: openMem,
    });
    await ready(server);
    vi.spyOn(hub(server)!.server, 'addSocket').mockRejectedValueOnce(
      new Error('cannot join'),
    );
    socket = connect(`http://localhost:${port(server)}`, {
      path: hubPath,
      forceNew: true,
      transports: ['websocket'],
      reconnection: false,
    });
    const reason = await new Promise((done) =>
      socket!.on('disconnect', done),
    );
    expect(reason).toBe('io server disconnect');
  });

  it('disconnects its clients when the server closes', async () => {
    server = await start({
      env: { PORT: '0', CARS_HUB: 'on', CARS_HUB_ROUTE: 'origin' },
      log: () => {},
      open: openMem,
    });
    await ready(server);
    const c = await clientOf(server, 'origin');
    socket = c.socket;
    expect(hub(server)!.server.clients.size).toBe(1);

    const disconnected = new Promise((done) => c.socket.on('disconnect', done));
    await close(server);
    await disconnected;
    expect(hub(server)!.server.clients.size).toBe(0);
  });
});
