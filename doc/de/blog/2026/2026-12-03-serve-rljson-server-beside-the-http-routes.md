<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# @rljson/server neben den HTTP-Routen bedienen

## Motivation

- Der Master beantwortete nur HTTP-Routen; Clients von `@rljson/server`,
  etwa Programme, die Rljson-Daten synchronisieren oder hochladen,
  erreichten seine Daten nicht
- Seine Datenbank und sein Blob-Speicher sind schon Rljson-Speicher: `Io`
  und `Bs`

## Strategie

- `@rljson/server` auf demselben HTTP-Server und Port bedienen, per
  Konfiguration eingeschaltet, ohne die HTTP-Routen zu berühren
- Den Socket unter `/api` legen, wo die HTTP-Routen ohnehin erreicht
  werden

## Der Hub

- `CARS_HUB=on` startet einen `Hub`, sobald der Speicher offen ist: einen
  `Server` von `@rljson/server` 0.5.1 auf `Io` und `Bs` des Masters,
  erreichbar mit socket.io unter `/api/socket.io`
- `CARS_HUB_ROUTE` nennt seine flache Route, standardmäßig `cars`;
  `hub(server)` liefert den Hub
- Das Schließen des HTTP-Servers trennt zuerst die Clients des Hubs,
  damit es nicht auf ihre Sockets wartet

## Was ein Client tun kann

- Lesen, was der Master speichert: die Lesezugriffe des Hubs beginnen im
  eigenen `Io` des Masters
- Was ein Client schreibt, bleibt beim Client, bis der Hub es liest; der
  Hub behält es dann im Speicher des Masters

## Aktualisierte Abhängigkeiten

- Neu: `@rljson/server` 0.5.1 und `socket.io` 4.8.4; `socket.io-client`
  für die Tests
- `@rljson/io` 0.0.92, `@rljson/bs` 0.1.4, `@rljson/io-sqlite-node`
  1.0.14, `@rljson/bs-fs` 0.2.3

## Offene Punkte

- Der Hub hat noch keine Zugriffskontrolle; er ist nur dort gedacht, wo
  das vertretbar ist
