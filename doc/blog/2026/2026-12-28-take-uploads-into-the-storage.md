<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Take uploads into the storage

## Motivation

- The hub of the master reads what a client offers, but a program that sends
  a catalog and then ends needs more: the master has to hold every row
  before it is done.
- `@rljson/server` can take uploads. The master should offer that, but only
  where somebody asked for it.

## Strategy

- One more switch beside `CARS_HUB`, off by default.
- Pass the option on to `@rljson/server` and add no rules of our own.
- Say at the start that uploads are on, so nobody is surprised by it.

## The switch `CARS_HUB_UPLOAD`

- `CARS_HUB_UPLOAD=on` makes the hub take uploads; any other value leaves it
  as it was. It needs `CARS_HUB=on`.
- Clients write rows into the storage of the master in batches of at most
  1000 rows and 900 kB.
- A client may not change the definition of a table that exists.
- A ref is passed on to other clients only once the storage holds everything
  under it.
- The start prints `cars-master accepts uploads`.

## Storage

- Uploaded rows go into the same database as the example world, in the dev
  variant and with SQL Server.
- The preview lists uploaded catalogs beside those of the example world.

## Dependency updates

- `@rljson/server` has the new option `upload` and answers the sender with
  what is still missing.

## Result

- A local master takes catalogs in several versions. Three model years of a
  catalog of 1000 cars arrive in well under a second.

## Open Points

- The hub has no access control yet, so the switch stays off on every master
  that others can reach. A client can write rows also without the switch, then
  without limits.
- The manufacturer of an uploaded catalog is empty in the preview, because
  uploaded catalogs do not hang below an organization yet.
