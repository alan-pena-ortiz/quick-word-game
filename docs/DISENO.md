# Quick Word Game — Documento de diseño y plan de implementación

> Versión 1.0 del diseño · Estado: **solo especificación, sin código todavía**.
> Nombre de trabajo: *Quick Word Game* (el nombre final y el dominio están pendientes).

---

## 1. Resumen

Juego web para **dos personas**. Cada jugador elige en secreto una letra para el otro. Al mismo tiempo, cada uno recibe su letra y tiene **3 segundos** para escribir una palabra que empiece con ella. Al terminar el tiempo se muestran las dos respuestas. El objetivo es la risa: ver qué se les ocurre con muy poco tiempo.

**Fuera de alcance en v1:** validar que la palabra exista, puntuación, cuentas, ranking, chat libre, espectadores, base de datos.

---

## 2. Decisiones tomadas

| Tema | Decisión |
|---|---|
| Tiempo real | WebSockets (Socket.IO) con servidor Node propio; el servidor es la autoridad del tiempo |
| Frontend | React + Vite + TypeScript, **mobile-first** |
| Backend | Node + TypeScript + Socket.IO, salas **en memoria** |
| Hosting | Frontend en **Vercel**; servidor en **Render**, empaquetado en Docker y configurable por variables de entorno para migrar a **Fly.io** |
| Repositorio | Monorepo: `client`, `server`, `shared` (tipos y reglas comunes) |
| Identidad | Nombre en `localStorage` + `playerId` anónimo (UUID). Sin registro ni contraseña |
| Nombre | 2–20 caracteres, repetidos permitidos, editable desde un icono |
| Alfabeto | Español de **27 letras** (A–Z + Ñ) |
| Elección de letra | Cada jugador elige la letra del rival, en secreto y a la vez. Si no elige, se asigna al azar |
| Rondas | Ilimitadas, sin puntuación |
| Ritmo de ronda | Elegir (5 s) → cuenta 3-2-1 → escribir (3 s) → revelar |
| Entrada de respuesta | Un campo único por ronda (no es un chat libre) |
| Validación | Solo que empiece con la letra (sin distinguir mayúsculas ni acentos; Ñ ≠ N) |
| Respuesta inválida o vacía | Se muestra igual, marcada ❌ / «Sin respuesta» |
| Latencia | El servidor acepta hasta 3 s + 700 ms de gracia |
| Siguiente ronda | Ambos pulsan «Otra ronda» |
| Invitación | Link único por sala, 2 jugadores máximo; sala llena → mensaje + «Crear mi sala» |
| Desconexión | Reconexión automática con 30 s de gracia; la ronda en curso se anula |
| Moderación | Ninguna en respuestas; límites de longitud y escape de HTML |
| Extras v1 | Botón «Compartir» nativo + copiar link; PWA instalable |
| Pruebas | Vitest (motor de juego) + una prueba e2e de dos jugadores con Playwright |
| Escala objetivo | Decenas o cientos de partidas simultáneas en un servidor; capa de estado detrás de una interfaz para migrar a Redis |

### Supuestos que tomé (confírmame o corrígeme)

1. Al llegar la cuenta a 0 el cliente **envía automáticamente** lo que haya en el campo, aunque no se pulse Enter.
2. Una «palabra» es cualquier texto de 1 a 30 caracteres cuyo primer carácter coincida con la letra (se permite una sola letra o varias palabras).
3. Cada jugador ve, al revelar, qué letra le eligió el otro y qué letra eligió él.
4. Una sala vacía se elimina a los 30 minutos.
5. Textos de la interfaz solo en español.
6. Los sonidos y la vibración quedan fuera de v1 (no los elegiste).

---

## 3. Experiencia de usuario

### 3.1 Pantallas

1. **Bienvenida (solo la primera vez):** pide el nombre. Después se guarda y no se vuelve a pedir.
2. **Inicio:** saludo con el nombre (con icono ✏️ para editarlo) y botón **«Crear sala»**.
3. **Sala de espera:** link de la sala, botones **«Compartir»** y **«Copiar link»**, e indicador «Esperando a tu amigo…».
4. **Elegir letra:** teclado de 27 letras. Texto: «Elige la letra para *Andrea*». Barra de 5 s. Al elegir queda marcada y se espera al otro.
5. **Cuenta 3-2-1:** se muestra la letra recibida en grande.
6. **Escribir (3 s):** letra grande, campo enfocado, anillo de cuenta regresiva.
7. **Revelación:** dos tarjetas con la palabra de cada uno, ✅/❌, y «*Alan* eligió **K** para *Andrea*».
8. **Entre rondas:** botón **«Otra ronda»** con el estado «Esperando a *Andrea*…».
9. **Estados especiales:** conectando (Render puede estar despertando), sala llena, rival desconectado (reintentando 30 s), sala expirada.

### 3.2 Wireframes (móvil)

```
 ELEGIR LETRA                 ESCRIBIR                    REVELACIÓN
┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
│ Elige la letra   │   │        ⏱ 2       │   │   Ronda 3        │
│ para Andrea  ▓▓▓░│   │                  │   │ ┌──────────────┐ │
│                  │   │        K         │   │ │ Alan     ✅  │ │
│ A B C D E F G    │   │                  │   │ │ "Koala"      │ │
│ H I J K L M N    │   │ ┌──────────────┐ │   │ └──────────────┘ │
│ Ñ O P Q R S T    │   │ │ kil|         │ │   │ ┌──────────────┐ │
│ U V W X Y Z      │   │ └──────────────┘ │   │ │ Andrea   ❌  │ │
│                  │   │                  │   │ │ "Mesa"       │ │
│ ✔ Elegiste K     │   │                  │   │ └──────────────┘ │
└──────────────────┘   └──────────────────┘   │ [ Otra ronda ]   │
                                              └──────────────────┘
```

### 3.3 Dirección visual (party game)

- Fondo con degradado vivo; tarjetas redondeadas con sombra suave.
- Tipografía grande y redondeada (por ejemplo *Fredoka* o *Baloo 2*), **autoalojada** con `@fontsource` (sin depender de CDN).
- Paleta base: morado `#6C4DFF`, rosa `#FF4D8D`, amarillo `#FFC93C`, turquesa `#2ED3B7`, fondo oscuro `#1B1033`, texto claro.
- Letra recibida enorme (≥ 40 % de la altura). Animaciones de entrada y de «golpe» en la cuenta 3-2-1; confeti ligero cuando ambos aciertan.
- Respeta `prefers-reduced-motion`.
- Objetivos táctiles ≥ 44 px; contraste AA; el campo de respuesta nunca queda tapado por el teclado del móvil (`visualViewport`).

---

## 4. Reglas de juego

### 4.1 Normalización y validación

Función pura en `shared`, usada por servidor (autoridad) y cliente (solo vista previa):

```
normalizar(texto) = texto.trim()
primeraLetra(texto):
  c = primer carácter en minúscula
  si c es 'ñ' → 'Ñ'
  si no → c sin diacríticos (á→a, ü→u, é→e…) en mayúscula
esValida(texto, letra) = texto.length entre 1 y 30 y primeraLetra(texto) == letra
```

Importante: la `Ñ` debe tratarse **antes** de quitar diacríticos, porque `NFD` la descompone en `N` + tilde y rompería la regla.

### 4.2 Estados de una ronda

```
WAITING_PLAYERS ──(2 conectados)──▶ PICKING ──(ambos eligieron o 5 s)──▶ COUNTDOWN (3 s)
        ▲                                                                    │
        │                                                                    ▼
   READY_CHECK ◀──────────────────── REVEAL ◀──(ambos enviaron o 3 s + 0,7 s)── ANSWERING
        │
        └──(ambos pulsan «Otra ronda»)──▶ PICKING
```

Reglas:

- Si alguien no elige en 5 s: letra aleatoria para el rival (puede repetirse la de la ronda anterior).
- `ANSWERING` dura exactamente 3 000 ms desde `answerStartsAt`; el servidor cierra a los 3 700 ms como máximo.
- Cada jugador puede enviar **una sola** respuesta por ronda; la primera cuenta.
- Las respuestas **no se envían al rival** hasta `REVEAL`.
- Si alguien se desconecta durante `PICKING`, `COUNTDOWN` o `ANSWERING`, la ronda se anula y se vuelve a `PICKING` al reconectar. En `REVEAL` o `READY_CHECK` no pasa nada.

---

## 5. Arquitectura

```
 Móvil / PC ── HTTPS ──▶ Vercel (React + Vite, estático, PWA)
     │
     └────── WSS ──────▶ Render (Node + Socket.IO)  ── salas en memoria
                              └─ GET /health  (despertar y monitoreo)
```

### 5.1 Estructura del monorepo (pnpm workspaces)

```
quick-word-game/
├─ apps/
│  ├─ client/            # React + Vite + vite-plugin-pwa
│  │  ├─ src/{pages,components,hooks,lib,styles}
│  │  └─ vercel.json     # rewrite SPA: /s/:code → index.html
│  └─ server/
│     ├─ src/
│     │  ├─ index.ts           # HTTP + Socket.IO + /health
│     │  ├─ config.ts          # lee variables de entorno
│     │  ├─ rooms/RoomStore.ts # interfaz
│     │  ├─ rooms/MemoryRoomStore.ts
│     │  ├─ game/engine.ts     # máquina de estados (pura, reloj inyectable)
│     │  └─ net/handlers.ts    # eventos ↔ motor
│     └─ Dockerfile            # portátil: Render y Fly.io
├─ packages/
│  └─ shared/            # tipos de eventos, alfabeto, normalizar/validar, constantes
├─ docs/DISENO.md
├─ .github/workflows/ci.yml
├─ pnpm-workspace.yaml
└─ README.md
```

### 5.2 Portabilidad Render ↔ Fly.io

- Todo se configura por variables de entorno: `PORT`, `CORS_ORIGIN` (URL de Vercel), `NODE_ENV`. En el cliente: `VITE_SERVER_URL`.
- Un `Dockerfile` único sin dependencias de la plataforma. Render lo usa con «Docker» o con `pnpm start`; Fly.io con `fly launch` y un `fly.toml` mínimo (`internal_port = PORT`, health check `/health`, **una sola máquina** mientras las salas estén en memoria).
- Migrar = desplegar en Fly, cambiar `VITE_SERVER_URL` en Vercel y redeployar. Sin cambios de código.
- El plan gratuito de Render duerme tras inactividad: la página de inicio hace `fetch(/health)` al cargar y muestra «Conectando…» si tarda.

### 5.3 Estado y escalado

- `RoomStore` es una interfaz (`get`, `create`, `delete`, `listExpired`). v1 usa `MemoryRoomStore`.
- Para crecer: una implementación con Redis y el *adapter* de Socket.IO, con sticky sessions. No se necesita en v1.
- Los temporizadores viven en el servidor (`setTimeout`) y el motor recibe un **reloj inyectable** para poder probarlo sin esperar.
- Limpieza: tarea periódica que elimina salas vacías con más de 30 min.

### 5.4 Identidad y sesión

- Primera visita: se genera `playerId` (UUID) y se guarda junto al nombre en `localStorage` (`qwg.player`).
- Al conectar, el cliente envía `{ playerId, name }`. El servidor asocia el socket al jugador; si ya estaba en una sala, lo reincorpora (reconexión).
- No es autenticación: quien conozca un `playerId` podría suplantar. Aceptable en v1 (sin datos ni dinero en juego).

---

## 6. Protocolo de eventos (Socket.IO, tipado en `shared`)

**Cliente → Servidor**

| Evento | Payload | Cuándo |
|---|---|---|
| `room:create` | `{ name }` | Botón «Crear sala» |
| `room:join` | `{ code, name }` | Abrir `/s/:code` |
| `player:rename` | `{ name }` | Editar nombre |
| `round:pickLetter` | `{ letter }` | Fase `PICKING` |
| `round:answer` | `{ text }` | Enter o fin del tiempo |
| `round:ready` | `{}` | «Otra ronda» |
| `room:leave` | `{}` | Salir |

**Servidor → Cliente**

| Evento | Payload |
|---|---|
| `room:state` | Estado completo (se envía al unirse y al reconectar) |
| `room:error` | `{ code: 'ROOM_FULL' \| 'ROOM_NOT_FOUND' \| 'INVALID_NAME' \| ... }` |
| `round:picking` | `{ endsAt }` |
| `round:letterAssigned` | `{ letter }` (solo a su destinatario) |
| `round:countdown` | `{ startsAt, answerStartsAt, answerEndsAt }` |
| `round:reveal` | `{ answers: [{ playerId, text, valid }], letters: {…} }` |
| `peer:status` | `{ connected, reconnectDeadline? }` |
| `round:cancelled` | `{ reason }` |

Todos los tiempos son **marcas del servidor** (`epoch ms`). Al conectar, el cliente calcula su desfase de reloj con un ping-pong (`clockOffset`) para que la cuenta regresiva visible coincida en ambos teléfonos.

Validación de entrada con `zod` en el servidor.

---

## 7. Seguridad y abuso

- Límites: nombre ≤ 20, respuesta ≤ 30, código de sala fijo (8 caracteres aleatorios, `nanoid` con alfabeto sin ambiguos).
- React escapa el texto por defecto; **prohibido** `dangerouslySetInnerHTML`. El servidor recorta espacios y elimina caracteres de control.
- *Rate limit* por socket (p. ej. 20 eventos/s) y máximo de salas por IP (p. ej. 10 activas).
- CORS y verificación de `Origin` restringidos a la URL de Vercel.
- El servidor **nunca** confía en el cliente para letras, tiempos o validez.
- Aviso breve en el pie: las palabras no se guardan; solo viven en memoria durante la partida.

---

## 8. PWA

- `vite-plugin-pwa`: manifest (nombre, íconos 192/512 y *maskable*, `display: standalone`, `theme_color`), service worker que cachea solo el *shell* estático.
- El juego **no funciona sin conexión**; si se pierde la red se muestra la pantalla de reconexión.
- Compartir: `navigator.share({ title, url })` si existe; si no, copiar al portapapeles con confirmación visual.

---

## 9. Pruebas y calidad

- **Vitest** (unitarias, `shared` y `engine`): normalización de letras (Ñ, acentos, mayúsculas), cada transición de estado, letra aleatoria por falta de elección, ventana de gracia de 700 ms, respuestas duplicadas, anulación por desconexión. El reloj se inyecta para que corran en milisegundos.
- **Playwright e2e (1 prueba):** dos contextos de navegador; A crea sala, B entra por el link, ambos eligen, escriben y se verifica la revelación con ✅ y ❌.
- **CI (GitHub Actions):** `lint`, `typecheck`, `test`, `build` en cada push.
- ESLint + Prettier + `tsc --noEmit` en todos los paquetes.

---

## 10. Plan de implementación por fases

| Fase | Contenido | Resultado verificable |
|---|---|---|
| 0 | Monorepo pnpm, TypeScript, ESLint/Prettier, CI | `pnpm test` y `pnpm build` verdes |
| 1 | `shared`: alfabeto, normalizar/validar, tipos de eventos | Pruebas unitarias de reglas |
| 2 | `server`: motor de juego + `MemoryRoomStore` + pruebas | Motor probado con reloj falso |
| 3 | `server`: Socket.IO, handlers, `/health`, límites | Cliente de prueba juega una ronda |
| 4 | `client`: bienvenida, inicio, sala de espera, compartir | Crear sala y entrar por link |
| 5 | `client`: elegir letra, cuenta, escribir, revelar, otra ronda | Partida completa entre dos navegadores |
| 6 | Reconexión, estados especiales, sala llena, renombrar | Recargar a mitad de ronda no rompe |
| 7 | Estilo party game, animaciones, accesibilidad | Revisión en móvil real |
| 8 | PWA + `vercel.json` + Dockerfile | Instalable en el teléfono |
| 9 | Despliegue: Vercel + Render, variables de entorno, e2e | Partida real con un amigo |
| 10 | (Opcional) Guía de migración a Fly.io | `fly.toml` probado |

---

## 11. Variables de entorno

| Variable | Dónde | Ejemplo |
|---|---|---|
| `PORT` | server | `3001` |
| `CORS_ORIGIN` | server | `https://quick-word-game.vercel.app` |
| `ROOM_TTL_MINUTES` | server | `30` |
| `RECONNECT_GRACE_SECONDS` | server | `30` |
| `VITE_SERVER_URL` | client | `https://qwg-server.onrender.com` |

Constantes del juego (`shared`): `PICK_SECONDS = 5`, `COUNTDOWN_SECONDS = 3`, `ANSWER_MS = 3000`, `ANSWER_GRACE_MS = 700`, `MAX_NAME = 20`, `MAX_WORD = 30`.

---

## 12. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Render gratuito duerme y la primera carga tarda | Pantalla «Conectando…», ping a `/health`, plan de pago o migrar a Fly.io |
| Reinicio del servidor pierde las salas | Aceptado en v1; el cliente muestra «Sala expirada» y ofrece crear otra |
| Lag desigual entre teléfonos | Tiempos del servidor, `clockOffset`, gracia de 700 ms |
| Teclado móvil tapa el campo o retrasa el enfoque | Enfocar en el gesto previo (botón/countdown) y usar `visualViewport` |
| Contenido ofensivo | Link privado entre conocidos; sin almacenamiento; revisar filtro opcional si crece |
| Suplantación por `playerId` | Aceptado en v1; token de sesión firmado si se agregan cuentas o ranking |

---

## 13. Evolución prevista

- **Validación de palabras reales:** crear la interfaz `WordValidator` (`validar(texto, letra) → resultado`) en el motor desde v1; hoy solo comprueba la letra. Luego se enchufa un diccionario sin tocar el resto.
- Puntuación y marcador, partidas con N rondas, tiempos configurables, reacciones con emojis, sonidos y vibración, historial de mejores respuestas (requiere base de datos), analítica ligera, dominio propio y branding.
- Escalado horizontal con Redis cuando una sola máquina no baste.
