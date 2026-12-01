// @license
// Copyright (c) 2025 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import { Server } from 'node:http';

import { CarsMaster, hello } from './cars-master.ts';
import { type Env, openStorage, storageCfg } from './storage.ts';

/** The port used when the environment sets none */
export const defaultPort = 3000;

/** How {@link start} starts a master */
export interface StartOptions {
  /**
   * The environment; `PORT` selects the port, `CARS_STORAGE` and the
   * variables of {@link storageCfg} the storage. `process.env` by default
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
}

/**
 * Starts a master as its container runs it: opens its storage, then
 * listens
 * @param options - Environment, log, storage, name and greeting
 * @returns The listening server
 */
export async function start(options: StartOptions = {}): Promise<Server> {
  const {
    env = process.env,
    log = console.log,
    open = openStorage,
    name = 'cars-master',
    greeting = hello(),
  } = options;
  const port = env['PORT'] ? Number(env['PORT']) : defaultPort;
  const cfg = storageCfg(env);
  const storage = await open(cfg);
  log(`${name} uses the ${cfg.variant} storage`);
  const server = await new CarsMaster(storage, greeting).listen(port);
  server.on('close', () => void storage.close());
  log(`${name} listens on port ${port}`);
  return server;
}
