// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { type EConfig, Edge } from '@rljson/edge';
import type { Io } from '@rljson/io';
import type { Json } from '@rljson/json';
import type { Rljson, TableCfg } from '@rljson/rljson';

/** What the example world of a master holds, as `@rljson/edge` takes it */
export type WorldCfg = EConfig;

/**
 * The example world a master seeds when nothing else is given: two
 * manufacturers with two catalogs each, every catalog in two model years,
 * with brands and prices only
 */
export const defaultWorldCfg: WorldCfg = {
  manufacturers: { count: 2, catalogsPerManufacturer: 2 },
  catalogs: { carsPerCatalog: 10, revisions: { count: 1 } },
  layers: { parts: false, cad: false, workshops: false },
};

/** What {@link seedWorld} did */
export interface SeedResult {
  /** False when the database held a world already */
  readonly seeded: boolean;

  /** The number of manufacturers in the database */
  readonly manufacturers: number;

  /** The number of catalogs in the database */
  readonly catalogs: number;
}

/** A catalog as the preview lists it */
export interface CatalogItem {
  /** The ID of the catalog, e.g. `velora-cars-2027` */
  readonly id: string;

  /** The name of its manufacturer, e.g. `Velora AG` */
  readonly manufacturer: string;

  /** The model year, taken from the ID; empty when the ID names none */
  readonly modelYear: string;

  /** The number of cars in this model year */
  readonly cars: number;
}

/** A car of a catalog with its brand and its price */
export interface CarItem {
  readonly id: string;
  readonly brand: string;
  readonly model: string;
  readonly bodyType: string;
  readonly fuel: string;
  readonly powerKw: number;
  readonly amount: number;
  readonly currency: string;
  readonly validFrom: string;
  readonly discountPercent: number;
  readonly taxIncluded: boolean;
}

/** The cars of one catalog */
export interface CatalogCars {
  readonly catalog: CatalogItem;
  readonly cars: CarItem[];
}

type Row = Record<string, unknown> & { _hash: string };

/**
 * Generates the example world and writes it into the database, unless the
 * database holds manufacturers already. The same configuration gives the
 * same rows and hashes on every run.
 * @param io - The database
 * @param cfg - What the world holds
 * @returns What was done and what the database holds
 */
export async function seedWorld(
  io: Io,
  cfg: WorldCfg = defaultWorldCfg,
): Promise<SeedResult> {
  const reader = new WorldReader(io);
  if ((await reader.rows('manufacturers')).length === 0) {
    const { world } = await new Edge(cfg).generate();
    await writeWorld(io, world as unknown as Rljson);
    return { seeded: true, ...(await reader.counts()) };
  }
  return { seeded: false, ...(await reader.counts()) };
}

/**
 * Creates the tables of a world and writes its rows
 * @param io - The database
 * @param world - The world, with its table configurations
 */
async function writeWorld(io: Io, world: Rljson): Promise<void> {
  const cfgs = (world['tableCfgs'] as unknown as { _data: TableCfg[] })._data;
  for (const tableCfg of cfgs) {
    if (tableCfg.key === 'tableCfgs') continue;
    await io.createOrExtendTable({ tableCfg });
  }

  const data: Record<string, unknown> = {};
  for (const [key, table] of Object.entries(world)) {
    const rows = (table as { _data?: unknown[] })?._data;
    if (key !== 'tableCfgs' && rows && rows.length > 0) data[key] = table;
  }
  await io.write({ data: data as Rljson });
}

/**
 * Reads the catalogs and cars of the example world from the database.
 * A later model year stores only its changes over its `base`; the reader
 * follows these chains.
 */
export class WorldReader {
  /**
   * Reads from a database
   * @param io - The database
   */
  constructor(readonly io: Io) {}

  /**
   * All rows of a table; none when the table does not exist
   * @param table - The table
   * @returns The rows
   */
  async rows(table: string): Promise<Row[]> {
    if (!(await this.io.tableExists(table))) return [];
    const result = await this.io.readRows({ table, where: {} });
    return result[table]._data as unknown as Row[];
  }

  /** The number of manufacturers and catalogs */
  async counts(): Promise<{ manufacturers: number; catalogs: number }> {
    return {
      manufacturers: (await this.rows('manufacturers')).length,
      catalogs: (await this.rows('catalogs')).length,
    };
  }

  /**
   * All catalogs, sorted by manufacturer and ID
   * @returns The catalogs
   */
  async catalogs(): Promise<CatalogItem[]> {
    const { catalogs, manufacturers, carIds } = await this._tables();
    return catalogs
      .map((c) => this._catalogItem(c, manufacturers, carIds))
      .sort(
        (a, b) =>
          a.manufacturer.localeCompare(b.manufacturer) ||
          a.id.localeCompare(b.id),
      );
  }

  /**
   * The cars of a catalog with their brands and prices
   * @param catalogId - The ID of the catalog
   * @returns The catalog and its cars; undefined for an unknown ID
   */
  async cars(catalogId: string): Promise<CatalogCars | undefined> {
    const { catalogs, manufacturers, carIds } = await this._tables();
    const catalog = catalogs.find((c) => c['id'] === catalogId);
    if (!catalog) return undefined;

    const layers = catalog['layers'] as Record<string, string>;
    const brandOf = resolveLayer(
      byHash(await this.rows('carBrands')),
      layers['carBrands'],
    );
    const priceOf = resolveLayer(
      byHash(await this.rows('carPrices')),
      layers['carPrices'],
    );
    const brands = byHash(await this.rows('brands'));
    const prices = byHash(await this.rows('prices'));

    const cars = resolveSliceIds(
      byHash(carIds),
      catalog['sliceIdsRow'] as string,
    ).map((id): CarItem => {
      const brand: Record<string, unknown> =
        brands.get(brandOf[id] ?? '') ?? {};
      const price: Record<string, unknown> =
        prices.get(priceOf[id] ?? '') ?? {};
      return {
        id,
        brand: String(brand['brand'] ?? ''),
        model: String(brand['model'] ?? ''),
        bodyType: String(brand['bodyType'] ?? ''),
        fuel: String(brand['fuel'] ?? ''),
        powerKw: Number(brand['powerKw'] ?? 0),
        amount: Number(price['amount'] ?? 0),
        currency: String(price['currency'] ?? ''),
        validFrom: String(price['validFrom'] ?? ''),
        discountPercent: Number(price['discountPercent'] ?? 0),
        taxIncluded: price['taxIncluded'] === true,
      };
    });

    return {
      catalog: this._catalogItem(catalog, manufacturers, carIds),
      cars,
    };
  }

  private async _tables() {
    return {
      catalogs: await this.rows('catalogs'),
      manufacturers: await this.rows('manufacturers'),
      carIds: await this.rows('carIds'),
    };
  }

  private _catalogItem(
    catalog: Row,
    manufacturers: Row[],
    carIds: Row[],
  ): CatalogItem {
    const id = String(catalog['id'] ?? catalog._hash);
    const maker = manufacturers.find((m) =>
      ((m['catalogsRef'] as string[] | undefined) ?? []).includes(
        catalog._hash,
      ),
    );
    return {
      id,
      manufacturer: String(maker?.['name'] ?? ''),
      modelYear: /-(\d{4})$/.exec(id)?.[1] ?? '',
      cars: resolveSliceIds(byHash(carIds), catalog['sliceIdsRow'] as string)
        .length,
    };
  }
}

const byHash = (rows: Row[]): Map<string, Row> =>
  new Map(rows.map((r) => [r._hash, r]));

/**
 * The IDs of a slice ID row: those of its base, without the removed ones,
 * then the added ones
 * @param rows - The rows of the slice ID table by hash
 * @param hash - The row
 * @returns The IDs in their order
 */
export function resolveSliceIds(
  rows: Map<string, Row>,
  hash: string | undefined,
): string[] {
  const row = hash ? rows.get(hash) : undefined;
  if (!row) return [];
  const removed = new Set((row['remove'] as string[] | undefined) ?? []);
  const ids = resolveSliceIds(rows, row['base'] as string | undefined).filter(
    (id) => !removed.has(id),
  );
  for (const id of (row['add'] as string[] | undefined) ?? []) {
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * The component of every slice ID of a layer row, its base included
 * @param rows - The rows of the layer table by hash
 * @param hash - The row
 * @returns Component hash by slice ID
 */
export function resolveLayer(
  rows: Map<string, Row>,
  hash: string | undefined,
): Record<string, string> {
  const row = hash ? rows.get(hash) : undefined;
  if (!row) return {};
  const result = resolveLayer(rows, row['base'] as string | undefined);
  const remove = (row['remove'] as Json | undefined) ?? {};
  for (const id of Object.keys(remove)) delete result[id];
  for (const [id, ref] of Object.entries(
    (row['add'] as Record<string, string> | undefined) ?? {},
  )) {
    if (id !== '_hash') result[id] = ref;
  }
  return result;
}
