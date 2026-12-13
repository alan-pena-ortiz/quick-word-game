# @qwg/client

React 19 + Vite + TypeScript web client for Quick Word Game (see `docs/DESIGN.md`). It is a thin
renderer of the per-player `RoomView` the server pushes in `room:state`; all game rules and timing
live on the server.

## Local development

```bash
# from the repo root
pnpm install
pnpm --filter @qwg/server dev      # Socket.IO server on http://localhost:3001
pnpm --filter @qwg/client dev      # http://localhost:5173
```

The server must allow the client origin, e.g. `CORS_ORIGIN=http://localhost:5173,http://localhost:4173`.

Other scripts (`pnpm --filter @qwg/client <script>`):

| Script      | What it does                                |
| ----------- | ------------------------------------------- |
| `typecheck` | `tsc` with no emit                          |
| `test`      | Vitest + jsdom + Testing Library            |
| `build`     | Typecheck, then production build to `dist/` |
| `preview`   | Serves `dist/` on http://localhost:4173     |

## Environment variables

Copy `.env.example` to `.env.local` and adjust:

| Variable          | Default                 | Description                                      |
| ----------------- | ----------------------- | ------------------------------------------------ |
| `VITE_SERVER_URL` | `http://localhost:3001` | Base URL of the game server (no trailing slash). |

`VITE_*` variables are inlined at build time, so changing it requires a rebuild/redeploy.

## Deploy to Vercel

1. Import the repository in Vercel.
2. **Root Directory:** `apps/client` (enable "Include files outside the root directory", needed for
   the `@qwg/shared` workspace package).
3. **Framework preset:** Vite. **Install command:** `pnpm install` (Vercel detects pnpm from the
   lockfile). **Build command:** `pnpm build`. **Output directory:** `dist`.
4. Set `VITE_SERVER_URL` (e.g. `https://qwg-server.onrender.com`) for Production and Preview.
5. Set the server's `CORS_ORIGIN` to the Vercel URL.

`vercel.json` rewrites every route without a file extension (e.g. `/s/:code`) to `/index.html`
and serves `/assets/*` with a one-year immutable cache; `index.html` and `sw.js` are always
revalidated.

## How it works

- `src/lib/identity.ts`: `{ playerId, name }` in `localStorage` (`qwg.player`); asked once.
- `src/game/GameProvider.tsx`: owns the socket (`auth: { playerId, name }`). On every (re)connect
  it syncs the clock with 5 `time:ping`s (lowest RTT wins, `src/lib/clock.ts`) and re-emits
  `room:join` for the room in the URL. `room:state` replaces the view; actions are plain emits.
- `src/pages/RoomPage.tsx`: picks the screen from `view.phase`. Countdowns use server timestamps
  (`phaseEndsAt`, `answering.answerStartsAt/answerEndsAt`) converted with the clock offset.
- `src/components/RoundScreen.tsx`: PICKING, COUNTDOWN and ANSWERING share one component so the
  answer input is the same DOM node in all three. Tapping a letter focuses it (inside the user
  gesture, which iOS requires to open the keyboard), so the keyboard is already up when typing
  starts. Typing is ignored until `answerStartsAt` (the input is not `readOnly`, which would hide
  the iOS keyboard). If no letter was tapped, tapping anywhere on the countdown focuses it.
  Whatever is typed is auto-submitted when the local timer reaches 0.
- `src/hooks/useVisualViewport.ts`: mirrors `visualViewport.height` into `--app-height` so the
  layout fits above the on-screen keyboard.
- All UI copy lives in `src/strings.ts` (Spanish).
- PWA via `vite-plugin-pwa`: precaches only the static shell, `navigateFallback` to
  `index.html`, no runtime caching (the server's `/socket.io` and `/health` are never cached).

## Test ids (for e2e)

`name-input`, `name-submit`, `create-room`, `room-link`, `copy-link-button`, `share-button`,
`letter-A` … `letter-Ñ`, `answer-input`, `answer-submit`, `your-letter`, `countdown-number`,
`reveal-card-<playerId>` (with `data-valid="true|false"`), `play-again`, `ready-status`,
`phase` (with `data-phase`), `room-full`, `room-not-found`, `opponent-disconnected`, `toast`,
`rename-button`.
