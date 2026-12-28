<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Uploads in den Speicher nehmen

## Motivation

- Der Hub des Masters liest, was ein Client anbietet. Ein Programm, das einen
  Katalog sendet und dann endet, braucht mehr: Der Master muss jede Zeile
  halten, bevor es fertig ist.
- `@rljson/server` kann Uploads annehmen. Der Master soll das anbieten, aber
  nur dort, wo jemand es verlangt hat.

## Strategie

- Ein weiterer Schalter neben `CARS_HUB`, standardmäßig aus.
- Die Option an `@rljson/server` weiterreichen und keine eigenen Regeln
  hinzufügen.
- Beim Start melden, dass Uploads an sind, damit es niemanden überrascht.

## Der Schalter `CARS_HUB_UPLOAD`

- Mit `CARS_HUB_UPLOAD=on` nimmt der Hub Uploads an; jeder andere Wert lässt
  ihn, wie er war. Der Schalter braucht `CARS_HUB=on`.
- Clients schreiben Zeilen in den Speicher des Masters, in Paketen von
  höchstens 1000 Zeilen und 900 kB.
- Ein Client darf die Definition einer vorhandenen Tabelle nicht ändern.
- Ein Ref geht erst dann an andere Clients, wenn der Speicher alles darunter
  hält.
- Der Start meldet `cars-master accepts uploads`.

## Speicher

- Hochgeladene Zeilen liegen in derselben Datenbank wie die Beispielwelt, in
  der Dev-Variante und mit SQL Server.
- Die Vorschau zeigt hochgeladene Kataloge neben denen der Beispielwelt.

## Aktualisierte Abhängigkeiten

- `@rljson/server` hat die neue Option `upload` und antwortet dem Absender,
  was noch fehlt.

## Ergebnis

- Ein lokaler Master nimmt Kataloge in mehreren Versionen an. Drei
  Modelljahre eines Katalogs mit 1000 Autos kommen in deutlich weniger als
  einer Sekunde an.

## Offene Punkte

- Der Hub hat noch keine Zugriffskontrolle, darum bleibt der Schalter auf
  jedem Master aus, den andere erreichen. Auch ohne den Schalter kann ein
  Client Zeilen schreiben, dann ohne Grenzen.
- Der Hersteller eines hochgeladenen Katalogs ist in der Vorschau leer, weil
  hochgeladene Kataloge noch unter keiner Organisation hängen.
