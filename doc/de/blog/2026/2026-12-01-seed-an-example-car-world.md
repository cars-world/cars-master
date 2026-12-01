<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Eine Beispielwelt mit Autos anlegen und ihre Kataloge zeigen

## Motivation

- Der Master hielt seine Daten in seinem Speicher, aber keine eigenen
  Daten: die Speicherprüfung war der einzige Schreiber
- Eine Beispielwelt mit Katalogen und Autos macht die Daten des Masters
  sichtbar und gibt kommenden Routen etwas zu lesen
- Direkt nach einem Rollout antwortet die Datenbank manchmal eine Weile
  nicht; der Master scheiterte und wurde bis zu drei Mal neu gestartet

## Strategie

- Die Welt mit `@rljson/edge` 0.0.3 erzeugen: Hersteller, Kataloge in
  zwei Modelljahren, Autos mit Marken und Preisen
- Sie einmal in eine leere Datenbank schreiben, in ihren Rljson-Tabellen
- Sie mit zwei Routen lesen, die nur lesen
- Zuerst lauschen und den Speicher im Hintergrund öffnen

## Zuerst lauschen, dann den Speicher öffnen

- `start()` lauscht sofort; `/health` antwortet, während die Datenbank
  startet
- Ein Speicher, der sich nicht öffnet, wird erneut versucht, nach 2 s,
  dann jeweils doppelt so lange, bis 30 s
- Routen, die den Speicher brauchen, antworten 503, bis er offen ist
- `ready(server)` löst auf, wenn der Speicher offen und die Welt da ist

## Die Beispielwelt

- `start({ world })` nimmt eine `EConfig` von `@rljson/edge`;
  `defaultWorldCfg` hält zwei Hersteller mit je zwei Katalogen
- `seedWorld(io, cfg)` legt die Tabellen an und schreibt die Zeilen,
  außer die Datenbank hält schon Hersteller
- Dieselbe Konfiguration ergibt bei jedem Lauf dieselben Zeilen und Hashes

## Die Vorschau-Routen

- `GET /api/preview/catalogs`: ID, Hersteller, Modelljahr, Anzahl der
  Autos
- `GET /api/preview/catalogs/<id>/cars`: jedes Auto mit Marke, Modell,
  Karosserie, Kraftstoff, Leistung und Preis
- Ein späteres Modelljahr speichert nur seine Änderungen gegenüber seiner
  `base`; `WorldReader` folgt diesen Ketten

## Aktualisierte Abhängigkeiten

- Neu: `@rljson/edge` 0.0.3, der Beispieldaten-Generator

## Offene Punkte

- Die Vorschau-Routen lesen ohne Zugriffskontrolle; Routen mit einem
  Guard sollen sie ersetzen
- Eine geänderte `world` ändert keine Datenbank, die schon eine hält
