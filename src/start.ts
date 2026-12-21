// @license
// Copyright (c) 2025 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { Server } from 'node:http';

import { CarsMaster, hello } from './cars-master.ts';
import { Hub, hubCfg, hubPath } from './hub.ts';
import { type Env, openStorage, type Storage, storageCfg } from './storage.ts';
import { defaultWorldCfg, seedWorld, type WorldCfg } from './world.ts';

/** The port used when the environment sets none */
export const defaultPort = 3000;

/** The first wait before the storage is opened again; doubled up to 30 s */
export const defaultRetryDelayMs = 2000;

/** The longest wait between two attempts to open the storage */
export const maxRetryDelayMs = 30000;

/** How {@link start} starts a master */
export interface StartOptions {
  /**
   * The environment; `PORT` selects the port, `CARS_STORAGE` and the
   * variables of {@link storageCfg} the storage, `CARS_HUB`,
   * `CARS_HUB_ROUTE` and `CARS_HUB_UPLOAD` the hub of {@link hubCfg}.
   * `process.env` by default
   */
  readonly env?: Env;

  /** Where the start messages go; `console.log` by default */
  readonly log?: (message: string) => void;

  /** Opens the storage; {@link openStorage} by default */
  readonly open?: typeof openStorage;

  /** The name in the start messages; `cars-master` by default */
  readonly name?: string;

  /** What `GET /` and `GET /api/hello` answer; {@link hello} by default */
  readonly greeting?: string;

  /**
   * The example world written into an empty database;
   * {@link defaultWorldCfg} by default
   */
  readonly world?: WorldCfg;

  /** The first wait before a failed open is tried again, in ms */
  readonly retryDelayMs?: number;
}

const readyOf = new WeakMap<Server, Promise<Storage | undefined>>();
const hubOf = new WeakMap<Server, Hub>();

/**
 * The hub of a server {@link start} returned, once its storage is open and
 * `CARS_HUB=on`
 * @param server - A server {@link start} returned
 * @returns The hub, or undefined
 */
export function hub(server: Server): Hub | undefined {
  return hubOf.get(server);
}

/**
 * Resolves when the master of a server has opened its storage and seeded
 * its world, or with undefined when the server closed before
 * @param server - A server {@link start} returned
 * @returns The open storage
 */
export function ready(server: Server): Promise<Storage | undefined> {
  return readyOf.get(server) ?? Promise.resolve(undefined);
}

/**
 * Starts a master as its container runs it: listens at once, so `/health`
 * answers while the database is still starting, then opens the storage,
 * tries again until it opens, and writes the example world into an empty
 * database. Until then the routes that need the storage answer 503.
 * With `CARS_HUB=on` it then serves `@rljson/server` on the same port.
 * @param options - Environment, log, storage, name, greeting and world
 * @returns The listening server
 */
export async function start(options: StartOptions = {}): Promise<Server> {
  const {
    env = process.env,
    log = console.log,
    open = openStorage,
    name = 'cars-master',
    greeting = hello(),
    world = defaultWorldCfg,
    retryDelayMs = defaultRetryDelayMs,
  } = options;
  const port = env['PORT'] ? Number(env['PORT']) : defaultPort;
  const cfg = storageCfg(env);
  const hubConfig = hubCfg(env);
  const master = new CarsMaster(undefined, greeting);
  const server = await master.listen(port);
  log(`${name} listens on port ${port}`);

  let closed = false;
  let wake: () => void = () => undefined;
  server.on('close', () => {
    closed = true;
    wake();
    void master.storage?.close();
  });

  const connect = async (): Promise<Storage | undefined> => {
    let delay = retryDelayMs;
    while (!closed) {
      try {
        const storage = await open(cfg);
        if (closed) {
          await storage.close();
          return undefined;
        }
        log(`${name} uses the ${cfg.variant} storage`);
        const seed = await seedWorld(storage.io, world).catch(
          async (err: unknown) => {
            await storage.close();
            throw err;
          },
        );
        log(
          `${name} ${seed.seeded ? 'seeded' : 'found'} ${seed.manufacturers} ` +
            `manufacturers and ${seed.catalogs} catalogs`,
        );
        if (hubConfig.enabled) {
          const started = await Hub.start(
            server,
            storage,
            hubConfig.route,
            hubConfig.upload ? {} : undefined,
          ).catch(async (err: unknown) => {
            await storage.close();
            throw err;
          });
          hubOf.set(server, started);
          log(`${name} serves the hub ${hubConfig.route} at ${hubPath}`);
          if (hubConfig.upload) log(`${name} accepts uploads`);
        }
        master.storage = storage;
        return storage;
      } catch (err) {
        log(
          `${name} could not open its storage, tries again in ` +
            `${delay / 1000} s: ${err instanceof Error ? err.message : err}`,
        );
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, delay);
          wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        delay = Math.min(delay * 2, maxRetryDelayMs);
      }
    }
    return undefined;
  };

  readyOf.set(server, connect());
  return server;
}
