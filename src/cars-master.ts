// @license
// Copyright (c) 2026 Rljson
//
// Use of this source code is governed by terms that can be
// found in the LICENSE file in the root of this package.

import {
  createServer,
  IncomingMessage,
  Server,
  ServerResponse,
} from 'node:http';

import type { Storage } from './storage.ts';

/**
 * Returns the greeting of this package.
 * @returns The line "Hello from cars-master"
 */
export function hello(): string {
  return 'Hello from cars-master';
}

// .............................................................................
/**
 * The master data server.
 *
 * - `GET /` answers its greeting as text
 * - `GET /api/hello` answers `{ lines: string[] }` with its greeting
 * - `GET /health` answers `ok` as long as the process runs; it touches no
 *   storage, so a slow database never restarts the master
 * - `POST /api/storage/check` writes a value into the database and the
 *   blob storage, reads it back and answers what came back
 */
export class CarsMaster {
  /**
   * Creates the server
   * @param storage - The database and the blob storage; without them the
   * storage check answers 503
   * @param greeting - What `GET /` and `GET /api/hello` answer
   */
  constructor(
    readonly storage?: Storage,
    readonly greeting: string = hello(),
  ) {}

  /** Example instance for test purposes */
  static get example(): CarsMaster {
    return new CarsMaster();
  }

  /** The lines `GET /api/hello` answers */
  helloLines(): string[] {
    return [this.greeting];
  }

  /**
   * Answers one request
   * @param req - The incoming request
   * @param res - The response to write
   */
  handle(req: IncomingMessage, res: ServerResponse): void {
    const path = (req.url ?? '/').split('?')[0];

    if (req.method === 'GET' && path === '/health') {
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end('ok');
      return;
    }

    if (req.method === 'GET' && path === '/') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(this.greeting);
      return;
    }

    if (req.method === 'POST' && path === '/api/storage/check') {
      void this._checkStorage(res);
      return;
    }

    if (req.method === 'GET' && path === '/api/hello') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ lines: this.helloLines() }));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  }

  /**
   * Answers the storage check
   * @param res - The response to write
   */
  private async _checkStorage(res: ServerResponse): Promise<void> {
    const json = (status: number, body: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };

    if (!this.storage) {
      json(503, { error: 'no storage' });
      return;
    }

    try {
      const check = await this.storage.check();
      json(check.database && check.blobs ? 200 : 500, check);
    } catch (err) {
      json(500, { variant: this.storage.variant, error: String(err) });
    }
  }

  /**
   * Starts an HTTP server
   * @param port - The port to listen on; 0 picks a free one
   * @returns The listening server
   */
  listen(port: number): Promise<Server> {
    const server = createServer((req, res) => this.handle(req, res));
    return new Promise((resolve) => {
      server.listen(port, () => resolve(server));
    });
  }
}
