/**
 * All user-facing UI copy (Spanish, Mexican-neutral). Components must read text
 * from here only, so a future i18n layer can swap this object per locale.
 */
import type { CancelReason, ErrorCode, GameMode, Letter } from '@qwg/shared';

export const strings = {
  appName: 'Quick Word Game',
  tagline:
    'Elige una letra para tu amigo. Tienes unos segundos para escribir una palabra. ¡Ríanse!',

  sound: {
    on: 'Sonido activado',
    off: 'Sonido desactivado',
    onIcon: '🔊',
    offIcon: '🔇',
  },
  name: {
    welcomeTitle: '¡Hola! ¿Cómo te llamas?',
    invitedTitle: '¡Te invitaron a jugar!',
    invitedSubtitle: 'Antes de entrar, dinos tu nombre.',
    renameTitle: 'Cambia tu nombre',
    label: 'Tu nombre',
    placeholder: 'Ej. Andrea',
    hint: (min: number, max: number) => `Entre ${min} y ${max} caracteres.`,
    invalid: (min: number, max: number) => `Tu nombre debe tener entre ${min} y ${max} caracteres.`,
    submit: '¡Listo!',
    save: 'Guardar',
    cancel: 'Cancelar',
    editLabel: 'Editar tu nombre',
    editIcon: '✏️',
  },

  footer: {
    credit: 'Made with love (and Claude) by Alan for my beautiful girlfriend Andrea ❤️',
  },

  version: {
    builtAt: (iso: string) => `Compilada el ${new Date(iso).toLocaleString('es')}`,
  },

  home: {
    greeting: (name: string) => `¡Hola, ${name}!`,
    pitch: 'Crea una sala y comparte el link o el código para jugar, o reta a la compu.',
    createRoom: 'Crear sala',
    creating: 'Creando sala…',
    playBot: '🤖 Jugar contra la compu',
    startingBot: 'Despertando a la compu…',
    connecting: 'Conectando…',
    serverWaking:
      'El servidor se está despertando (a veces tarda hasta un minuto). ¡Ya casi! Ve pensando en palabras raras.',
    serverDown: 'No logramos conectar con el servidor. Revisa tu internet e inténtalo de nuevo.',
    retry: 'Reintentar',
    privacy: 'No guardamos las palabras: solo viven en memoria mientras juegan.',
    joinCodeLabel: '¿Te pasaron un código? Únete aquí',
    joinCodePlaceholder: 'Ej. K7M2QX',
    joinCodeSubmit: 'Unirme',
    joinCodeInvalid: 'El código tiene 6 letras y números. Revísalo.',
  },

  create: {
    modeLabel: 'Modo de juego',
    modes: { normal: 'Normal', basta: '¡Basta!' } satisfies Record<GameMode, string>,
    modeHints: {
      normal: 'Cada quien elige la letra del otro.',
      basta: 'Los dos reciben la misma letra y un tema. Solo entre personas.',
    } satisfies Record<GameMode, string>,
    roundsLabel: 'Rondas',
    writeLabel: 'Tiempo para escribir',
    seconds: (n: number) => `${n} s`,
  },

  match: {
    cancelled: 'La partida se canceló porque tu rival salió.',
    summary: (mode: GameMode, rounds: number | null, seconds: number) =>
      [
        mode === 'basta' ? 'Modo ¡Basta!' : 'Modo Normal',
        rounds === null ? null : `${rounds} rondas`,
        `${seconds} s para escribir`,
      ]
        .filter(Boolean)
        .join(' · '),
    roundOf: (round: number, total: number) => `Ronda ${round} de ${total}`,
    suddenDeath: '⚡ ¡Muerte súbita! El siguiente punto gana.',
    scoreboard: 'Marcador',
    points: (n: number) => (n === 1 ? '1 punto' : `${n} puntos`),
    youWonMatch: '🎉 ¡Ganaste la partida!',
    opponentWonMatch: (name: string) => `🎉 ¡${name} ganó la partida!`,
    finalScore: (you: number, other: number) => `Marcador final: ${you} a ${other}`,
    newMatch: 'Nueva partida',
    opponentReadyMatch: (name: string) => `¡${name} quiere la revancha!`,
  },

  connecting: {
    title: 'Conectando…',
    slow: 'El servidor se está despertando. Puede tardar entre 30 y 60 segundos la primera vez.',
    reconnecting: 'Se perdió la conexión. Reconectando…',
  },

  waiting: {
    title: 'Sala lista',
    subtitle: 'Invita a alguien para empezar a jugar.',
    codeLabel: 'Código de la sala',
    copyCode: 'Copiar código',
    codeCopied: '¡Código copiado!',
    linkLabel: 'Link de la sala',
    share: 'Compartir',
    copy: 'Copiar link',
    copied: '¡Link copiado!',
    copyFailed: 'No se pudo copiar. Copia el link a mano.',
    shareTitle: 'Quick Word Game',
    shareText: (name: string) => `${name} te reta a Quick Word Game. ¿Qué tan rápido escribes?`,
    waitingFriend: 'Esperando a tu amigo…',
    leave: 'Salir',
  },

  picking: {
    title: (name: string) => `Elige la letra para ${name}`,
    youPicked: (letter: Letter) => `✔ Elegiste la ${letter}`,
    opponentPicked: (name: string) => `${name} ya eligió tu letra`,
    opponentPicking: (name: string) => `${name} está eligiendo…`,
    timeHint: 'Si no eliges, le toca una letra al azar.',
    letterLabel: (letter: Letter) => `Elegir la letra ${letter}`,
  },

  countdown: {
    yourLetter: 'Tu letra es',
    bastaLetter: 'La letra es',
    topicLabel: 'Tema',
    mysteryLabel: '¡Tu letra aparecerá aquí!',
    mysteryLetter: '?',
    mysteryAria: 'Tu letra se revela cuando acabe la cuenta regresiva',
    getReady: '¡Prepárate!',
    tapToFocus: 'Toca aquí para tener el teclado listo',
  },

  skip: {
    button: '⏭ Saltar',
    opponentWants: '⏭ Saltar · tu rival ya quiere',
    waiting: 'Esperando a que tu rival también salte…',
    hint: 'Salta letra y tema si los dos están de acuerdo',
  },

  answering: {
    placeholder: 'Escribe tu palabra…',
    waitingPlaceholder: 'Tu palabra va aquí…',
    inputLabel: (letter: Letter) => `Palabra que empiece con ${letter}`,
    validPreview: '✅ ¡Va!',
    invalidPreview: (letter: Letter) => `❌ Tiene que empezar con ${letter}`,
    sendLabel: 'Enviar palabra',
    sent: '¡Enviado!',
    timeUp: '¡Tiempo!',
    secondsLeft: (seconds: number) => `${seconds} segundos`,
  },

  reveal: {
    round: (n: number) => `Ronda ${n}`,
    you: 'Tú',
    valid: '✅',
    invalid: '❌',
    validLabel: 'Válida',
    invalidLabel: 'No vale',
    noAnswer: 'Sin respuesta',
    noAnswerMark: '—',
    winnerMark: '🏆',
    winnerLabel: 'Ganó esta ronda',
    youWon: '🏆 ¡Ganaste!',
    opponentWon: (name: string) => `🏆 ¡Ganó ${name}!`,
    nobodyWon: '⏰ ¡Se acabó el tiempo!',
    reasonValidYou: 'Tu palabra llegó primero y sí vale.',
    reasonValidOther: (name: string) => `La palabra de ${name} llegó primero y sí vale.`,
    reasonInvalidYou: (letter: Letter) =>
      `Tu palabra llegó primero, pero no empieza con ${letter}.`,
    reasonInvalidOther: (name: string, letter: Letter) =>
      `La palabra de ${name} llegó primero, pero no empieza con ${letter}.`,
    reasonTimeUp: 'Nadie mandó una palabra a tiempo. Nadie gana esta ronda.',
    chose: (chooser: string, letter: Letter, receiver: string) =>
      `${chooser} eligió ${letter} para ${receiver}`,
    randomLetter: (chooser: string) => `(${chooser} no eligió, así que fue al azar)`,
    bastaLetter: (letter: Letter) => `Letra ${letter} · Tema`,
    playAgain: 'Otra ronda',
    waitingFor: (name: string) => `Esperando a ${name}…`,
    opponentReady: (name: string) => `¡${name} quiere otra ronda!`,
    leave: 'Salir',
  },

  special: {
    roomFullTitle: 'Esta sala ya está llena',
    roomFullBody: 'Solo caben dos jugadores por sala. ¡Arma la tuya!',
    createMine: 'Crear mi sala',
    notFoundTitle: 'Esta sala ya no existe',
    notFoundBody: 'Puede que haya expirado o que el link esté mal. Crea una nueva y sigan jugando.',
    createNew: 'Crear sala nueva',
    goHome: 'Ir al inicio',
    opponentDisconnected: (name: string, seconds: number) =>
      `${name} se desconectó. Esperándolo ${seconds} s…`,
    opponentGone: (name: string) => `${name} se desconectó.`,
    selfReconnecting: 'Se perdió tu conexión. Reconectando…',
  },

  toasts: {
    dismiss: 'Cerrar aviso',
    cancelled: {
      PLAYER_DISCONNECTED: 'Se canceló la ronda porque alguien se desconectó.',
      PLAYER_LEFT: 'Se canceló la ronda porque alguien salió de la sala.',
    } satisfies Record<CancelReason, string>,
    errors: {
      ROOM_FULL: 'La sala está llena.',
      ROOM_NOT_FOUND: 'No encontramos esa sala.',
      INVALID_NAME: 'Ese nombre no es válido.',
      INVALID_PAYLOAD: 'Algo salió mal con ese movimiento.',
      INVALID_PHASE: 'Eso ya no se puede hacer en este momento.',
      NOT_IN_ROOM: 'No estás en ninguna sala.',
      RATE_LIMITED: '¡Más despacio, velocista! Intenta de nuevo en un momento.',
      TOO_MANY_ROOMS: 'Ya tienes demasiadas salas abiertas.',
      INVALID_AUTH: 'No pudimos identificarte. Revisa tu nombre e inténtalo otra vez.',
      TOO_MANY_CONNECTIONS: 'Hay demasiadas pestañas abiertas desde tu red. Cierra algunas.',
    } satisfies Record<ErrorCode, string>,
    unknownError: 'Ups, algo salió mal. Intenta de nuevo.',
  },
} as const;

export type Strings = typeof strings;
