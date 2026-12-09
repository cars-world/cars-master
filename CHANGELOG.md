# Changelog

## Unreleased

- Take uploads with `CARS_HUB_UPLOAD=on`: the hub runs with the option
  `upload` of `@rljson/server`, bounded batches into the storage and a
  ref relayed only once the storage holds everything under it
- Serve `@rljson/server` 0.5.1 with `CARS_HUB=on`: a `Hub` on the same
  port at `/api/socket.io`, on the database and blob storage of the
  master, beside the HTTP routes; `CARS_HUB_ROUTE` names its route,
  `hub(server)` returns it
- Listen before the storage opens: `/health` answers at once, the routes
  that need the storage answer 503 until it is open; a storage that does
  not open is tried again, from 2 s up to 30 s between attempts;
  `ready(server)` resolves when it is open
- Write an example world of `@rljson/edge` 0.0.3 into an empty database:
  `start({ world })`, `defaultWorldCfg`, `seedWorld`
- `GET /api/preview/catalogs` and `GET /api/preview/catalogs/<id>/cars`
  read the catalogs and the cars with brands and prices; `WorldReader`
  follows the model years along their `base`
- Start in a dev or a runtime variant, chosen by `CARS_STORAGE`: SQLite
  (`@rljson/io-sqlite-node`) and the local file system (`@rljson/bs-fs`)
  in `CARS_DATA_DIR`, or Azure SQL Database (`@rljson/io-mssql` with
  `entraCfg` and `prepareDb`) and Azure Blob Storage
  (`@rljson/bs-azure-blob`), signed in with Microsoft Entra ID
- `POST /api/storage/check` writes a value into the database and the blob
  storage and reads it back; `GET /` answers the greeting
- `start(options)` takes the environment, the log, the name and the
  greeting of an instance; `CarsMaster` takes its storage and greeting
- Published to GitHub Packages; the build keeps the dependencies external
- `tsconfig.json` names the Node.js types, which TypeScript 6 no longer
  loads by default

- Move the repository to the GitHub organization `cars-world` and
  rename the package to `@cars-world/cars-master`
- Rename the package to `@rljson/cars-master`: `CarsMasterRuntime` is
  now `CarsMaster`, `carsMasterRuntimeVersion` is `carsMasterVersion`,
  and the build writes `dist/cars-master.js`, which the container starts
- Add `hello()`, the greeting of this package
- Add `CarsMasterRuntime`, an HTTP server with `GET /api/hello` and
  `GET /health`, and `start()`
- Add the Dockerfile of the container `cars-master`
- Keep the package private, off npm
