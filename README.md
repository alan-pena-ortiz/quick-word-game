# Quick Word Game

A two-player party game: each player secretly picks a letter for the other, then both have 3 seconds to type a word starting with their letter. Answers are revealed at the same time.

See [docs/DESIGN.md](docs/DESIGN.md) for the full design.

## Structure

| Path              | Description                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `apps/client`     | React + Vite PWA, deployed to Vercel ([README](apps/client/README.md))                                     |
| `apps/server`     | Node + Socket.IO authoritative game server, deployed to Render or Fly.io ([README](apps/server/README.md)) |
| `packages/shared` | Alphabet, answer validation, constants and the typed event protocol                                        |
| `e2e`             | Playwright test with two players                                                                           |

## Development

Requires Node 22+ and pnpm 10 (`corepack enable`).

```sh
pnpm install
pnpm dev          # server on :3001, client on :5173
```

## Checks

```sh
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test         # unit + integration tests (Vitest)
pnpm build
pnpm e2e          # requires `pnpm build` first
```
