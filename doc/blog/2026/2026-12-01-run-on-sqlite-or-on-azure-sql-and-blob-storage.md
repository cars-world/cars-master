<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Run on SQLite or on Azure SQL and Blob Storage

## Motivation

- The master shall keep its data: on a laptop without any cloud service,
  in the cluster in Azure SQL Database and Azure Blob Storage
- One parameter chooses, nothing else differs (req-structure-var)
- The masters of both sides shall share this code instead of copying it

## Strategy

- `CARS_STORAGE` chooses the variant; `dev` is the default
- The variants are made of `@rljson` packages: `io-sqlite-node` and
  `bs-fs`, or `io-mssql` 0.1.0 and `bs-azure-blob` 0.1.1
- The instance repos call `start()` with their name and greeting
- The package goes to GitHub Packages of `cars-world`

## The two variants

```mermaid
flowchart LR
  env["CARS_STORAGE"] -->|dev| dev["IoSqliteNode<br/>BsFs in CARS_DATA_DIR"]
  env -->|azure| az["prepareDb + IoMssql (entraCfg)<br/>BsAzureBlob.withEntra"]
```

- dev: `cars-master.sqlite` and `blobs/` in `CARS_DATA_DIR`, `./data`
  by default
- azure: the schema `cars` in the database the master owns; no
  database, no login is created; the identity comes from the workload
  identity of the pod

## Checking the storage

- `POST /api/storage/check` writes a value into the table
  `carsStorageCheck` and as a blob, reads both back and answers what
  came back
- `GET /health` stays free of the storage: it is also the liveness probe,
  and a slow database shall not restart the master

## The package

- Published to GitHub Packages; reading it needs a token with
  `read:packages`
- The build keeps the dependencies external: 8 kB instead of 3 MB
- TypeScript 6 loads no `@types/node` by itself; `tsconfig.json` names it
- 32 tests, the dev variant on a real SQLite file, the runtime variant
  with in-memory stores; coverage 100 %

## Open Points

- The runtime variant is proved on `dev` after the release
- Master data itself: the following phase
