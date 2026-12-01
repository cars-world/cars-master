// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type { Bs } from '@rljson/bs';
import { BsAzureBlob } from '@rljson/bs-azure-blob';
import { BsFs } from '@rljson/bs-fs';
import type { Io } from '@rljson/io';
import { DbBasics, entraCfg, IoMssql } from '@rljson/io-mssql';
import { IoSqliteNode } from '@rljson/io-sqlite-node';
import type { TableCfg } from '@rljson/rljson';

import { resolve } from 'node:path';

/** The environment the storage is read from */
export type Env = Record<string, string | undefined>;

/**
 * The dev variant: SQLite and the local file system, no cloud service
 */
export interface DevStorageCfg {
  readonly variant: 'dev';

  /** The folder for the SQLite file and the blobs */
  readonly dataDir: string;
}

/**
 * The runtime variant: Azure SQL Database and Azure Blob Storage, signed
 * in with Microsoft Entra ID
 */
export interface AzureStorageCfg {
  readonly variant: 'azure';

  /** Host name of the SQL server */
  readonly sqlServer: string;

  /** The database, which exists already */
  readonly sqlDatabase: string;

  /** The schema of the master in the database */
  readonly sqlSchema: string;

  /** URL of the blob container */
  readonly containerUrl: string;

  /** Client ID of the identity; else `AZURE_CLIENT_ID` of the environment */
  readonly clientId?: string;
}

/** The storage of a master, chosen by `CARS_STORAGE` */
export type StorageCfg = DevStorageCfg | AzureStorageCfg;

/** The schema of the master in its SQL database */
export const sqlSchema = 'cars';

/**
 * Reads the storage of a master from the environment.
 *
 * - `CARS_STORAGE`: `dev` (default) or `azure`
 * - dev: `CARS_DATA_DIR`, the folder for the data, `./data` by default
 * - azure: `CARS_SQL_SERVER`, `CARS_SQL_DATABASE`, `CARS_BLOB_URL` (the
 *   account), `CARS_BLOB_CONTAINER`, and optionally `AZURE_CLIENT_ID`
 * @param env - The environment
 * @returns The storage
 */
export function storageCfg(env: Env): StorageCfg {
  const variant = env['CARS_STORAGE'] ?? 'dev';

  if (variant === 'dev') {
    return {
      variant,
      dataDir: resolve(env['CARS_DATA_DIR'] ?? './data'),
    };
  }

  if (variant === 'azure') {
    const required = (key: string): string => {
      const value = env[key];
      if (!value) throw new Error(`CARS_STORAGE=azure needs ${key}`);
      return value;
    };
    const blobUrl = required('CARS_BLOB_URL').replace(/\/+$/, '');
    return {
      variant,
      sqlServer: required('CARS_SQL_SERVER'),
      sqlDatabase: required('CARS_SQL_DATABASE'),
      sqlSchema,
      containerUrl: `${blobUrl}/${required('CARS_BLOB_CONTAINER')}`,
      clientId: env['AZURE_CLIENT_ID'] || undefined,
    };
  }

  throw new Error(`CARS_STORAGE must be dev or azure, not ${variant}`);
}

/** The table the storage check writes to */
export const checkTableCfg: TableCfg = {
  key: 'carsStorageCheck',
  type: 'components',
  isHead: false,
  isRoot: false,
  isShared: true,
  columns: [
    { key: '_hash', type: 'string', titleShort: '_hash', titleLong: 'Hash' },
    {
      key: 'value',
      type: 'string',
      titleShort: 'Value',
      titleLong: 'Value written by the storage check',
    },
  ],
};

/** What {@link Storage.check} wrote and read back */
export interface StorageCheck {
  /** `dev` or `azure` */
  readonly variant: StorageCfg['variant'];

  /** The value written */
  readonly value: string;

  /** Whether the database gave the value back */
  readonly database: boolean;

  /** Whether the blob storage gave the value back */
  readonly blobs: boolean;
}

/**
 * The database and the blob storage of a master
 */
export class Storage {
  /**
   * Holds the stores of a master
   * @param variant - `dev` or `azure`
   * @param io - The database
   * @param bs - The blob storage
   */
  constructor(
    readonly variant: StorageCfg['variant'],
    readonly io: Io,
    readonly bs: Bs,
  ) {}

  /**
   * Writes a value into the database and the blob storage and reads it
   * back.
   * @param value - The value; a time stamp by default
   * @returns What was written and whether it came back
   */
  async check(
    value = `check ${new Date().toISOString()}`,
  ): Promise<StorageCheck> {
    await this.io.createOrExtendTable({ tableCfg: checkTableCfg });
    await this.io.write({
      data: {
        [checkTableCfg.key]: { _type: 'components', _data: [{ value }] },
      },
    });
    const rows = await this.io.readRows({
      table: checkTableCfg.key,
      where: { value },
    });
    const database = rows[checkTableCfg.key]._data.length === 1;

    const { blobId } = await this.bs.setBlob(value);
    const { content } = await this.bs.getBlob(blobId);
    const blobs = content.toString('utf8') === value;

    return { variant: this.variant, value, database, blobs };
  }

  /** Closes the database */
  async close(): Promise<void> {
    await this.io.close();
  }
}

/** Creates the blob storage of the runtime variant */
export type MakeAzureBs = (cfg: AzureStorageCfg) => Bs;

/**
 * Signs in to the blob container with Microsoft Entra ID
 * @param cfg - The runtime variant
 * @returns The blob storage
 */
export const azureBs: MakeAzureBs = (cfg) =>
  BsAzureBlob.withEntra({
    containerUrl: cfg.containerUrl,
    clientId: cfg.clientId,
  });

/**
 * Opens the storage of a master. The runtime variant prepares its schema
 * in the database first; it creates neither a database nor a login.
 * @param cfg - The storage
 * @param makeAzureBs - Creates the blob storage of the runtime variant
 * @returns The open storage
 */
export async function openStorage(
  cfg: StorageCfg,
  makeAzureBs: MakeAzureBs = azureBs,
): Promise<Storage> {
  if (cfg.variant === 'dev') {
    const io = new IoSqliteNode();
    io.dbFileName = resolve(cfg.dataDir, 'cars-master.sqlite');
    await io.init();
    await io.isReady();
    return new Storage('dev', io, new BsFs(resolve(cfg.dataDir, 'blobs')));
  }

  const sqlCfg = entraCfg({
    server: cfg.sqlServer,
    database: cfg.sqlDatabase,
    clientId: cfg.clientId,
  });
  await new DbBasics().prepareDb(sqlCfg, cfg.sqlDatabase, cfg.sqlSchema);
  const io = new IoMssql(sqlCfg, cfg.sqlSchema);
  await io.init();
  await io.isReady();
  return new Storage('azure', io, makeAzureBs(cfg));
}
