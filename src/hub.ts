// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import type { Server as HttpServer } from 'node:http';

import { Route } from '@rljson/rljson';
import { Server, SocketIoBridge, type UploadOptions } from '@rljson/server';
import { Server as SocketIoServer } from 'socket.io';

import type { Env, Storage } from './storage.ts';

/** The path of the socket, below `/api`, so it shares the routes of the API */
export const hubPath = '/api/socket.io';

/** The route of the hub when the environment names none */
export const defaultHubRoute = 'cars';

/** Whether and where a master serves `@rljson/server` */
export interface HubCfg {
  /** Whether the hub is served; `CARS_HUB=on` switches it on */
  readonly enabled: boolean;

  /** The flat route of the hub; `CARS_HUB_ROUTE`, {@link defaultHubRoute} by default */
  readonly route: string;

  /** Whether clients may upload into the storage; `CARS_HUB_UPLOAD=on` */
  readonly upload: boolean;
}

/**
 * Reads the hub of a master from the environment.
 *
 * - `CARS_HUB`: `on` serves the hub, anything else does not
 * - `CARS_HUB_ROUTE`: the flat route of the hub
 * - `CARS_HUB_UPLOAD`: `on` lets clients upload, anything else does not
 * @param env - The environment
 * @returns The hub
 */
export function hubCfg(env: Env): HubCfg {
  return {
    enabled: env['CARS_HUB'] === 'on',
    route: env['CARS_HUB_ROUTE'] || defaultHubRoute,
    upload: env['CARS_HUB_UPLOAD'] === 'on',
  };
}

/**
 * `@rljson/server` on the HTTP server of a master.
 *
 * Clients connect with socket.io at {@link hubPath} and read the database
 * and the blob storage of the master. What a client writes stays on the
 * client until the hub reads it; the hub then keeps it in the storage of
 * the master. The HTTP routes of the master stay as they are.
 *
 * With uploads on, a client writes rows into the storage of the master in
 * bounded batches, and a ref it announces is relayed only once the storage
 * holds everything under it (the option `upload` of `@rljson/server`).
 */
export class Hub {
  private constructor(
    /** The `@rljson/server` of the hub */
    readonly server: Server,
    private readonly _sockets: SocketIoServer,
  ) {}

  /**
   * Serves the hub on a listening HTTP server
   * @param http - The HTTP server of the master
   * @param storage - The database and the blob storage of the master
   * @param route - The flat route of the hub
   * @param upload - The limits of uploads; no uploads when undefined
   * @returns The hub
   */
  static async start(
    http: HttpServer,
    storage: Storage,
    route: string = defaultHubRoute,
    upload?: UploadOptions,
  ): Promise<Hub> {
    const server = new Server(
      Route.fromFlat(route),
      storage.io,
      storage.bs,
      upload ? { upload } : {},
    );
    await server.init();
    const sockets = new SocketIoServer(http, { path: hubPath });
    sockets.on('connection', (socket) => {
      // A client that fails to join is sent away; an unhandled rejection
      // would end the process of the master
      server
        .addSocket(new SocketIoBridge(socket))
        .catch(() => socket.disconnect(true));
    });
    const hub = new Hub(server, sockets);

    // An HTTP server emits `close` only after its last connection ended,
    // and a connected socket never ends by itself: disconnect the clients
    // as soon as the HTTP server is asked to close
    const closeHttp = http.close.bind(http);
    http.close = ((callback?: (err?: Error) => void) => {
      hub.close();
      return closeHttp(callback);
    }) as typeof http.close;

    return hub;
  }

  /**
   * Disconnects the clients, which removes them from the hub, and stops
   * accepting new ones; leaves the storage open
   */
  close(): void {
    this._sockets.disconnectSockets(true);
    this._sockets.removeAllListeners();
    this._sockets.engine.close();
  }
}
