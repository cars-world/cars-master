<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Seed an example car world and preview its catalogs

## Motivation

- The master kept its data in its storage, but held no data of its own:
  the storage check was the only writer
- An example world with catalogs and cars makes the data of the master
  visible and gives the routes to come something to read
- Right after a rollout the database may not answer for a while; the
  master failed and was restarted up to three times

## Strategy

- Generate the world with `@rljson/edge` 0.0.3: manufacturers, catalogs
  in two model years, cars with brands and prices
- Write it once into an empty database, in its Rljson tables
- Read it with two read-only routes
- Listen first and open the storage in the background

## Listen first, then open the storage

- `start()` listens at once; `/health` answers while the database starts
- A storage that does not open is tried again, after 2 s, then twice as
  long each time, up to 30 s
- Routes that need the storage answer 503 until it is open
- `ready(server)` resolves when the storage is open and the world exists

## The example world

- `start({ world })` takes an `EConfig` of `@rljson/edge`;
  `defaultWorldCfg` holds two manufacturers with two catalogs each
- `seedWorld(io, cfg)` creates the tables and writes the rows, unless the
  database holds manufacturers already
- The same configuration gives the same rows and hashes on every run

## The preview routes

- `GET /api/preview/catalogs`: id, manufacturer, model year, number of
  cars
- `GET /api/preview/catalogs/<id>/cars`: every car with brand, model,
  body type, fuel, power and price
- A later model year stores only its changes over its `base`;
  `WorldReader` follows these chains

## Dependency updates

- New: `@rljson/edge` 0.0.3, the example data generator

## Open Points

- The preview routes read without access control; routes with a guard
  are to replace them
- A changed `world` does not change a database that holds one already
