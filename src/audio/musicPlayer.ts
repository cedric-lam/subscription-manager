// Plays "Jingle Bells" with WebAudio [R11]. Fully offline: no audio file, no network.
//
// Safety rules this file enforces:
//  - Nothing is created or played until start() is called, and the screen only calls start() from a click.
//    Merely creating the player makes no sound and makes no audio context [R11.1].
//  - The master volume is low [R11.2].
//  - stop() closes the audio context, which silences everything at once, including notes not yet played.
//  - If the browser cannot play sound, start() says so instead of throwing.
//
// The audio context is passed in by a function, so tests use a fake one that records what would have played.

import { scheduleMelody } from './jingleBells.ts';

/** Master volume, from 0 (silent) to 1 (full). Kept low on purpose [R11.2]. tests/music.test.ts caps it. */
export const MASTER_VOLUME = 0.08;

/** A quiet gap between two plays of the tune, in seconds. */
export const GAP_SECONDS = 2;

// The small part of the browser's AudioContext that is used. Describing it here lets tests supply a fake.
export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  exponentialRampToValueAtTime(value: number, time: number): unknown;
}
export interface GainLike {
  gain: AudioParamLike;
  connect(destination: unknown): unknown;
}
export interface OscillatorLike {
  type: string;
  frequency: AudioParamLike;
  connect(destination: unknown): unknown;
  start(when?: number): void;
  stop(when?: number): void;
}
export interface AudioContextLike {
  readonly currentTime: number;
  readonly destination: unknown;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
  resume(): Promise<void>;
  close(): Promise<void>;
}

export type StartResult = { ok: true } | { ok: false; error: string };

export interface MusicPlayer {
  /** Begin playing. Only ever call this from a user action such as a click [R11.1]. */
  start(): StartResult;
  /** Stop at once. Safe to call when nothing is playing. */
  stop(): void;
  isPlaying(): boolean;
}

export interface MusicPlayerOptions {
  /** Makes the audio context. Returns null when the browser has no WebAudio. */
  createContext?: () => AudioContextLike | null;
  /** Timer functions, replaceable in tests. */
  setTimer?: (callback: () => void, milliseconds: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

/** The browser's real audio context, or null if there is none. Only called from start(). */
export function createBrowserAudioContext(): AudioContextLike | null {
  const Ctor =
    (globalThis as { AudioContext?: new () => unknown }).AudioContext ??
    (globalThis as { webkitAudioContext?: new () => unknown }).webkitAudioContext;
  return Ctor ? (new Ctor() as AudioContextLike) : null;
}

const NO_SOUND_MESSAGE = 'This browser cannot play sound here, so the music stays off.';

export function createMusicPlayer(options: MusicPlayerOptions = {}): MusicPlayer {
  const createContext = options.createContext ?? createBrowserAudioContext;
  const setTimer = options.setTimer ?? ((callback, ms) => setTimeout(callback, ms));
  const clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
  const tune = scheduleMelody();

  let context: AudioContextLike | null = null;
  let master: GainLike | null = null;
  let timer: unknown = null;
  let playing = false;

  /** Schedule one whole pass of the tune starting at `startTime` (seconds on the audio clock). Returns when it ends. */
  function schedulePass(ctx: AudioContextLike, out: GainLike, startTime: number): number {
    for (const note of tune.notes) {
      const begin = startTime + note.start;
      const end = begin + note.duration;
      const osc = ctx.createOscillator();
      const envelope = ctx.createGain();
      osc.type = 'triangle'; // soft, a little bell-like
      osc.frequency.value = note.frequency;
      // A short fade in and a fade out, so notes do not click.
      envelope.gain.setValueAtTime(0.0001, begin);
      envelope.gain.linearRampToValueAtTime(1, begin + 0.01);
      envelope.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(envelope);
      envelope.connect(out);
      osc.start(begin);
      osc.stop(end + 0.05);
    }
    return startTime + tune.totalSeconds;
  }

  /** Schedule a pass, then arrange for the next one to be scheduled shortly before this one ends. */
  function playPass(ctx: AudioContextLike, out: GainLike, startTime: number): void {
    const endTime = schedulePass(ctx, out, startTime);
    const nextStart = endTime + GAP_SECONDS;
    // Wake up a few seconds before the next pass is due, so it is always scheduled ahead of time.
    const wakeInMs = Math.max(0, (nextStart - ctx.currentTime - 3) * 1000);
    timer = setTimer(() => {
      timer = null;
      if (playing && context === ctx && master === out) playPass(ctx, out, nextStart);
    }, wakeInMs);
  }

  return {
    start() {
      if (playing) return { ok: true };
      let ctx: AudioContextLike | null;
      try {
        ctx = createContext();
      } catch {
        return { ok: false, error: NO_SOUND_MESSAGE };
      }
      if (!ctx) return { ok: false, error: NO_SOUND_MESSAGE };

      try {
        const out = ctx.createGain();
        out.gain.value = MASTER_VOLUME;
        out.connect(ctx.destination);
        // Browsers may start an audio context suspended. Resuming from a click is allowed. A refusal is not fatal.
        ctx.resume().catch(() => undefined);
        context = ctx;
        master = out;
        playing = true;
        playPass(ctx, out, ctx.currentTime + 0.1);
        return { ok: true };
      } catch {
        context = null;
        master = null;
        playing = false;
        try {
          void ctx.close().catch(() => undefined);
        } catch {
          // Nothing more can be done.
        }
        return { ok: false, error: NO_SOUND_MESSAGE };
      }
    },

    stop() {
      if (!playing) return;
      playing = false;
      if (timer !== null) {
        clearTimer(timer);
        timer = null;
      }
      const ctx = context;
      const out = master;
      context = null;
      master = null;
      if (!ctx) return;
      try {
        // Silence immediately, then close the context, which also drops every note that has not played yet.
        out?.gain.setValueAtTime(0, ctx.currentTime);
        void ctx.close().catch(() => undefined);
      } catch {
        // Already closed. Nothing more to do.
      }
    },

    isPlaying: () => playing,
  };
}
