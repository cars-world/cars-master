// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { BsAzureBlob } from '@rljson/bs-azure-blob';
import { BsMem } from '@rljson/bs';
import { IoMem } from '@rljson/io';

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mssql = vi.hoisted(() => ({
  prepareDb: vi.fn(async () => [] as string[]),
  ioArgs: [] as unknown[][],
}));

vi.mock('@rljson/io-mssql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@rljson/io-mssql')>();
  return {
    ...original,
    DbBasics: class {
      prepareDb = mssql.prepareDb;
    },
    IoMssql: function (...args: unknown[]) {
      mssql.ioArgs.push(args);
      return new IoMem();
    },
  };
});

import {
  type AzureStorageCfg,
  azureBs,
  checkTableCfg,
  openStorage,
  Storage,
  storageCfg,
} from '../src/storage.ts';

const azureEnv = {
  CARS_STORAGE: 'azure',
  CARS_SQL_SERVER: 'sql-x.database.windows.net',
  CARS_SQL_DATABASE: 'sqldb-x',
  CARS_BLOB_URL: 'https://stx.blob.core.windows.net/',
  CARS_BLOB_CONTAINER: 'dev',
  AZURE_CLIENT_ID: '11111111-2222-3333-4444-555555555555',
};

describe('storageCfg()', () => {
  it('is the dev variant in ./data by default', () => {
    expect(storageCfg({})).toEqual({
      variant: 'dev',
      dataDir: resolve('./data'),
    });
  });

  it('takes the folder of the dev variant from CARS_DATA_DIR', () => {
    expect(
      storageCfg({ CARS_STORAGE: 'dev', CARS_DATA_DIR: '/tmp/x' }),
    ).toEqual({ variant: 'dev', dataDir: '/tmp/x' });
  });

  it('reads the runtime variant from the CARS_ variables', () => {
    expect(storageCfg(azureEnv)).toEqual({
      variant: 'azure',
      sqlServer: 'sql-x.database.windows.net',
      sqlDatabase: 'sqldb-x',
      sqlSchema: 'cars',
      containerUrl: 'https://stx.blob.core.windows.net/dev',
      clientId: '11111111-2222-3333-4444-555555555555',
    });
  });

  it('leaves the identity to the environment without AZURE_CLIENT_ID', () => {
    const cfg = storageCfg({ ...azureEnv, AZURE_CLIENT_ID: '' });
    expect((cfg as AzureStorageCfg).clientId).toBeUndefined();
  });

  it('names a missing variable of the runtime variant', () => {
    expect(() =>
      storageCfg({ ...azureEnv, CARS_SQL_DATABASE: undefined }),
    ).toThrow('CARS_STORAGE=azure needs CARS_SQL_DATABASE');
  });

  it('refuses an unknown variant', () => {
    expect(() => storageCfg({ CARS_STORAGE: 'cloud' })).toThrow(
      'CARS_STORAGE must be dev or azure, not cloud',
    );
  });
});

describe('openStorage()', () => {
  let dataDir: string;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'cars-master-'));
    mssql.prepareDb.mockClear();
    mssql.ioArgs.length = 0;
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true });
  });

  it('opens SQLite and the local file system in the dev variant', async () => {
    const storage = await openStorage({ variant: 'dev', dataDir });
    expect(storage.variant).toBe('dev');

    const check = await storage.check('written in dev');
    expect(check).toEqual({
      variant: 'dev',
      value: 'written in dev',
      database: true,
      blobs: true,
    });
    await storage.close();

    // The data stays in the folder: a second start reads it
    const again = await openStorage({ variant: 'dev', dataDir });
    const rows = await again.io.readRows({
      table: checkTableCfg.key,
      where: { value: 'written in dev' },
    });
    expect(rows[checkTableCfg.key]._data).toHaveLength(1);
    expect(await again.bs.listBlobs()).toMatchObject({
      blobs: [{ size: 'written in dev'.length }],
    });
    await again.close();
  });

  it('prepares the schema and signs in with Entra ID in the runtime variant', async () => {
    const cfg = storageCfg(azureEnv) as AzureStorageCfg;
    const bs = new BsMem();
    const makeBs = vi.fn(() => bs);

    const storage = await openStorage(cfg, makeBs);

    const sqlCfg = {
      server: 'sql-x.database.windows.net',
      database: 'sqldb-x',
      port: 1433,
      options: { encrypt: true, trustServerCertificate: false },
      authentication: {
        type: 'azure-active-directory-default',
        options: { clientId: '11111111-2222-3333-4444-555555555555' },
      },
    };
    expect(mssql.prepareDb).toHaveBeenCalledWith(sqlCfg, 'sqldb-x', 'cars');
    expect(mssql.ioArgs).toEqual([[sqlCfg, 'cars']]);
    expect(makeBs).toHaveBeenCalledWith(cfg);
    expect(storage.variant).toBe('azure');
    expect(storage.bs).toBe(bs);
    expect((await storage.check('written in azure')).database).toBe(true);
    await storage.close();
  });
});

describe('azureBs()', () => {
  it('signs in to the container with Entra ID', () => {
    const bs = azureBs(storageCfg(azureEnv) as AzureStorageCfg);
    expect(bs).toBeInstanceOf(BsAzureBlob);
    expect((bs as BsAzureBlob).container.url).toBe(
      'https://stx.blob.core.windows.net/dev',
    );
  });
});

describe('Storage.check()', () => {
  it('writes a time stamp by default', async () => {
    const storage = new Storage('dev', await IoMem.example(), new BsMem());
    await storage.io.init();
    const { value } = await storage.check();
    expect(value).toMatch(/^check \d{4}-\d{2}-\d{2}T/);
  });

  it('reports a value that does not come back', async () => {
    const io = await IoMem.example();
    await io.init();
    vi.spyOn(io, 'readRows').mockResolvedValue({
      [checkTableCfg.key]: { _type: 'components', _data: [] },
    } as never);
    const bs = new BsMem();
    vi.spyOn(bs, 'getBlob').mockResolvedValue({
      content: Buffer.from('something else'),
    } as never);

    const check = await new Storage('dev', io, bs).check('lost');
    expect(check).toMatchObject({ database: false, blobs: false });
  });
});
