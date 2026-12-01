// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { beforeEach, describe, expect, it } from 'vitest';

import { IoMem } from '@rljson/io';

import {
  defaultWorldCfg,
  resolveLayer,
  resolveSliceIds,
  seedWorld,
  type WorldCfg,
  WorldReader,
} from '../src/world';

const smallWorld: WorldCfg = {
  manufacturers: { count: 2, catalogsPerManufacturer: 1 },
  catalogs: { carsPerCatalog: 4, revisions: { count: 1 } },
  layers: { parts: false, cad: false, workshops: false },
};

const row = (hash: string, fields: Record<string, unknown>) => ({
  _hash: hash,
  ...fields,
});

describe('seedWorld()', () => {
  let io: IoMem;

  beforeEach(async () => {
    io = new IoMem();
    await io.init();
    await io.isReady();
  });

  it('writes the default world into an empty database', async () => {
    expect(await seedWorld(io)).toEqual({
      seeded: true,
      manufacturers: 2,
      catalogs: 8,
    });
    expect(defaultWorldCfg.manufacturers?.count).toBe(2);
  });

  it('leaves a database with a world alone', async () => {
    await seedWorld(io, smallWorld);
    expect(await seedWorld(io, defaultWorldCfg)).toEqual({
      seeded: false,
      manufacturers: 2,
      catalogs: 4,
    });
  });
});

describe('WorldReader', () => {
  let reader: WorldReader;

  beforeEach(async () => {
    const io = new IoMem();
    await io.init();
    await io.isReady();
    await seedWorld(io, smallWorld);
    reader = new WorldReader(io);
  });

  it('reads no rows of a missing table', async () => {
    expect(await reader.rows('nothing')).toEqual([]);
  });

  it('lists the catalogs by manufacturer and ID', async () => {
    const catalogs = await reader.catalogs();
    expect(catalogs.map((c) => c.id)).toEqual([
      'velora-cars-2026',
      'velora-cars-2027',
      'yarant-cars-2026',
      'yarant-cars-2027',
    ]);
    expect(catalogs[0]).toEqual({
      id: 'velora-cars-2026',
      manufacturer: 'Velora AG',
      modelYear: '2026',
      cars: 4,
    });
    expect(catalogs[1].cars).toBeGreaterThan(4);
  });

  it('reads the cars of a later model year with those of its base', async () => {
    const first = await reader.cars('velora-cars-2026');
    const second = await reader.cars('velora-cars-2027');
    expect(first!.cars).toHaveLength(4);
    expect(second!.catalog.modelYear).toBe('2027');
    expect(second!.cars.map((c) => c.id).slice(0, 4)).toEqual(
      first!.cars.map((c) => c.id),
    );

    const car = first!.cars[0];
    expect(car.id).toBe('velora-cars-000001');
    expect(car.brand).toBe('Velora');
    expect(typeof car.model).toBe('string');
    expect(car.powerKw).toBeGreaterThan(0);
    expect(car.amount).toBeGreaterThan(0);
    expect(car.currency).toBe('EUR');
    expect(typeof car.taxIncluded).toBe('boolean');
  });

  it('answers undefined for an unknown catalog', async () => {
    expect(await reader.cars('nope')).toBeUndefined();
  });

  it('fills what a catalog row leaves out', async () => {
    const io = new IoMem();
    await io.init();
    const bare = new WorldReader(io);
    bare.rows = async (table: string) =>
      table === 'catalogs'
        ? [row('h1', { layers: {} }), row('h2', { id: 'x', layers: {} })]
        : [];
    expect(await bare.catalogs()).toEqual([
      { id: 'h1', manufacturer: '', modelYear: '', cars: 0 },
      { id: 'x', manufacturer: '', modelYear: '', cars: 0 },
    ]);
    expect(await bare.cars('x')).toEqual({
      catalog: { id: 'x', manufacturer: '', modelYear: '', cars: 0 },
      cars: [],
    });
  });

  it('fills a car without brand or price', async () => {
    const io = new IoMem();
    await io.init();
    const bare = new WorldReader(io);
    bare.rows = async (table: string) =>
      table === 'catalogs'
        ? [row('c', { id: 'x', sliceIdsRow: 's', layers: {} })]
        : table === 'carIds'
          ? [row('s', { add: ['car-1'] })]
          : table === 'manufacturers'
            ? [row('m', {})]
            : [];
    expect((await bare.cars('x'))!.cars).toEqual([
      {
        id: 'car-1',
        brand: '',
        model: '',
        bodyType: '',
        fuel: '',
        powerKw: 0,
        amount: 0,
        currency: '',
        validFrom: '',
        discountPercent: 0,
        taxIncluded: false,
      },
    ]);
  });
});

describe('resolveSliceIds()', () => {
  it('applies base, remove and add in order', () => {
    const rows = new Map([
      ['a', row('a', { add: ['1', '2', '3'] })],
      ['b', row('b', { base: 'a', remove: ['2'], add: ['4', '1'] })],
      ['c', row('c', { base: 'b' })],
    ]);
    expect(resolveSliceIds(rows, 'b')).toEqual(['1', '3', '4']);
    expect(resolveSliceIds(rows, 'c')).toEqual(['1', '3', '4']);
    expect(resolveSliceIds(rows, 'missing')).toEqual([]);
    expect(resolveSliceIds(rows, undefined)).toEqual([]);
  });
});

describe('resolveLayer()', () => {
  it('applies base, remove and add', () => {
    const rows = new Map([
      ['a', row('a', { add: { '1': 'x', '2': 'y', _hash: 'h' } })],
      ['b', row('b', { base: 'a', remove: { '2': 'y' }, add: { '3': 'z' } })],
      ['c', row('c', { base: 'b' })],
    ]);
    expect(resolveLayer(rows, 'b')).toEqual({ '1': 'x', '3': 'z' });
    expect(resolveLayer(rows, 'c')).toEqual({ '1': 'x', '3': 'z' });
    expect(resolveLayer(rows, undefined)).toEqual({});
  });
});
