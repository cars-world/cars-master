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

import { CarsMaster, hello } from '../src/cars-master';
import { Storage } from '../src/storage';
import { seedWorld } from '../src/world';

const memStorage = async () => {
  const io = await IoMem.example();
  await io.init();
  return new Storage('dev', io, new BsMem());
};

describe('CarsMaster', () => {
  let server: Server | undefined;

  afterEach(() => {
    server?.close();
    server = undefined;
  });

  const call = async (bff: CarsMaster, method: string, path: string) => {
    server = await bff.listen(0);
    const { port } = server.address() as AddressInfo;
    return fetch(`http://localhost:${port}${path}`, { method });
  };

  describe('hello()', () => {
    it('returns the greeting of cars-master', () => {
      expect(hello()).toBe('Hello from cars-master');
    });
  });

  describe('helloLines()', () => {
    it('holds its greeting', () => {
      expect(CarsMaster.example.helloLines()).toEqual([hello()]);
    });
  });

  describe('GET /api/hello', () => {
    it('answers the lines as json', async () => {
      const res = await call(CarsMaster.example, 'GET', '/api/hello?x=1');
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('application/json');
      expect(await res.json()).toEqual({
        lines: [hello()],
      });
    });
  });

  describe('GET /', () => {
    it('answers the greeting as text', async () => {
      const res = await call(new CarsMaster(undefined, 'Hi'), 'GET', '/');
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('Hi');
    });
  });

  describe('GET /health', () => {
    it('answers ok', async () => {
      const res = await call(new CarsMaster(), 'GET', '/health');
      expect(res.status).toBe(200);
      expect(await res.text()).toBe('ok');
    });
  });

  describe('POST /api/storage/check', () => {
    it('answers what came back from the storage', async () => {
      const master = new CarsMaster(await memStorage());
      const res = await call(master, 'POST', '/api/storage/check');
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        variant: 'dev',
        database: true,
        blobs: true,
      });
    });

    it('answers 500 when a value does not come back', async () => {
      const storage = await memStorage();
      storage.check = async () => ({
        variant: 'dev',
        value: 'v',
        database: true,
        blobs: false,
      });
      const res = await call(
        new CarsMaster(storage),
        'POST',
        '/api/storage/check',
      );
      expect(res.status).toBe(500);
      expect((await res.json()).blobs).toBe(false);
    });

    it('answers 500 with the error of the storage', async () => {
      const storage = await memStorage();
      storage.check = async () => {
        throw new Error('no connection');
      };
      const res = await call(
        new CarsMaster(storage),
        'POST',
        '/api/storage/check',
      );
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        variant: 'dev',
        error: 'Error: no connection',
      });
    });

    it('answers 503 without storage', async () => {
      const res = await call(new CarsMaster(), 'POST', '/api/storage/check');
      expect(res.status).toBe(503);
    });
  });

  describe('GET /api/preview/…', () => {
    const seeded = async () => {
      const storage = await memStorage();
      await seedWorld(storage.io, {
        manufacturers: { count: 1, catalogsPerManufacturer: 1 },
        catalogs: { carsPerCatalog: 3, revisions: { count: 0 } },
        layers: { parts: false, cad: false, workshops: false },
      });
      return new CarsMaster(storage);
    };

    it('lists the catalogs', async () => {
      const res = await call(await seeded(), 'GET', '/api/preview/catalogs');
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        catalogs: [
          {
            id: 'velora-cars-2026',
            manufacturer: 'Velora AG',
            modelYear: '2026',
            cars: 3,
          },
        ],
      });
    });

    it('answers the cars of a catalog', async () => {
      const res = await call(
        await seeded(),
        'GET',
        '/api/preview/catalogs/velora-cars-2026/cars',
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.catalog.id).toBe('velora-cars-2026');
      expect(body.cars).toHaveLength(3);
    });

    it('answers 404 for an unknown catalog', async () => {
      const res = await call(
        await seeded(),
        'GET',
        '/api/preview/catalogs/nope/cars',
      );
      expect(res.status).toBe(404);
    });

    it('answers 503 without storage', async () => {
      const res = await call(new CarsMaster(), 'GET', '/api/preview/catalogs');
      expect(res.status).toBe(503);
    });

    it('answers 500 with the error of the database', async () => {
      const storage = await memStorage();
      storage.io.tableExists = async () => {
        throw new Error('gone');
      };
      const res = await call(
        new CarsMaster(storage),
        'GET',
        '/api/preview/catalogs',
      );
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({ error: 'Error: gone' });
    });
  });

  describe('other requests', () => {
    it('answer 404 for an unknown path', async () => {
      const res = await call(new CarsMaster(), 'GET', '/nope');
      expect(res.status).toBe(404);
    });

    it('answer 404 for another method', async () => {
      const res = await call(new CarsMaster(), 'POST', '/api/hello');
      expect(res.status).toBe(404);
    });
  });

  describe('handle()', () => {
    it('treats a request without url as /', () => {
      let status = 0;
      const res = {
        writeHead: (s: number) => (status = s),
        end: () => undefined,
      };
      new CarsMaster().handle({ method: 'GET' } as never, res as never);
      expect(status).toBe(200);
    });
  });
});
