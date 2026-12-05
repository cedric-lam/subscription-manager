// The Christmas music [R11]: the melody as data, and the player against a fake audio context that records
// what would have been played. Nothing here makes any sound.

import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BARS, MELODY, noteFrequency, scheduleMelody, TEMPO_BPM } from '../src/audio/jingleBells.ts';
import { createBrowserAudioContext, createMusicPlayer, GAP_SECONDS, MASTER_VOLUME } from '../src/audio/musicPlayer.ts';
import type { AudioContextLike, AudioParamLike, GainLike, OscillatorLike } from '../src/audio/musicPlayer.ts';

// ---------- A fake audio context that records everything ----------

class FakeParam implements AudioParamLike {
  value = 0;
  calls: Array<{ kind: string; value: number; time: number }> = [];
  setValueAtTime(value: number, time: number) {
    this.calls.push({ kind: 'set', value, time });
  }
  linearRampToValueAtTime(value: number, time: number) {
    this.calls.push({ kind: 'linear', value, time });
  }
  exponentialRampToValueAtTime(value: number, time: number) {
    this.calls.push({ kind: 'exp', value, time });
  }
}

class FakeOscillator implements OscillatorLike {
  type = 'sine';
  frequency = new FakeParam();
  connectedTo: unknown = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  connect(destination: unknown) {
    this.connectedTo = destination;
  }
  start(when = 0) {
    this.startedAt = when;
  }
  stop(when = 0) {
    this.stoppedAt = when;
  }
}

class FakeGain implements GainLike {
  gain = new FakeParam();
  connectedTo: unknown = null;
  connect(destination: unknown) {
    this.connectedTo = destination;
  }
}

class FakeContext implements AudioContextLike {
  currentTime = 0;
  destination = { speaker: true };
  oscillators: FakeOscillator[] = [];
  gains: FakeGain[] = [];
  resumed = 0;
  closed = false;
  rejectResume = false;
  createOscillator() {
    const osc = new FakeOscillator();
    this.oscillators.push(osc);
    return osc;
  }
  createGain() {
    const gain = new FakeGain();
    this.gains.push(gain);
    return gain;
  }
  resume() {
    this.resumed += 1;
    return this.rejectResume ? Promise.reject(new Error('autoplay blocked')) : Promise.resolve();
  }
  close() {
    this.closed = true;
    return Promise.resolve();
  }
}

/** A player wired to fake contexts and a fake clock, plus a record of how many contexts were created. */
function makePlayer() {
  const contexts: FakeContext[] = [];
  let createCalls = 0;
  const player = createMusicPlayer({
    createContext: () => {
      createCalls += 1;
      const ctx = new FakeContext();
      contexts.push(ctx);
      return ctx;
    },
  });
  return { player, contexts, createCalls: () => createCalls };
}

const NOTE_COUNT = MELODY.length;

describe('the melody is plain data (R11.2)', () => {
  it('is 16 bars of 4 beats each, so no note length can be wrong', () => {
    expect(BARS).toHaveLength(16);
    BARS.forEach((bar, i) => {
      const beats = bar.reduce((sum, [, b]) => sum + b, 0);
      expect(beats, `bar ${i + 1}`).toBe(4);
    });
    expect(MELODY.reduce((sum, [, b]) => sum + b, 0)).toBe(64);
  });

  it('starts "Jingle bells, jingle bells": E E E-, E E E-', () => {
    expect(MELODY.slice(0, 6)).toEqual([['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2]]);
  });

  it('has the famous turn "E G C. D E-" in bar 3 and 4', () => {
    expect(BARS[2]).toEqual([['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5]]);
    expect(BARS[3]).toEqual([['E4', 4]]);
  });

  it('ends on a long C', () => {
    expect(MELODY[MELODY.length - 1]).toEqual(['C4', 4]);
  });

  it('uses only notes from the C major scale between C4 and G4', () => {
    for (const [name] of MELODY) expect(['C4', 'D4', 'E4', 'F4', 'G4']).toContain(name);
  });

  it('repeats the chorus: bars 9 to 12 are the same as bars 1 to 4', () => {
    expect(BARS.slice(8, 12)).toEqual(BARS.slice(0, 4));
  });
});

describe('note frequencies', () => {
  it('uses A4 = 440 Hz and equal temperament', () => {
    expect(noteFrequency('A4')).toBeCloseTo(440, 6);
    expect(noteFrequency('A5')).toBeCloseTo(880, 6);
    expect(noteFrequency('A3')).toBeCloseTo(220, 6);
  });

  it('gives the notes of the tune', () => {
    expect(noteFrequency('C4')).toBeCloseTo(261.6256, 3);
    expect(noteFrequency('D4')).toBeCloseTo(293.6648, 3);
    expect(noteFrequency('E4')).toBeCloseTo(329.6276, 3);
    expect(noteFrequency('F4')).toBeCloseTo(349.2282, 3);
    expect(noteFrequency('G4')).toBeCloseTo(391.9954, 3);
  });

  it('understands sharps and flats, and refuses nonsense', () => {
    expect(noteFrequency('F#4')).toBeCloseTo(369.9944, 3);
    expect(noteFrequency('Bb3')).toBeCloseTo(233.0819, 3);
    expect(() => noteFrequency('H4')).toThrow();
    expect(() => noteFrequency('E')).toThrow();
  });
});

describe('scheduleMelody: the timing', () => {
  const tune = scheduleMelody();
  const secondsPerBeat = 60 / TEMPO_BPM;

  it('has one scheduled note per written note, in order', () => {
    expect(tune.notes).toHaveLength(NOTE_COUNT);
    expect(tune.notes[0]!.frequency).toBeCloseTo(329.6276, 3);
  });

  it('starts at 0 and each note starts when the one before it ends', () => {
    expect(tune.notes[0]!.start).toBe(0);
    let beat = 0;
    MELODY.forEach(([, beats], i) => {
      expect(tune.notes[i]!.start).toBeCloseTo(beat * secondsPerBeat, 9);
      beat += beats;
    });
  });

  it('lasts 64 beats at the tempo, which is about 29 seconds', () => {
    expect(tune.totalSeconds).toBeCloseTo((64 * 60) / TEMPO_BPM, 9);
    expect(tune.totalSeconds).toBeGreaterThan(20);
    expect(tune.totalSeconds).toBeLessThan(40);
  });

  it('makes every note a little shorter than written, so repeated notes stay separate', () => {
    MELODY.forEach(([, beats], i) => {
      expect(tune.notes[i]!.duration).toBeLessThan(beats * secondsPerBeat);
      expect(tune.notes[i]!.duration).toBeGreaterThan(0);
    });
  });

  it('can use another tempo', () => {
    expect(scheduleMelody(MELODY, 60).totalSeconds).toBeCloseTo(64, 9);
  });
});

describe('the player never plays by itself (R11.1)', () => {
  it('creates no audio context, and plays nothing, until start() is called', () => {
    const { player, contexts, createCalls } = makePlayer();
    expect(createCalls()).toBe(0);
    expect(contexts).toHaveLength(0);
    expect(player.isPlaying()).toBe(false);
  });

  it('stop() before start() is harmless', () => {
    const { player, createCalls } = makePlayer();
    expect(() => player.stop()).not.toThrow();
    expect(createCalls()).toBe(0);
  });
});

describe('start (R11.2)', () => {
  it('creates one context, resumes it, and schedules every note of the tune', () => {
    const { player, contexts } = makePlayer();
    expect(player.start()).toEqual({ ok: true });
    expect(player.isPlaying()).toBe(true);
    expect(contexts).toHaveLength(1);
    const ctx = contexts[0]!;
    expect(ctx.resumed).toBe(1);
    expect(ctx.oscillators).toHaveLength(NOTE_COUNT);
    // Notes play at the written pitches, in order.
    const expected = MELODY.map(([name]) => noteFrequency(name));
    expect(ctx.oscillators.map((o) => o.frequency.value)).toEqual(expected);
  });

  it('plays the notes one after another, each starting when the previous one is due', () => {
    const { player, contexts } = makePlayer();
    player.start();
    const starts = contexts[0]!.oscillators.map((o) => o.startedAt!);
    const tune = scheduleMelody();
    starts.forEach((start, i) => expect(start).toBeCloseTo(0.1 + tune.notes[i]!.start, 9));
    for (let i = 1; i < starts.length; i += 1) expect(starts[i]!).toBeGreaterThan(starts[i - 1]!);
  });

  it('uses a soft waveform and fades each note in and out, so it does not click', () => {
    const { player, contexts } = makePlayer();
    player.start();
    const ctx = contexts[0]!;
    for (const osc of ctx.oscillators) expect(osc.type).toBe('triangle');
    const envelopes = ctx.gains.slice(1); // the first gain is the master volume
    expect(envelopes).toHaveLength(NOTE_COUNT);
    for (const env of envelopes) {
      const kinds = env.gain.calls.map((c) => c.kind);
      expect(kinds).toEqual(['set', 'linear', 'exp']);
      expect(env.gain.calls[0]!.value).toBeLessThan(0.01); // starts nearly silent
      expect(env.gain.calls[2]!.value).toBeLessThan(0.01); // ends nearly silent
    }
  });

  it('plays at a LOW master volume (R11.2)', () => {
    const { player, contexts } = makePlayer();
    player.start();
    const master = contexts[0]!.gains[0]!;
    expect(master.gain.value).toBe(MASTER_VOLUME);
    expect(MASTER_VOLUME).toBeGreaterThan(0);
    expect(MASTER_VOLUME).toBeLessThanOrEqual(0.15);
    expect(master.connectedTo).toBe(contexts[0]!.destination);
  });

  it('sends every note through the master volume, never straight to the speakers', () => {
    const { player, contexts } = makePlayer();
    player.start();
    const ctx = contexts[0]!;
    const master = ctx.gains[0]!;
    for (const env of ctx.gains.slice(1)) expect(env.connectedTo).toBe(master);
    for (const osc of ctx.oscillators) expect(osc.connectedTo).not.toBe(ctx.destination);
  });

  it('start() twice does not play twice', () => {
    const { player, contexts, createCalls } = makePlayer();
    player.start();
    expect(player.start()).toEqual({ ok: true });
    expect(createCalls()).toBe(1);
    expect(contexts[0]!.oscillators).toHaveLength(NOTE_COUNT);
  });

  it('survives the browser refusing to resume the context', async () => {
    const contexts: FakeContext[] = [];
    const player = createMusicPlayer({
      createContext: () => {
        const ctx = new FakeContext();
        ctx.rejectResume = true;
        contexts.push(ctx);
        return ctx;
      },
    });
    expect(player.start()).toEqual({ ok: true });
    await Promise.resolve(); // let the rejected promise settle: it must not become an unhandled rejection
    expect(player.isPlaying()).toBe(true);
  });
});

describe('stop (R11.3)', () => {
  it('closes the audio context, which silences everything, including notes not yet played', () => {
    const { player, contexts } = makePlayer();
    player.start();
    player.stop();
    expect(player.isPlaying()).toBe(false);
    expect(contexts[0]!.closed).toBe(true);
  });

  it('mutes the master volume first, so there is no click', () => {
    const { player, contexts } = makePlayer();
    player.start();
    player.stop();
    const master = contexts[0]!.gains[0]!;
    expect(master.gain.calls).toContainEqual({ kind: 'set', value: 0, time: 0 });
  });

  it('is safe to call twice, and only closes once', () => {
    const { player, contexts } = makePlayer();
    player.start();
    player.stop();
    expect(() => player.stop()).not.toThrow();
    expect(contexts).toHaveLength(1);
  });

  it('can start again afterwards, with a fresh context', () => {
    const { player, contexts } = makePlayer();
    player.start();
    player.stop();
    expect(player.start()).toEqual({ ok: true });
    expect(contexts).toHaveLength(2);
    expect(contexts[1]!.closed).toBe(false);
    expect(player.isPlaying()).toBe(true);
  });
});

describe('looping', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** A player on the fake timers, with a context whose clock the test moves forward by hand. */
  function loopingPlayer() {
    const contexts: FakeContext[] = [];
    const player = createMusicPlayer({
      createContext: () => {
        const ctx = new FakeContext();
        contexts.push(ctx);
        return ctx;
      },
    });
    return { player, contexts };
  }

  it('schedules the next pass before the first one ends, in the same context, after a short gap', () => {
    const { player, contexts } = loopingPlayer();
    player.start();
    const ctx = contexts[0]!;
    expect(ctx.oscillators).toHaveLength(NOTE_COUNT);

    const tune = scheduleMelody();
    // Move the audio clock to just before the first pass ends, and let the timer that was waiting fire.
    ctx.currentTime = tune.totalSeconds - 1;
    vi.advanceTimersToNextTimer(); // fire exactly the one timer the player is waiting on

    expect(ctx.oscillators).toHaveLength(NOTE_COUNT * 2);
    expect(contexts).toHaveLength(1);
    // The second pass starts after the first one ends plus the gap.
    const secondPassFirst = ctx.oscillators[NOTE_COUNT]!;
    expect(secondPassFirst.startedAt).toBeCloseTo(0.1 + tune.totalSeconds + GAP_SECONDS, 6);
  });

  it('keeps going, pass after pass', () => {
    const { player, contexts } = loopingPlayer();
    player.start();
    const ctx = contexts[0]!;
    const tune = scheduleMelody();
    const passLength = tune.totalSeconds + GAP_SECONDS;
    // Each time the player wakes, exactly one more pass is scheduled, never two.
    for (let pass = 1; pass <= 3; pass += 1) {
      ctx.currentTime = pass * passLength - 1;
      vi.advanceTimersToNextTimer();
      expect(ctx.oscillators.length, `after wake-up ${pass}`).toBe(NOTE_COUNT * (pass + 1));
    }
  });

  it('stop() cancels the next pass: nothing more is scheduled afterwards', () => {
    const { player, contexts } = loopingPlayer();
    player.start();
    const ctx = contexts[0]!;
    player.stop();
    ctx.currentTime = 1000;
    vi.advanceTimersByTime(600_000);
    expect(ctx.oscillators).toHaveLength(NOTE_COUNT);
  });

  it('a stale timer from before a stop cannot play into a later session', () => {
    const { player, contexts } = loopingPlayer();
    player.start();
    player.stop();
    player.start();
    const second = contexts[1]!;
    vi.advanceTimersByTime(600_000);
    // Only the second session may add notes, and it adds one more pass at most when its own timer fires.
    expect(contexts[0]!.oscillators).toHaveLength(NOTE_COUNT);
    expect(second.oscillators.length).toBeGreaterThanOrEqual(NOTE_COUNT);
  });
});

describe('when the browser cannot play sound', () => {
  it('says so and stays off when there is no audio context', () => {
    const player = createMusicPlayer({ createContext: () => null });
    const result = player.start();
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('cannot play sound');
    expect(player.isPlaying()).toBe(false);
  });

  it('says so and stays off when making the context throws', () => {
    const player = createMusicPlayer({
      createContext: () => {
        throw new Error('NotSupportedError');
      },
    });
    expect(player.start().ok).toBe(false);
    expect(player.isPlaying()).toBe(false);
  });

  it('cleans up and stays off when scheduling fails part way', () => {
    const ctx = new FakeContext();
    ctx.createOscillator = () => {
      throw new Error('too many nodes');
    };
    const player = createMusicPlayer({ createContext: () => ctx });
    expect(player.start().ok).toBe(false);
    expect(player.isPlaying()).toBe(false);
    expect(ctx.closed).toBe(true);
  });

  it('the real browser factory returns null here, because the test environment has no WebAudio', () => {
    expect(createBrowserAudioContext()).toBeNull();
  });
});

describe('fully offline: no audio file and no network (R11.2)', () => {
  const sources = [
    ['jingleBells.ts', readFileSync(new URL('../src/audio/jingleBells.ts', import.meta.url), 'utf8')],
    ['musicPlayer.ts', readFileSync(new URL('../src/audio/musicPlayer.ts', import.meta.url), 'utf8')],
    ['MusicToggle.tsx', readFileSync(new URL('../src/components/MusicToggle.tsx', import.meta.url), 'utf8')],
  ] as const;
  const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  for (const [name, source] of sources) {
    it(`${name} fetches nothing, loads no audio element and names no audio file`, () => {
      const c = code(source);
      expect(c).not.toMatch(/\bfetch\s*\(/);
      expect(c).not.toMatch(/XMLHttpRequest|WebSocket|EventSource|sendBeacon/);
      expect(c).not.toMatch(/new Audio\b|HTMLAudioElement|<audio/);
      expect(c).not.toMatch(/\.(mp3|wav|ogg|m4a|aac|flac|webm)\b/i);
      expect(c).not.toMatch(/https?:\/\//);
    });
  }

  it('the project ships no audio files', () => {
    const { execSync } = require('node:child_process') as typeof import('node:child_process');
    const found = execSync("git ls-files | grep -iE '\\.(mp3|wav|ogg|m4a|aac|flac)$' || true", { encoding: 'utf8' }).trim();
    expect(found).toBe('');
  });
});
