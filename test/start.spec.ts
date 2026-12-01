// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';

import { BsMem } from '@rljson/bs';
import { IoMem } from '@rljson/io';

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defaultPort, ready, start } from '../src/start';
import { Storage, type StorageCfg } from '../src/storage';

/** Opens in-memory stores instead of the real ones */
const openMem = async (cfg: StorageCfg) => {
  const io = new IoMem();
  await io.init();
  await io.isReady();
  return new Storage(cfg.variant, io, new BsMem());
};

const url = (server: Server, path: string) =>
  `http://localhost:${(server.address() as AddressInfo).port}${path}`;

const close = (server: Server) =>
  new Promise((done) => server.close(() => done(undefined)));

describe('start()', () => {
  let server: Server | undefined;

  afterEach(async () => {
    if (server?.listening) await close(server);
    server = undefined;
  });

  it('listens, opens the storage and seeds the example world', async () => {
    const messages: string[] = [];
    server = await start({
      env: { PORT: '0' },
      log: (m) => messages.push(m),
      open: openMem,
    });
    const res = await fetch(url(server, '/api/hello'));
    expect((await res.json()).lines).toEqual(['Hello from cars-master']);

    expect(await ready(server)).toBeInstanceOf(Storage);
    expect(messages).toEqual([
      'cars-master listens on port 0',
      'cars-master uses the dev storage',
      'cars-master seeded 2 manufacturers and 8 catalogs',
    ]);

    const check = await fetch(url(server, '/api/storage/check'), {
      method: 'POST',
    });
    expect((await check.json()).database).toBe(true);

    const catalogs = await fetch(url(server, '/api/preview/catalogs'));
    expect((await catalogs.json()).catalogs).toHaveLength(8);
  });

  it('answers /health and 503 while the storage is not open', async () => {
    let release: () => void = () => undefined;
    const opened = new Promise<void>((resolve) => (release = resolve));
    server = await start({
      env: { PORT: '0' },
      log: () => undefined,
      open: async (cfg) => {
        await opened;
        return openMem(cfg);
      },
    });
    expect(await (await fetch(url(server, '/health'))).text()).toBe('ok');
    const early = await fetch(url(server, '/api/preview/catalogs'));
    expect(early.status).toBe(503);

    release();
    await ready(server);
    const late = await fetch(url(server, '/api/preview/catalogs'));
    expect(late.status).toBe(200);
  });

  it('tries again until the storage opens', async () => {
    const messages: string[] = [];
    let attempts = 0;
    server = await start({
      env: { PORT: '0' },
      log: (m) => messages.push(m),
      retryDelayMs: 1,
      world: {
        manufacturers: { count: 1, catalogsPerManufacturer: 1 },
        catalogs: { carsPerCatalog: 2, revisions: { count: 0 } },
        layers: { parts: false, cad: false, workshops: false },
      },
      open: async (cfg) => {
        attempts++;
        if (attempts === 1) throw new Error('timeout');
        if (attempts === 2) throw 'refused';
        return openMem(cfg);
      },
    });
    await ready(server);
    expect(messages).toEqual([
      'cars-master listens on port 0',
      'cars-master could not open its storage, tries again in 0.001 s: ' +
        'timeout',
      'cars-master could not open its storage, tries again in 0.002 s: ' +
        'refused',
      'cars-master uses the dev storage',
      'cars-master seeded 1 manufacturers and 1 catalogs',
    ]);
  });

  it('closes a storage whose seed fails and opens it again', async () => {
    let closed = 0;
    let attempts = 0;
    server = await start({
      env: { PORT: '0' },
      log: () => undefined,
      retryDelayMs: 1,
      open: async (cfg) => {
        const storage = await openMem(cfg);
        storage.close = async () => {
          closed++;
        };
        if (++attempts === 1) {
          storage.io.tableExists = async () => {
            throw new Error('broken');
          };
        }
        return storage;
      },
    });
    await ready(server);
    expect(attempts).toBe(2);
    expect(closed).toBe(1);
  });

  it('finds the world of an earlier start', async () => {
    const io = new IoMem();
    await io.init();
    const reuse = async () => new Storage('dev', io, new BsMem());
    const messages: string[] = [];
    const log = (m: string) => messages.push(m);

    server = await start({ env: { PORT: '0' }, log, open: reuse });
    await ready(server);
    await close(server);

    server = await start({ env: { PORT: '0' }, log, open: reuse });
    await ready(server);
    expect(messages.at(-1)).toBe(
      'cars-master found 2 manufacturers and 8 catalogs',
    );
  });

  it('stops trying when the server closes', async () => {
    server = await start({
      env: { PORT: '0' },
      log: () => undefined,
      retryDelayMs: 60000,
      open: async () => {
        throw new Error('down');
      },
    });
    const done = ready(server);
    await new Promise((resolve) => setTimeout(resolve, 10));
    await close(server);
    expect(await done).toBeUndefined();
  });

  it('closes a storage that opens after the server closed', async () => {
    let release: () => void = () => undefined;
    const opened = new Promise<void>((resolve) => (release = resolve));
    let closed = false;
    server = await start({
      env: { PORT: '0' },
      log: () => undefined,
      open: async (cfg) => {
        await opened;
        const storage = await openMem(cfg);
        storage.close = async () => {
          closed = true;
        };
        return storage;
      },
    });
    const done = ready(server);
    await close(server);
    release();
    expect(await done).toBeUndefined();
    expect(closed).toBe(true);
  });

  it('opens the storage CARS_STORAGE names', async () => {
    const variants: string[] = [];
    server = await start({
      env: {
        PORT: '0',
        CARS_STORAGE: 'azure',
        CARS_SQL_SERVER: 's',
        CARS_SQL_DATABASE: 'd',
        CARS_BLOB_URL: 'https://a',
        CARS_BLOB_CONTAINER: 'c',
      },
      log: () => undefined,
      open: (cfg) => {
        variants.push(cfg.variant);
        return openMem(cfg);
      },
    });
    await ready(server);
    expect(variants).toEqual(['azure']);
  });

  it('starts with the name and greeting of an instance', async () => {
    const messages: string[] = [];
    server = await start({
      env: { PORT: '0' },
      log: (m) => messages.push(m),
      open: openMem,
      name: 'cars-x-master',
      greeting: 'Hello from x',
    });
    const res = await fetch(url(server, '/'));
    expect(await res.text()).toBe('Hello from x');
    await ready(server);
    expect(messages.slice(0, 2)).toEqual([
      'cars-x-master listens on port 0',
      'cars-x-master uses the dev storage',
    ]);
  });

  it('closes the storage with the server', async () => {
    let closed = false;
    server = await start({
      env: { PORT: '0' },
      log: () => undefined,
      open: async (cfg) => {
        const storage = await openMem(cfg);
        storage.close = async () => {
          closed = true;
        };
        return storage;
      },
    });
    await ready(server);
    await close(server);
    expect(closed).toBe(true);
  });

  it('uses the default port without PORT', async () => {
    server = await start({ env: {}, log: () => undefined, open: openMem });
    expect((server.address() as AddressInfo).port).toBe(defaultPort);
    await ready(server);
  });

  it('defaults to process.env and console.log', async () => {
    const log = console.log;
    const messages: string[] = [];
    console.log = (m: string) => messages.push(m);
    const before = process.env['PORT'];
    const dataDir = await mkdtemp(join(tmpdir(), 'cars-master-'));
    process.env['PORT'] = '0';
    process.env['CARS_DATA_DIR'] = dataDir;
    try {
      server = await start();
      await ready(server);
    } finally {
      console.log = log;
      if (before === undefined) delete process.env['PORT'];
      else process.env['PORT'] = before;
      delete process.env['CARS_DATA_DIR'];
    }
    expect(messages).toEqual([
      'cars-master listens on port 0',
      'cars-master uses the dev storage',
      'cars-master seeded 2 manufacturers and 8 catalogs',
    ]);
    await close(server);
    server = undefined;
    await rm(dataDir, { recursive: true, force: true });
  });
});

describe('ready()', () => {
  it('answers undefined for a server start() did not create', async () => {
    expect(await ready(createServer())).toBeUndefined();
  });
});
