// "Jingle Bells" (James Lord Pierpont, 1857, public domain) as plain data: the chorus, in C major, 4/4 time.
// There is no audio file anywhere in the app. The sound is made by WebAudio from this list [R11.2].
//
// A note is [name, beats]. A quarter note is 1 beat, a half note 2, a dotted quarter 1.5, an eighth 0.5.

export type NoteName = string;
export type Note = readonly [name: NoteName, beats: number];

/** Each bar adds up to 4 beats. tests/music.test.ts checks this, so a wrong note length cannot slip in. */
export const BARS: readonly (readonly Note[])[] = [
  // Jingle bells, jingle bells, jingle all the way
  [['E4', 1], ['E4', 1], ['E4', 2]],
  [['E4', 1], ['E4', 1], ['E4', 2]],
  [['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5]],
  [['E4', 4]],
  // Oh what fun it is to ride in a one-horse open sleigh, hey!
  [['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5]],
  [['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5]],
  [['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1]],
  [['D4', 2], ['G4', 2]],
  // Jingle bells, jingle bells, jingle all the way
  [['E4', 1], ['E4', 1], ['E4', 2]],
  [['E4', 1], ['E4', 1], ['E4', 2]],
  [['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5]],
  [['E4', 4]],
  // Oh what fun it is to ride in a one-horse open sleigh
  [['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5]],
  [['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5]],
  [['G4', 1], ['G4', 1], ['F4', 1], ['D4', 1]],
  [['C4', 4]],
];

export const MELODY: readonly Note[] = BARS.flat();

/** A lively but gentle tempo, in beats per minute. */
export const TEMPO_BPM = 132;

const SEMITONES: Record<string, number> = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };

/** The frequency of a note name such as "E4" or "F#3", in hertz. A4 is 440 Hz. */
export function noteFrequency(name: NoteName): number {
  const match = /^([A-G])([#b]?)(\d)$/.exec(name);
  if (!match) throw new Error(`Not a note name: "${name}"`);
  const letter = match[1] as string;
  const accidental = match[2];
  const octave = Number(match[3]);
  const semitonesFromA4 = (SEMITONES[letter] as number) + (octave - 4) * 12 + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
  return 440 * 2 ** (semitonesFromA4 / 12);
}

export interface ScheduledNote {
  frequency: number;
  /** Seconds from the start of the tune. */
  start: number;
  /** How long the note sounds, a little shorter than its written length so repeated notes stay separate. */
  duration: number;
}

export interface ScheduledMelody {
  notes: ScheduledNote[];
  /** The length of one whole pass of the tune, in seconds. */
  totalSeconds: number;
}

/** Turn the melody into start times and lengths in seconds. Pure, so the timing is tested exactly. */
export function scheduleMelody(melody: readonly Note[] = MELODY, bpm: number = TEMPO_BPM): ScheduledMelody {
  const secondsPerBeat = 60 / bpm;
  const notes: ScheduledNote[] = [];
  let beat = 0;
  for (const [name, beats] of melody) {
    notes.push({
      frequency: noteFrequency(name),
      start: beat * secondsPerBeat,
      duration: beats * secondsPerBeat * 0.9,
    });
    beat += beats;
  }
  return { notes, totalSeconds: beat * secondsPerBeat };
}
