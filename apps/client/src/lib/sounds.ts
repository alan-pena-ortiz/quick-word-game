import type { RoomView } from '@qwg/shared';

/**
 * Short end-of-round sounds, synthesized with the Web Audio API: no audio
 * files to download, and nothing to load from another origin.
 *
 * Browsers only let a page make sound after a user gesture, so the audio
 * context is created and resumed on the first tap or key press
 * (`installAudioUnlock`). Rounds always involve typing, so by the time a round
 * ends the context is ready.
 */

export type SoundKind = 'win' | 'lose' | 'matchWin' | 'matchLose';

const STORAGE_KEY = 'qwg.sound';

/** Sound is on unless the player turned it off. */
export function isSoundOn(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setSoundOn(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    // Private mode or storage disabled: the choice lasts for this page only.
  }
  memoryOn = on;
}

let memoryOn: boolean | null = null;

function soundEnabled(): boolean {
  return memoryOn ?? isSoundOn();
}

/**
 * Which sound the end of a round deserves for this player: a win, a loss, or
 * nothing when time ran out with no winner. The round that ends the match
 * gets the bigger version.
 */
export function outcomeSound(view: RoomView): SoundKind | null {
  const outcome = view.outcome;
  if (!outcome || outcome.winner === null) return null;
  const won = outcome.winner === view.you;
  if (view.match?.finished) return view.match.winner === view.you ? 'matchWin' : 'matchLose';
  return won ? 'win' : 'lose';
}

// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------

type AudioContextConstructor = typeof AudioContext;

let context: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (context) return context;
  const Ctor: AudioContextConstructor | undefined =
    typeof window === 'undefined'
      ? undefined
      : (window.AudioContext ??
        (window as unknown as { webkitAudioContext?: AudioContextConstructor }).webkitAudioContext);
  if (!Ctor) return null;
  try {
    context = new Ctor();
  } catch {
    return null;
  }
  return context;
}

/** Creates and resumes the audio context inside the first user gesture. */
export function installAudioUnlock(): () => void {
  const unlock = () => {
    const ctx = audioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();
    // iOS also wants a sound started inside the gesture: play one silent sample.
    const buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
    remove();
  };
  const remove = () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  return remove;
}

interface Note {
  /** Frequency in Hz. */
  freq: number;
  /** Start, in seconds from the beginning of the sound. */
  at: number;
  /** Length in seconds. */
  dur: number;
  type?: OscillatorType;
  /** Slide to this frequency by the end of the note (a sad "wah"). */
  slideTo?: number;
  volume?: number;
}

// Note frequencies (Hz).
const G3 = 196;
const C4 = 261.63;
const E4 = 329.63;
const Eb4 = 311.13;
const D4 = 293.66;
const Db4 = 277.18;
const G4 = 392;
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const C6 = 1046.5;

/** Quick rising arpeggio: a bright "ta-da!". */
const WIN: Note[] = [
  { freq: C5, at: 0, dur: 0.1 },
  { freq: E5, at: 0.09, dur: 0.1 },
  { freq: G5, at: 0.18, dur: 0.1 },
  { freq: C6, at: 0.27, dur: 0.45 },
];

/** The classic sad trombone: "wah, wah, wah, waaah". */
const LOSE: Note[] = [
  { freq: Eb4, at: 0, dur: 0.28, type: 'triangle' },
  { freq: D4, at: 0.3, dur: 0.28, type: 'triangle' },
  { freq: Db4, at: 0.6, dur: 0.28, type: 'triangle' },
  { freq: C4, at: 0.9, dur: 0.8, type: 'triangle', slideTo: G3 * 1.25 },
];

/** A longer fanfare for winning the whole match. */
const MATCH_WIN: Note[] = [
  { freq: G4, at: 0, dur: 0.12 },
  { freq: C5, at: 0.12, dur: 0.12 },
  { freq: E5, at: 0.24, dur: 0.12 },
  { freq: G5, at: 0.36, dur: 0.3 },
  { freq: E5, at: 0.7, dur: 0.12 },
  { freq: G5, at: 0.82, dur: 0.12 },
  { freq: C6, at: 0.94, dur: 0.7 },
  { freq: E5, at: 0.94, dur: 0.7, volume: 0.5 },
];

/** Slower sad trombone for losing the match. */
const MATCH_LOSE: Note[] = [
  { freq: E4, at: 0, dur: 0.36, type: 'triangle' },
  { freq: Eb4, at: 0.4, dur: 0.36, type: 'triangle' },
  { freq: D4, at: 0.8, dur: 0.36, type: 'triangle' },
  { freq: Db4, at: 1.2, dur: 1.1, type: 'triangle', slideTo: G3 },
];

const SOUNDS: Record<SoundKind, Note[]> = {
  win: WIN,
  lose: LOSE,
  matchWin: MATCH_WIN,
  matchLose: MATCH_LOSE,
};

/** Plays a sound if sound is on and the browser allows it; otherwise does nothing. */
export function playSound(kind: SoundKind): void {
  if (!soundEnabled()) return;
  const ctx = audioContext();
  if (!ctx || ctx.state === 'closed') return;
  if (ctx.state === 'suspended') void ctx.resume();
  const start = ctx.currentTime + 0.02;
  const master = ctx.createGain();
  master.gain.value = 0.25;
  master.connect(ctx.destination);
  for (const note of SOUNDS[kind]) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t0 = start + note.at;
    const t1 = t0 + note.dur;
    osc.type = note.type ?? 'square';
    osc.frequency.setValueAtTime(note.freq, t0);
    if (note.slideTo) osc.frequency.exponentialRampToValueAtTime(note.slideTo, t1);
    // Short attack and release so notes do not click.
    const peak = (note.volume ?? 1) * (osc.type === 'square' ? 0.5 : 1);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
    gain.gain.setValueAtTime(peak, Math.max(t0 + 0.015, t1 - 0.06));
    gain.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }
}

/** Key of the last round end that made a sound, so a re-render never replays it. */
let lastPlayed: string | null = null;

/** Plays the end-of-round sound once per round end. */
export function playOutcomeSoundOnce(view: RoomView): void {
  const kind = outcomeSound(view);
  if (!kind) return;
  const key = `${view.code}:${view.round}:${view.match?.roundsPlayed ?? ''}:${view.outcome?.endedBy ?? ''}`;
  if (key === lastPlayed) return;
  lastPlayed = key;
  playSound(kind);
}

/** Test helper: forget which round end already made a sound. */
export function resetSoundMemory(): void {
  lastPlayed = null;
  memoryOn = null;
}
