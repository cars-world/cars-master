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
  world: { manufacturers: { count: 2, catalogsPerManufacturer: 2 } },
});
```

Er lauscht sofort, öffnet dann den Speicher und schreibt eine
Beispielwelt von `@rljson/edge` in eine leere Datenbank. Ein Speicher, der
sich nicht öffnet, wird erneut versucht, zuerst nach 2 s, dann jeweils
doppelt so lange, bis 30 s. Ausgabe:

```text
cars-x-master listens on port 3000
cars-x-master uses the dev storage
cars-x-master seeded 2 manufacturers and 8 catalogs
```

`ready(server)` löst auf, wenn der Speicher offen und die Welt da ist.
Ohne `world` gilt `defaultWorldCfg`: zwei Hersteller mit je zwei
Katalogen, zwei Modelljahre je Katalog, nur Marken und Preise.

| Anfrage | Antwort |
| ------- | ------- |
| `GET /` | der Gruß als Text |
| `GET /api/hello` | `{"lines":["<Gruß>"]}` |
| `GET /health` | `ok`, solange der Prozess läuft; berührt keinen Speicher |
| `POST /api/storage/check` | schreibt einen Wert in die Datenbank und den Blob-Speicher und liest ihn zurück: `{"variant","value","database","blobs"}`, 200 oder 500 |
| `GET /api/preview/catalogs` | `{"catalogs":[{"id","manufacturer","modelYear","cars"}]}` der Beispielwelt |
| `GET /api/preview/catalogs/<id>/cars` | `{"catalog","cars"}`, jedes Auto mit `brand`, `model`, `bodyType`, `fuel`, `powerKw`, `amount`, `currency`, `validFrom`, `discountPercent`, `taxIncluded`; 404 für eine unbekannte ID |

Jede Route, die den Speicher braucht, antwortet 503, bis er offen ist.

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

### Hub

Mit `CARS_HUB=on` bedient der Master zusätzlich `@rljson/server` auf
demselben Port, unter dem socket.io-Pfad `/api/socket.io`, auf seiner
eigenen Datenbank und seinem Blob-Speicher. Ein Client von
`@rljson/server` verbindet sich dort und liest, was der Master speichert;
was der Client schreibt, bleibt beim Client, bis der Hub es liest, und
der Hub behält es dann im Speicher des Masters.

| Variable | Bedeutung |
| -------- | --------- |
| `CARS_HUB` | `on` bedient den Hub; sonst aus |
| `CARS_HUB_ROUTE` | flache Route des Hubs, standardmäßig `cars` |
| `CARS_HUB_UPLOAD` | `on` nimmt ganze Uploads an, mit Grenzen; sonst aus |

Mit `CARS_HUB_UPLOAD=on` nimmt der Hub Uploads an, z. B. von
`@rljson/uploader`: Ein Client schreibt Zeilen in Stapeln von höchstens
1000 Zeilen und 900 kB in den Speicher des Masters, darf keine
Tabellendefinition ändern, und eine angekündigte Ref wird erst
weitergegeben, wenn der Speicher alles darunter hat (die Option `upload`
von `@rljson/server`).

`hub(server)` liefert den `Hub`, sobald der Speicher offen ist.

## Container

Den Container `cars-master` in der Registry bauen:

```bash
az acr build --registry crcarsdemo --image cars-master:<version>-<sha> .
```

## Grenzen

- Die Beispielwelt wird einmal in eine leere Datenbank geschrieben; eine
  geänderte `world` ändert eine Datenbank nicht, die schon eine hält
- Die Vorschau-Routen lesen ohne Zugriffskontrolle; sie lesen nur
- Der Hub hat keine Zugriffskontrolle: wer ihn erreicht, liest,
  schreibt Zeilen in den Speicher, auch wenn Uploads aus sind, und lässt den
  Hub seine Daten lesen; nur dort einschalten, wo das vertretbar ist

## Dokumentation

- Die Leitfäden in [doc/guides](doc/guides)

## Stand

Vor 1.0 — die API kann sich zwischen Minor-Versionen ändern.

## Mitwirken

Siehe [doc/guides/develop-guide.md](doc/guides/develop-guide.md).

## Lizenz

MIT — siehe [LICENSE](LICENSE).
