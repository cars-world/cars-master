<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# @cars-world/cars-master

English | [Deutsch](README.de.md)

[![CI](https://github.com/cars-world/cars-master/actions/workflows/quick_check.yaml/badge.svg)](https://github.com/cars-world/cars-master/actions/workflows/quick_check.yaml)

Master data runtime of the cars example app.

## Motivation

- The cars app keeps its master data in its own domain, apart from sign-in and the browser API
- The runtime holds the heavy dependencies of that domain; it runs as its own server, the container `cars-master`
- Other services reach it over HTTP only
- It starts in a dev variant or a runtime variant, chosen by one
  variable: SQLite and the local file system without any cloud service,
  or Azure SQL Database and Azure Blob Storage, signed in with Microsoft
  Entra ID

## Installation

The package is published to GitHub Packages of the organization
`cars-world`. Map the scope in `.npmrc` and give pnpm a token that may
read packages (`read:packages`):

```ini
@cars-world:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<token>
```

```bash
pnpm add @cars-world/cars-master
```

## Usage

Start a master; an instance passes its name and greeting:

```ts
import { start } from '@cars-world/cars-master';

await start({
  env: { PORT: '3000', CARS_STORAGE: 'dev', CARS_DATA_DIR: './data' },
  name: 'cars-x-master',
  greeting: 'Hello from cars-x-master',
});
```

It prints:

```text
cars-x-master uses the dev storage
cars-x-master listens on port 3000
```

| Request | Answer |
| ------- | ------ |
| `GET /` | the greeting as text |
| `GET /api/hello` | `{"lines":["<greeting>"]}` |
| `GET /health` | `ok` while the process runs; it touches no storage |
| `POST /api/storage/check` | writes a value into the database and the blob storage, reads it back: `{"variant","value","database","blobs"}`, 200 or 500 |

### Storage

| Variable | Variant | Meaning |
| -------- | ------- | ------- |
| `CARS_STORAGE` | both | `dev` (default) or `azure` |
| `CARS_DATA_DIR` | dev | folder of `cars-master.sqlite` and `blobs/`, `./data` by default |
| `CARS_SQL_SERVER` | azure | host of the Azure SQL server |
| `CARS_SQL_DATABASE` | azure | the database, which exists; its identity is `db_owner` |
| `CARS_BLOB_URL` | azure | URL of the storage account |
| `CARS_BLOB_CONTAINER` | azure | the container |
| `AZURE_CLIENT_ID` | azure | client ID of the workload identity, set by AKS |

The runtime variant prepares its schema `cars` with `DbBasics.prepareDb`
of `@rljson/io-mssql` and stores blobs with `BsAzureBlob` of
`@rljson/bs-azure-blob`; the dev variant uses `IoSqliteNode` and `BsFs`.

## Container

Build the container `cars-master` in the registry:

```bash
az acr build --registry crcarsdemo --image cars-master:<version>-<sha> .
```

## Limitations

- Holds no master data yet; the storage check is the only writer

## Documentation

- The guides in [doc/guides](doc/guides)

## Status

Before 1.0 — the API may change between minor versions.

## Contributing

See [doc/guides/develop-guide.md](doc/guides/develop-guide.md).

## License

MIT — see [LICENSE](LICENSE).
