# Quick Word Game — Design Document and Implementation Plan

> Version 1.0 · Status: **specification only, no code yet**.
> Working name: _Quick Word Game_ (final name and domain are pending).

**Language convention:** everything code-related (source, comments, identifiers, commit messages, docs, READMEs, PR text) is written in **English**. The game's user-facing UI copy is in Spanish (see decision 5 in section 2); it lives in a single i18n-ready strings file, so it is separate from code.

---

## 1. Summary

A web game for **two players**. Each player secretly picks a letter for the other. At the same time, each receives their letter and has **3 seconds** to type a word starting with it. When time is up, both answers are revealed. The goal is laughter: seeing what people come up with under extreme time pressure.

**Out of scope for v1:** checking that the word really exists, scoring, accounts, leaderboards, free-form chat, spectators, database.

---

## 2. Decisions

| Topic                   | Decision                                                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Real time               | WebSockets (Socket.IO) with our own Node server; the server is the time authority                                                           |
| Frontend                | React + Vite + TypeScript, **mobile-first**                                                                                                 |
| Backend                 | Node + TypeScript + Socket.IO, **in-memory** rooms                                                                                          |
| Hosting                 | Frontend on **Vercel**; server on **Render**, packaged with Docker and configured via environment variables so it can migrate to **Fly.io** |
| Repository              | Monorepo: `client`, `server`, `shared` (shared types and rules)                                                                             |
| Identity                | Name in `localStorage` + anonymous `playerId` (UUID). No signup, no password                                                                |
| Username                | 2–20 characters, duplicates allowed, editable via an icon                                                                                   |
| Alphabet                | Spanish, **27 letters** (A–Z + Ñ)                                                                                                           |
| Letter selection        | Each player picks the opponent's letter, secretly and simultaneously. If a player does not pick, a random letter is assigned                |
| Rounds                  | Unlimited; each round has a winner (see 4.2), no running score                                                                              |
| Round pacing            | Pick (5 s) → 3-2-1 countdown → type (3 s) → reveal                                                                                          |
| Answer input            | A single field per round (not a free chat)                                                                                                  |
| Validation              | Only that the word starts with the letter (case- and accent-insensitive; Ñ ≠ N)                                                             |
| Invalid or empty answer | The first word sent ends the round: a right one wins, a wrong one hands the win to the opponent; the other card shows "no answer"           |
| Latency                 | Server accepts up to 3 s + 700 ms grace                                                                                                     |
| Next round              | Both players press "Play again"                                                                                                             |
| Invitation              | One unique link per room, max 2 players; full room → message + "Create my room"                                                             |
| Disconnection           | Auto-reconnect with a 30 s grace period; the round in progress is cancelled                                                                 |
| Moderation              | None on answers; length limits and HTML escaping only                                                                                       |
| v1 extras               | Native "Share" button + copy link; installable PWA                                                                                          |
| Tests                   | Vitest (game engine) + one two-player e2e test with Playwright                                                                              |
| Target scale            | Tens to hundreds of simultaneous games on one server; state layer behind an interface so it can move to Redis                               |

### Assumptions I made (confirm or correct)

1. Only a word the player sends on purpose (Enter or the send button) counts. When time runs out, whatever is typed but not sent is discarded; there is no auto-submit, because the first word sent decides the round.
2. A "word" is any text of 1–30 characters whose first character matches the letter (a single letter or several words are allowed).
3. On reveal, each player sees which letter the other chose for them and which letter they chose.
4. A room is deleted as soon as its last player leaves it on purpose (the leave button, or creating another room). A room emptied by disconnects is kept for 30 minutes, so players can come back.
5. UI copy is Spanish only.
6. Sounds and vibration are out of v1 (not selected).

---

## 3. User experience

### 3.1 Screens

1. **Welcome (first visit only):** asks for the name. It is then stored and never asked again.
2. **Home:** greeting with the name (✏️ icon to edit it) and a **"Create room"** button.
3. **Waiting room:** room link, **"Share"** and **"Copy link"** buttons, and a "Waiting for your friend…" indicator.
4. **Pick a letter:** 27-letter keyboard. Text: "Pick the letter for _Andrea_". 5 s bar. The chosen letter is highlighted while waiting for the other player.
5. **3-2-1 countdown:** the received letter stays a mystery: a big "?" and "¡Tu letra aparecerá aquí!" take its place. The letter appears exactly when the countdown reaches 0, using the synced clock, so it does not wait for the server's `ANSWERING` update. The server still sends the letter at `COUNTDOWN` so it is on the phone in time; hiding it is a presentation choice, not a secret.
6. **Type (3 s):** big letter, focused input, countdown ring.
7. **Reveal:** a headline with the result ("🏆 ¡Ganaste!", "🏆 ¡Ganó Andrea!" or "⏰ ¡Se acabó el tiempo!") and why; two cards with the word that ended the round (✅/❌), "no answer" for the other player, a 🏆 and a yellow border on the winner's card, and "_Alan_ chose **K** for _Andrea_". Confetti when you win.
8. **Between rounds:** **"Play again"** button with the state "Waiting for _Andrea_…".
9. **Special states:** connecting (Render may be waking up), room full, opponent disconnected (retrying for 30 s), room expired.

### 3.2 Wireframes (mobile)

```
 PICK A LETTER                TYPE                        REVEAL
┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
│ Pick the letter  │   │        ⏱ 2       │   │   Round 3        │
│ for Andrea   ▓▓▓░│   │                  │   │ ┌──────────────┐ │
│                  │   │        K         │   │ │ Alan     ✅  │ │
│ A B C D E F G    │   │                  │   │ │ "Koala"      │ │
│ H I J K L M N    │   │ ┌──────────────┐ │   │ └──────────────┘ │
│ Ñ O P Q R S T    │   │ │ kil|         │ │   │ ┌──────────────┐ │
│ U V W X Y Z      │   │ └──────────────┘ │   │ │ Andrea   ❌  │ │
│                  │   │                  │   │ │ "Mesa"       │ │
│ ✔ You picked K   │   │                  │   │ └──────────────┘ │
└──────────────────┘   └──────────────────┘   │ [ Play again ]   │
                                              └──────────────────┘
```

### 3.3 Visual direction (party game)

- Vivid gradient background; rounded cards with soft shadows.
- Large, rounded typography (e.g. _Fredoka_ or _Baloo 2_), **self-hosted** via `@fontsource` (no CDN dependency).
- Base palette: purple `#6C4DFF`, pink `#FF4D8D`, yellow `#FFC93C`, teal `#2ED3B7`, dark background `#1B1033`, light text.
- Received letter is huge (≥ 40 % of viewport height). Entrance animations and a "punch" effect on the 3-2-1 countdown; light confetti when both answers are valid.
- Respect `prefers-reduced-motion`.
- Touch targets ≥ 44 px; AA contrast; the answer input must never be covered by the mobile keyboard (`visualViewport`).

---

## 4. Game rules

### 4.1 Normalization and validation

A pure function in `shared`, used by the server (authority) and the client (preview only):

```
normalize(text) = text.trim()
firstLetter(text):
  c = first character, lowercased
  if c is 'ñ' → 'Ñ'
  else → c with diacritics stripped (á→a, ü→u, é→e…), uppercased
isValid(text, letter) = length between 1 and 30 and firstLetter(text) == letter
```

Important: `Ñ` must be handled **before** stripping diacritics, because `NFD` decomposes it into `N` + tilde and would break the rule.

### 4.2 Round state machine

```
WAITING_PLAYERS ──(2 connected)──▶ PICKING ──(both picked or 5 s)──▶ COUNTDOWN (3 s)
        ▲                                                                  │
        │                                                                  ▼
   READY_CHECK ◀─────────────────── REVEAL ◀─(first word or 3 s + 0.7 s)── ANSWERING
        │
        └──(both press "Play again")──▶ PICKING
```

Rules:

- If a player does not pick within 5 s: a random letter is assigned for the opponent (it may repeat the previous round's letter).
- `ANSWERING` lasts exactly 3,000 ms from `answerStartsAt`; the server closes it at 3,700 ms at the latest.
- **The first word sent ends the round for both players**, at once:
  - if it starts with the sender's letter, the **sender wins** (`VALID_WORD`);
  - if it does not, the **opponent wins**, even without having written anything (`INVALID_WORD`);
  - if nobody sends a word before 3,700 ms, **nobody wins** (`TIME_UP`).
- "First" means first to reach the server. A word that arrives after the round ended is ignored and acknowledged as ok, so the slower player sees no error. Two words sent at the same moment: exactly one decides and both players see the same result.
- An empty or blank word is rejected (`INVALID_PAYLOAD`) and does not end the round.
- `RoomView.outcome` carries `{ reason, endedBy, winner }` with public ids in `REVEAL` and `READY_CHECK`; `AnswerView.answered` tells the word that ended the round from the player who did not get to send one.
- If someone disconnects during `PICKING`, `COUNTDOWN` or `ANSWERING`, the round is cancelled and returns to `PICKING` on reconnect. In `REVEAL` or `READY_CHECK` nothing happens.

### 4.3 Playing against the computer

- "Play against the computer" on the home screen creates a room with `vsBot: true`. The server seats a computer player ("Compu 🤖") in the second seat, so the round starts at once without an invite link.
- The computer player lives inside the room (`GameRoom.addBot`): it has no socket, is always connected, and its id (`bot:<uuid>`) can never match a handshake id, which must be a UUID.
- Its moves are room timers that run only during a round: it picks a random letter after 0.8–2.5 s, answers 1.5–2.9 s after typing starts with a right word from a per-letter list (`botWords.ts`), so a person who sends a right word faster beats it, and presses "Play again" 1.2 s after the reveal. With no person acting, the room stops at `READY_CHECK`; it never plays rounds on its own.
- It does not count as a person: the room is deleted when the person leaves, and it expires 30 min after the person disconnects. A room with the computer is full, so nobody else can join it.

---

## 5. Architecture

```
 Phone / PC ── HTTPS ──▶ Vercel (React + Vite, static, PWA)
     │
     └────── WSS ──────▶ Render (Node + Socket.IO)  ── in-memory rooms
                              └─ GET /health  (wake-up and monitoring)
```

### 5.1 Monorepo layout (pnpm workspaces)

```
quick-word-game/
├─ apps/
│  ├─ client/            # React + Vite + vite-plugin-pwa
│  │  ├─ src/{pages,components,hooks,lib,styles}
│  │  └─ vercel.json     # SPA rewrite: /s/:code → index.html
│  └─ server/
│     ├─ src/
│     │  ├─ index.ts           # HTTP + Socket.IO + /health
│     │  ├─ config.ts          # reads environment variables
│     │  ├─ rooms/RoomStore.ts # interface
│     │  ├─ rooms/MemoryRoomStore.ts
│     │  ├─ game/engine.ts     # state machine (pure, injectable clock)
│     │  └─ net/handlers.ts    # events ↔ engine
│     └─ Dockerfile            # portable: Render and Fly.io
├─ packages/
│  └─ shared/            # event types, alphabet, normalize/validate, constants
├─ docs/DESIGN.md
├─ .github/workflows/ci.yml
├─ pnpm-workspace.yaml
└─ README.md
```

### 5.2 Render ↔ Fly.io portability

- Everything is configured through environment variables: `PORT`, `CORS_ORIGIN` (the Vercel URL), `NODE_ENV`. On the client: `VITE_SERVER_URL`.
- A single `Dockerfile` with no platform dependencies. Render can use it ("Docker") or `pnpm start`; Fly.io uses `fly launch` and a minimal `fly.toml` (`internal_port = PORT`, health check `/health`, **a single machine** while rooms are in memory).
- Migrating = deploy to Fly, change `VITE_SERVER_URL` in Vercel and redeploy. No code changes.
- Render's free plan sleeps after inactivity: the home page calls `fetch(/health)` on load and shows "Connecting…" if it takes long.

### 5.3 State and scaling

- `RoomStore` is an interface (`get`, `create`, `delete`, `listExpired`). v1 uses `MemoryRoomStore`.
- To grow: a Redis implementation plus the Socket.IO adapter, with sticky sessions. Not needed in v1.
- Timers live on the server (`setTimeout`) and the engine takes an **injectable clock** so it can be tested without waiting.
- Cleanup: a room is deleted at once when its last seat is released; a periodic task deletes rooms with nobody connected for 30 min.

### 5.4 Identity and session

- First visit: a `playerId` (UUID) is generated and stored with the name in `localStorage` (`qwg.player`).
- On connect, the client sends `{ playerId, name }`. The server binds the socket to the player; if they were already in a room, they are re-attached (reconnection).
- This is not authentication: anyone who knows a `playerId` could impersonate it. Acceptable in v1 (no data or money at stake).

---

## 6. Event protocol (Socket.IO, typed in `shared`)

**Client → Server**

| Event              | Payload            | When                                         |
| ------------------ | ------------------ | -------------------------------------------- |
| `room:create`      | `{ name, vsBot? }` | "Create room" or "Play against the computer" |
| `room:join`        | `{ code, name }`   | Opening `/s/:code`                           |
| `player:rename`    | `{ name }`         | Editing the name                             |
| `round:pickLetter` | `{ letter }`       | `PICKING` phase                              |
| `round:answer`     | `{ text }`         | Enter or end of time                         |
| `round:ready`      | `{}`               | "Play again"                                 |
| `room:leave`       | `{}`               | Leaving                                      |

**Server → Client**

| Event                  | Payload                                                              |
| ---------------------- | -------------------------------------------------------------------- |
| `room:state`           | Full state (sent on join and on reconnect)                           |
| `room:error`           | `{ code: 'ROOM_FULL' \| 'ROOM_NOT_FOUND' \| 'INVALID_NAME' \| ... }` |
| `round:picking`        | `{ endsAt }`                                                         |
| `round:letterAssigned` | `{ letter }` (only to its recipient)                                 |
| `round:countdown`      | `{ startsAt, answerStartsAt, answerEndsAt }`                         |
| `round:reveal`         | `{ answers: [{ playerId, text, valid }], letters: {…} }`             |
| `peer:status`          | `{ connected, reconnectDeadline? }`                                  |
| `round:cancelled`      | `{ reason }`                                                         |

All times are **server timestamps** (`epoch ms`). On connect, the client computes its clock skew with a ping-pong (`clockOffset`) so the visible countdown matches on both phones.

Server-side input validation uses `zod`.

---

## 7. Security and abuse

- Limits: name ≤ 20, answer ≤ 30, fixed-length room code (8 random characters, `nanoid` with an unambiguous alphabet).
- React escapes text by default; `dangerouslySetInnerHTML` is **forbidden**. The server trims whitespace and removes control characters.
- Per-socket rate limit (e.g. 20 events/s) and a max number of active rooms per IP (e.g. 10).
- CORS and `Origin` checks restricted to the Vercel URL.
- The server **never** trusts the client for letters, timing or validity.
- Short footer notice: words are not stored; they only live in memory during the game.

---

## 8. PWA

- `vite-plugin-pwa`: manifest (name, 192/512 and _maskable_ icons, `display: standalone`, `theme_color`), service worker caching only the static shell.
- The game **does not work offline**; if the network drops, the reconnection screen is shown.
- Sharing: `navigator.share({ title, url })` when available; otherwise copy to clipboard with visual confirmation.

---

## 9. Testing and quality

- **Vitest** (unit, `shared` and `engine`): letter normalization (Ñ, accents, case), every state transition, random letter on missing pick, 700 ms grace window, duplicate answers, cancellation on disconnect. The clock is injected so tests run in milliseconds.
- **Playwright e2e (1 test):** two browser contexts; A creates a room, B joins via the link, both pick, type, and the reveal is verified with ✅ and ❌.
- **CI (GitHub Actions):** `lint`, `typecheck`, `test`, `build` on every push.
- ESLint + Prettier + `tsc --noEmit` in every package.

---

## 10. Phased implementation plan

| Phase | Content                                                    | Verifiable result                     |
| ----- | ---------------------------------------------------------- | ------------------------------------- |
| 0     | pnpm monorepo, TypeScript, ESLint/Prettier, CI             | `pnpm test` and `pnpm build` green    |
| 1     | `shared`: alphabet, normalize/validate, event types        | Unit tests for the rules              |
| 2     | `server`: game engine + `MemoryRoomStore` + tests          | Engine tested with a fake clock       |
| 3     | `server`: Socket.IO, handlers, `/health`, limits           | A test client plays one round         |
| 4     | `client`: welcome, home, waiting room, share               | Create a room and join via link       |
| 5     | `client`: pick letter, countdown, type, reveal, play again | Full game between two browsers        |
| 6     | Reconnection, special states, full room, rename            | Reloading mid-round does not break it |
| 7     | Party-game styling, animations, accessibility              | Review on a real phone                |
| 8     | PWA + `vercel.json` + Dockerfile                           | Installable on a phone                |
| 9     | Deployment: Vercel + Render, env vars, e2e                 | A real game with a friend             |
| 10    | (Optional) Fly.io migration guide                          | Tested `fly.toml`                     |

---

## 11. Environment variables

| Variable                  | Where  | Example                              |
| ------------------------- | ------ | ------------------------------------ |
| `PORT`                    | server | `3001`                               |
| `CORS_ORIGIN`             | server | `https://quick-word-game.vercel.app` |
| `ROOM_TTL_MINUTES`        | server | `30`                                 |
| `RECONNECT_GRACE_SECONDS` | server | `30`                                 |
| `VITE_SERVER_URL`         | client | `https://qwg-server.onrender.com`    |

Game constants (`shared`): `PICK_SECONDS = 5`, `COUNTDOWN_SECONDS = 3`, `ANSWER_MS = 3000`, `ANSWER_GRACE_MS = 700`, `MAX_NAME = 20`, `MAX_WORD = 30`.

---

## 12. Risks and mitigations

| Risk                                             | Mitigation                                                                             |
| ------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Free Render sleeps and the first load is slow    | "Connecting…" screen, ping to `/health`, paid plan or migrate to Fly.io                |
| Server restart loses rooms                       | Accepted in v1; the client shows "Room expired" and offers to create another           |
| Uneven lag between phones                        | Server-side timing, `clockOffset`, 700 ms grace                                        |
| Mobile keyboard covers the input or delays focus | Focus on the preceding gesture (button/countdown) and use `visualViewport`             |
| Offensive content                                | Private link between acquaintances; no storage; revisit an optional filter if it grows |
| Impersonation via `playerId`                     | Accepted in v1; add a signed session token if accounts or rankings arrive              |

---

## 13. Planned evolution

- **Real-word validation:** introduce a `WordValidator` interface (`validate(text, letter) → result`) in the engine from v1; today it only checks the letter. A dictionary can be plugged in later without touching the rest.
- Scoring and scoreboard, N-round games, configurable timers, emoji reactions, sounds and vibration, history of best answers (needs a database), light analytics, custom domain and branding.
- Horizontal scaling with Redis when a single machine is no longer enough.
