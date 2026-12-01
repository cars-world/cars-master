<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Auf SQLite oder auf Azure SQL und Blob Storage laufen

## Motivation

- Der Master soll seine Daten halten: auf einem Laptop ohne Cloud-Dienst,
  im Cluster in Azure SQL Database und Azure Blob Storage
- Ein Parameter entscheidet, sonst unterscheidet sich nichts
  (req-structure-var)
- Die Master beider Seiten sollen diesen Code teilen statt ihn zu kopieren

## Strategie

- `CARS_STORAGE` wählt die Variante; `dev` ist der Standard
- Die Varianten bestehen aus `@rljson`-Paketen: `io-sqlite-node` und
  `bs-fs`, oder `io-mssql` 0.1.0 und `bs-azure-blob` 0.1.1
- Die Instanz-Repos rufen `start()` mit ihrem Namen und Gruß auf
- Das Paket kommt in GitHub Packages von `cars-world`

## Die beiden Varianten

```mermaid
flowchart LR
  env["CARS_STORAGE"] -->|dev| dev["IoSqliteNode<br/>BsFs in CARS_DATA_DIR"]
  env -->|azure| az["prepareDb + IoMssql (entraCfg)<br/>BsAzureBlob.withEntra"]
```

- dev: `cars-master.sqlite` und `blobs/` in `CARS_DATA_DIR`,
  standardmäßig `./data`
- azure: das Schema `cars` in der Datenbank, die dem Master gehört; es
  entsteht keine Datenbank und kein Login; die Identität kommt von der
  Workload Identity des Pods

## Den Speicher prüfen

- `POST /api/storage/check` schreibt einen Wert in die Tabelle
  `carsStorageCheck` und als Blob, liest beides zurück und meldet, was
  zurückkam
- `GET /health` bleibt frei vom Speicher: es ist auch die Liveness-Probe,
  und eine langsame Datenbank soll den Master nicht neu starten

## Das Paket

- In GitHub Packages veröffentlicht; zum Lesen braucht es ein Token mit
  `read:packages`
- Der Build lässt die Abhängigkeiten extern: 8 kB statt 3 MB
- TypeScript 6 lädt `@types/node` nicht mehr von selbst;
  `tsconfig.json` nennt es
- 32 Tests, die Dev-Variante auf einer echten SQLite-Datei, die
  Runtime-Variante mit Speichern im Arbeitsspeicher; Abdeckung 100 %

## Offene Punkte

- Die Runtime-Variante wird nach der Veröffentlichung auf `dev` belegt
- Die Stammdaten selbst: die nächste Phase
