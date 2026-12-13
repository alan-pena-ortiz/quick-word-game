# @qwg/server

Node + Socket.IO game server for Quick Word Game. Rooms live in memory; the
server is the time authority for every round (see `docs/DESIGN.md`).

## Layout

```
src/
  index.ts              entry point: config, listen, graceful shutdown
  server.ts             HTTP server (GET /health) + Socket.IO setup
  config.ts             environment variables
  game/engine.ts        GameRoom: pure room/round state machine (injectable clock/timers/random)
  rooms/RoomStore.ts    storage interface + periodic cleanup of expired rooms
  rooms/MemoryRoomStore.ts
  net/handlers.ts       Socket.IO events <-> engine, zod validation, limits
build.mjs               esbuild bundle -> dist/index.js
```

## Local development

From the repository root:

```sh
pnpm install
pnpm --filter @qwg/server dev        # tsx watch, http://localhost:3001
pnpm --filter @qwg/server test       # vitest (engine unit tests + one socket integration test)
pnpm --filter @qwg/server typecheck
pnpm --filter @qwg/server build      # bundles to apps/server/dist/index.js
node apps/server/dist/index.js       # run the production bundle
curl http://localhost:3001/health    # {"status":"ok"}
```

The bundle includes `@qwg/shared` (TypeScript source in the workspace); all
other dependencies (`socket.io`, `zod`, `nanoid`) stay external and are loaded
from `node_modules`.

## Environment variables

| Variable                  | Default                 | Description                                                                                                           |
| ------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `PORT`                    | `3001`                  | HTTP/WebSocket port. Render and Fly set or forward it.                                                                |
| `CORS_ORIGIN`             | `http://localhost:5173` | Allowed client origin(s), comma-separated. `*` allows any (not for prod).                                             |
| `ROOM_TTL_MINUTES`        | `30`                    | Rooms with nobody connected for this long are deleted. Rooms whose last player leaves on purpose are deleted at once. |
| `RECONNECT_GRACE_SECONDS` | `30`                    | How long a disconnected player's seat is kept before it is released.                                                  |
| `TRUSTED_PROXY_HOPS`      | `1`                     | Proxies that append to `X-Forwarded-For` (0 = use the socket address).                                                |
| `MAX_CONNECTIONS_PER_IP`  | `20`                    | Simultaneous sockets allowed from one IP.                                                                             |
| `MAX_ROOMS`               | `5000`                  | Global cap on active rooms (bounds memory use).                                                                       |
| `NODE_ENV`                | `development`           | `development`, `production` or `test`.                                                                                |

`CORS_ORIGIN` is enforced both for HTTP CORS headers and for the `Origin` of
Socket.IO connections (including WebSocket upgrades). Clients that send no
`Origin` header (non-browser clients) are allowed.

## Protocol notes

- Handshake `auth` must be `{ playerId: <UUID>, name: string }`; otherwise the
  connection is refused with `INVALID_AUTH`.
- Every payload is validated with zod. Acknowledgements are
  `{ ok: true, data }` or `{ ok: false, error: { code, message? } }`. When an
  event is sent without an ack callback, errors are emitted as `room:error`.
- After every change each player receives their own `room:state`. Views never
  contain the opponent's pick before `COUNTDOWN` or the opponent's answer
  before `REVEAL`.
- A socket that connects with a `playerId` that still holds a seat is
  re-attached automatically and receives `room:state`; `room:join` with the
  same `playerId` also reclaims the seat.
- Picks can be changed while `PICKING`. Only the first answer counts; repeated
  `round:answer` calls are acknowledged with `ok: true` and ignored.
- The first `round:ready` moves `REVEAL` to `READY_CHECK`; when both players
  are ready (and connected), a new round starts at `PICKING`.
- A disconnect or leave during `PICKING`/`COUNTDOWN`/`ANSWERING` emits
  `round:cancelled` and returns to `WAITING_PLAYERS`; the round restarts at
  `PICKING` when both players are connected again.
- `time:ping` acks with the server's epoch ms for clock-offset estimation.
- Limits: ~20 events per second per socket (`RATE_LIMITED`), at most 10 active
  rooms created per IP and `MAX_ROOMS` in total (`TOO_MANY_ROOMS`), and at most
  `MAX_CONNECTIONS_PER_IP` open sockets per IP (handshake rejected with
  `TOO_MANY_CONNECTIONS`).
- Client IP: Render and Fly append the address they saw to `X-Forwarded-For`,
  so the server takes the entry `TRUSTED_PROXY_HOPS` from the **right**.
  Entries further left are written by the client and are ignored, because
  trusting them lets anyone bypass the per-IP limits.
- Player identity: the handshake `playerId` is a secret bearer id. Views only
  contain a random per-room public id for each seat, so an opponent never
  learns the secret and cannot take over another player's seat.
- On `SIGTERM`/`SIGINT` the server closes all sockets and the HTTP server, then
  exits (forced after 10 s).

## Docker

The image is built from the repository root so the workspace is in context:

```sh
docker build -f apps/server/Dockerfile -t qwg-server .
docker run --rm -p 3001:3001 -e CORS_ORIGIN=http://localhost:5173 qwg-server
```

It installs production dependencies only, runs as the non-root `node` user and
listens on `PORT` (default 3001).

## Deploying to Render

1. Push the repository to GitHub.
2. In Render choose **New → Blueprint** and select the repository. Render reads
   `render.yaml` at the repo root: a Docker web service built from
   `apps/server/Dockerfile` with the root as context, health check `/health`
   and a single instance.
3. Set `CORS_ORIGIN` to the Vercel URL of the client when prompted (it is
   declared with `sync: false`, so it is never stored in the repository).
4. Use the service URL (e.g. `https://qwg-server.onrender.com`) as
   `VITE_SERVER_URL` in the Vercel project and redeploy the client.

The free plan sleeps after inactivity; the client pings `/health` on load to
wake it up.

## Migrating to Fly.io

No code changes are needed; everything is configured with environment
variables.

1. Install `flyctl` and log in: `fly auth login`.
2. Create the app once (edit `app` and `primary_region` in
   `apps/server/fly.toml` first if needed):
   `fly apps create qwg-server`
3. Set the client origin:
   `fly secrets set CORS_ORIGIN=https://<your-client>.vercel.app --config apps/server/fly.toml`
4. Deploy from the repository root:
   `fly deploy . --config apps/server/fly.toml --dockerfile apps/server/Dockerfile`
5. Make sure only one machine runs (rooms are in memory):
   `fly scale count 1 --config apps/server/fly.toml`. The config keeps it
   always on (`auto_stop_machines = "off"`, `min_machines_running = 1`).
6. Check `https://<app>.fly.dev/health`, then change `VITE_SERVER_URL` in
   Vercel to the Fly URL and redeploy the client.

## Scaling later

`RoomStore` is the seam for a Redis-backed store. Running more than one
instance additionally needs the Socket.IO Redis adapter and sticky sessions;
until then keep a single instance on every platform.
