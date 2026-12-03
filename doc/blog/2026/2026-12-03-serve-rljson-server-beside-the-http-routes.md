<!--
@license
Copyright (c) rljson

Use of this source code is governed by terms that can be
found in the LICENSE file in the root of this package.
-->

# Serve @rljson/server beside the HTTP routes

## Motivation

- The master answered HTTP routes only; clients of `@rljson/server`, such
  as programs that sync or upload Rljson data, could not reach its data
- Its database and blob storage are already Rljson stores: `Io` and `Bs`

## Strategy

- Serve `@rljson/server` on the same HTTP server and port, switched on by
  configuration, without touching the HTTP routes
- Put the socket below `/api`, where the HTTP routes are reached anyway

## The hub

- `CARS_HUB=on` starts a `Hub` once the storage is open: a `Server` of
  `@rljson/server` 0.5.1 on the master's `Io` and `Bs`, reached with
  socket.io at `/api/socket.io`
- `CARS_HUB_ROUTE` names its flat route, `cars` by default;
  `hub(server)` returns the hub
- Closing the HTTP server first disconnects the clients of the hub, so it
  does not wait for their sockets

## What a client can do

- Read what the master stores: the hub's reads cascade from the master's
  own `Io`
- What a client writes stays on the client until the hub reads it; the
  hub then keeps it in the master's storage

## Dependency updates

- New: `@rljson/server` 0.5.1 and `socket.io` 4.8.4; `socket.io-client`
  for the tests
- `@rljson/io` 0.0.92, `@rljson/bs` 0.1.4, `@rljson/io-sqlite-node`
  1.0.14, `@rljson/bs-fs` 0.2.3

## Open Points

- The hub has no access control yet; it is meant only where that is
  acceptable
