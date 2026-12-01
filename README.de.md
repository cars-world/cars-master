<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# @cars-world/cars-master

[English](README.md) | Deutsch

[![CI](https://github.com/cars-world/cars-master/actions/workflows/quick_check.yaml/badge.svg)](https://github.com/cars-world/cars-master/actions/workflows/quick_check.yaml)

Stammdaten-Runtime der cars-Beispiel-App.

## Motivation

- Die cars-App hält ihre Stammdaten in einer eigenen Domäne, getrennt von Anmeldung und Browser-API
- Die Runtime trägt die schweren Abhängigkeiten dieser Domäne; sie läuft als eigener Server, der Container `cars-master`
- Andere Dienste erreichen sie nur über HTTP
- Sie startet in einer Dev-Variante oder einer Runtime-Variante, gewählt
  über eine Variable: SQLite und das lokale Dateisystem ohne Cloud-Dienst,
  oder Azure SQL Database und Azure Blob Storage, angemeldet mit Microsoft
  Entra ID

## Installation

Das Paket liegt in GitHub Packages der Organisation `cars-world`. Den
Scope in `.npmrc` zuordnen und pnpm ein Token geben, das Pakete lesen
darf (`read:packages`):

```ini
@cars-world:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=<token>
```

```bash
pnpm add @cars-world/cars-master
```

## Verwendung

Einen Master starten; eine Instanz übergibt ihren Namen und ihren Gruß:

```ts
import { start } from '@cars-world/cars-master';

await start({
  env: { PORT: '3000', CARS_STORAGE: 'dev', CARS_DATA_DIR: './data' },
  name: 'cars-x-master',
  greeting: 'Hello from cars-x-master',
});
```

Ausgabe:

```text
cars-x-master uses the dev storage
cars-x-master listens on port 3000
```

| Anfrage | Antwort |
| ------- | ------- |
| `GET /` | der Gruß als Text |
| `GET /api/hello` | `{"lines":["<Gruß>"]}` |
| `GET /health` | `ok`, solange der Prozess läuft; berührt keinen Speicher |
| `POST /api/storage/check` | schreibt einen Wert in die Datenbank und den Blob-Speicher und liest ihn zurück: `{"variant","value","database","blobs"}`, 200 oder 500 |

### Speicher

| Variable | Variante | Bedeutung |
| -------- | -------- | --------- |
| `CARS_STORAGE` | beide | `dev` (Standard) oder `azure` |
| `CARS_DATA_DIR` | dev | Ordner für `cars-master.sqlite` und `blobs/`, standardmäßig `./data` |
| `CARS_SQL_SERVER` | azure | Host des Azure-SQL-Servers |
| `CARS_SQL_DATABASE` | azure | die bestehende Datenbank; ihre Identität ist `db_owner` |
| `CARS_BLOB_URL` | azure | URL des Speicherkontos |
| `CARS_BLOB_CONTAINER` | azure | der Container |
| `AZURE_CLIENT_ID` | azure | Client-ID der Workload Identity, von AKS gesetzt |

Die Runtime-Variante bereitet ihr Schema `cars` mit `DbBasics.prepareDb`
aus `@rljson/io-mssql` vor und speichert Blobs mit `BsAzureBlob` aus
`@rljson/bs-azure-blob`; die Dev-Variante nutzt `IoSqliteNode` und
`BsFs`.

## Container

Den Container `cars-master` in der Registry bauen:

```bash
az acr build --registry crcarsdemo --image cars-master:<version>-<sha> .
```

## Grenzen

- Enthält noch keine Stammdaten; nur die Speicherprüfung schreibt

## Dokumentation

- Die Leitfäden in [doc/guides](doc/guides)

## Stand

Vor 1.0 — die API kann sich zwischen Minor-Versionen ändern.

## Mitwirken

Siehe [doc/guides/develop-guide.md](doc/guides/develop-guide.md).

## Lizenz

MIT — siehe [LICENSE](LICENSE).
