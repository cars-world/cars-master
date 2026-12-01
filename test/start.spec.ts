// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';

import { BsMem } from '@rljson/bs';
import { IoMem } from '@rljson/io';

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { defaultPort, start } from '../src/start';
import { Storage, type StorageCfg } from '../src/storage';

/** Opens in-memory stores instead of the real ones */
const openMem = async (cfg: StorageCfg) => {
  const io = await IoMem.example();
  await io.init();
  return new Storage(cfg.variant, io, new BsMem());
};

describe('start()', () => {
  let server: Server | undefined;

  afterEach(() => {
    server?.close();
    server = undefined;
  });

  it('listens on PORT and answers the greeting', async () => {
    const messages: string[] = [];
    server = await start({
      env: { PORT: '0' },
      log: (m) => messages.push(m),
      open: openMem,
    });
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://localhost:${port}/api/hello`);
    expect((await res.json()).lines).toEqual(['Hello from cars-master']);
    expect(messages).toEqual([
      'cars-master uses the dev storage',
      'cars-master listens on port 0',
    ]);

    const check = await fetch(`http://localhost:${port}/api/storage/check`, {
      method: 'POST',
    });
    expect((await check.json()).database).toBe(true);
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
    const { port } = server.address() as AddressInfo;
    const res = await fetch(`http://localhost:${port}/`);
    expect(await res.text()).toBe('Hello from x');
    expect(messages).toEqual([
      'cars-x-master uses the dev storage',
      'cars-x-master listens on port 0',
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
    await new Promise((done) => server!.close(done));
    server = undefined;
    expect(closed).toBe(true);
  });

  it('uses the default port without PORT', async () => {
    server = await start({ env: {}, log: () => undefined, open: openMem });
    expect((server.address() as AddressInfo).port).toBe(defaultPort);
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
    } finally {
      console.log = log;
      if (before === undefined) delete process.env['PORT'];
      else process.env['PORT'] = before;
      delete process.env['CARS_DATA_DIR'];
    }
    expect(messages).toEqual([
      'cars-master uses the dev storage',
      'cars-master listens on port 0',
    ]);
    await new Promise((done) => server!.close(done));
    server = undefined;
    await rm(dataDir, { recursive: true, force: true });
  });
});
