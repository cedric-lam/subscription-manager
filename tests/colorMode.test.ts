import { describe, expect, it } from 'vitest';
import {
  browserColorModeDeps,
  COLOR_MODE_KEY,
  createColorModeStore,
  DARK_QUERY,
  parseStoredMode,
  resolveMode,
} from '../src/state/colorMode.ts';
import type { ColorMode, ColorModeDeps, MediaLike, ModeStorage } from '../src/state/colorMode.ts';

// ---------- Fakes: storage that can fail, and a system setting that can flip ----------

class FakeModeStorage implements ModeStorage {
  values = new Map<string, string>();
  writes: Array<[string, string]> = [];
  failReads = false;
  failWrites = false;
  constructor(initial?: string) {
    if (initial !== undefined) this.values.set(COLOR_MODE_KEY, initial);
  }
  getItem(key: string): string | null {
    if (this.failReads) throw new Error('SecurityError');
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.writes.push([key, value]);
    this.values.set(key, value);
  }
}

class FakeMedia implements MediaLike {
  matches: boolean;
  listeners = new Set<(event: { matches: boolean }) => void>();
  constructor(dark: boolean) {
    this.matches = dark;
  }
  addEventListener(_type: 'change', listener: (event: { matches: boolean }) => void) {
    this.listeners.add(listener);
  }
  removeEventListener(_type: 'change', listener: (event: { matches: boolean }) => void) {
    this.listeners.delete(listener);
  }
  /** The user changes their system setting. */
  setSystemDark(dark: boolean) {
    this.matches = dark;
    for (const listener of [...this.listeners]) listener({ matches: dark });
  }
}

function setup(options: { stored?: string; systemDark?: boolean; storage?: ModeStorage | null; media?: MediaLike | null } = {}) {
  const storage = options.storage === undefined ? new FakeModeStorage(options.stored) : options.storage;
  const media = options.media === undefined ? new FakeMedia(options.systemDark ?? false) : options.media;
  const applied: ColorMode[] = [];
  const deps: ColorModeDeps = { storage, media, apply: (mode) => applied.push(mode) };
  const store = createColorModeStore(deps);
  return { store, storage: storage as FakeModeStorage, media: media as FakeMedia, applied };
}

describe('parseStoredMode', () => {
  it('trusts only the two exact words', () => {
    expect(parseStoredMode('bright')).toBe('bright');
    expect(parseStoredMode('dark')).toBe('dark');
  });
  it('ignores anything else, including a damaged or hand-edited value', () => {
    for (const bad of [null, undefined, '', 'Dark', 'BRIGHT', 'light', 'auto', 'system', ' dark', 'dark ', '1', 'true', '{"mode":"dark"}']) {
      expect(parseStoredMode(bad), String(bad)).toBeNull();
    }
  });
});

describe('resolveMode: the saved choice beats the system, otherwise the system decides (R12.2, R12.3)', () => {
  const cases: Array<[ColorMode | null, boolean, ColorMode]> = [
    [null, false, 'bright'],
    [null, true, 'dark'],
    ['bright', false, 'bright'],
    ['bright', true, 'bright'], // the user chose bright although the system is dark
    ['dark', false, 'dark'], // the user chose dark although the system is bright
    ['dark', true, 'dark'],
  ];
  for (const [stored, system, expected] of cases) {
    it(`saved ${stored ?? 'nothing'}, system ${system ? 'dark' : 'bright'} -> ${expected}`, () => {
      expect(resolveMode(stored, system)).toBe(expected);
    });
  }
});

describe('starting up (R12.2, R12.3)', () => {
  it('with nothing saved, follows a bright system', () => {
    const { store, applied } = setup({ systemDark: false });
    expect(store.getState()).toEqual({ mode: 'bright', source: 'system', saved: false });
    expect(applied).toEqual(['bright']);
  });

  it('with nothing saved, follows a dark system', () => {
    const { store, applied } = setup({ systemDark: true });
    expect(store.getState()).toEqual({ mode: 'dark', source: 'system', saved: false });
    expect(applied).toEqual(['dark']);
  });

  it('a saved choice wins over the system, both ways round', () => {
    expect(setup({ stored: 'dark', systemDark: false }).store.getState()).toEqual({ mode: 'dark', source: 'user', saved: true });
    expect(setup({ stored: 'bright', systemDark: true }).store.getState()).toEqual({ mode: 'bright', source: 'user', saved: true });
  });

  it('applies the starting mode to the page straight away, once', () => {
    const { applied } = setup({ stored: 'dark' });
    expect(applied).toEqual(['dark']);
  });

  it('starting up writes nothing: merely opening the app never saves a choice for the user', () => {
    const { storage } = setup({ systemDark: true });
    expect(storage.writes).toEqual([]);
    expect(storage.values.has(COLOR_MODE_KEY)).toBe(false);
  });

  it('ignores a damaged saved value and follows the system', () => {
    expect(setup({ stored: 'purple', systemDark: true }).store.getState()).toMatchObject({ mode: 'dark', source: 'system' });
    expect(setup({ stored: '', systemDark: false }).store.getState()).toMatchObject({ mode: 'bright', source: 'system' });
  });
});

describe('choosing a mode (R12.3)', () => {
  it('saves the word, applies it, and from then on the choice is the user\'s', () => {
    const { store, storage, applied } = setup({ systemDark: false });
    store.set('dark');
    expect(store.getState()).toEqual({ mode: 'dark', source: 'user', saved: true });
    expect(storage.values.get(COLOR_MODE_KEY)).toBe('dark');
    expect(applied).toEqual(['bright', 'dark']);
  });

  it('stores nothing but the word "bright" or "dark" (no personal data) [R12.8]', () => {
    const { store, storage } = setup();
    store.set('dark');
    store.set('bright');
    expect([...storage.values.entries()]).toEqual([[COLOR_MODE_KEY, 'bright']]);
    expect(storage.writes.map(([, v]) => v)).toEqual(['dark', 'bright']);
  });

  it('toggle() switches to the other mode, and back', () => {
    const { store, storage } = setup({ systemDark: false });
    store.toggle();
    expect(store.getState().mode).toBe('dark');
    store.toggle();
    expect(store.getState().mode).toBe('bright');
    expect(storage.values.get(COLOR_MODE_KEY)).toBe('bright');
  });

  it('choosing the SAME mode as the system still counts as the user\'s choice, and is saved', () => {
    const { store, storage } = setup({ systemDark: true });
    store.set('dark');
    expect(store.getState()).toEqual({ mode: 'dark', source: 'user', saved: true });
    expect(storage.values.get(COLOR_MODE_KEY)).toBe('dark');
  });

  it('notifies listeners once per change, with a new state object each time', () => {
    const { store } = setup();
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    const before = store.getState();
    store.set('dark');
    expect(calls).toBe(1);
    expect(store.getState()).not.toBe(before);
    expect(store.getState()).toBe(store.getState()); // stable until something changes
  });

  it('stops notifying a listener that unsubscribed', () => {
    const { store } = setup();
    let calls = 0;
    const off = store.subscribe(() => {
      calls += 1;
    });
    store.set('dark');
    off();
    store.set('bright');
    expect(calls).toBe(1);
  });
});

describe('remembering across visits (R12.3)', () => {
  it('a second store on the same storage starts in the saved mode: the choice survives a reload', () => {
    const storage = new FakeModeStorage();
    const first = createColorModeStore({ storage, media: new FakeMedia(false), apply: () => undefined });
    first.set('dark');

    const applied: ColorMode[] = [];
    const reloaded = createColorModeStore({ storage, media: new FakeMedia(false), apply: (m) => applied.push(m) });
    expect(reloaded.getState()).toEqual({ mode: 'dark', source: 'user', saved: true });
    expect(applied).toEqual(['dark']);
  });

  it('the saved choice still beats a changed system setting after the reload', () => {
    const storage = new FakeModeStorage();
    createColorModeStore({ storage, media: new FakeMedia(false), apply: () => undefined }).set('bright');
    const reloaded = createColorModeStore({ storage, media: new FakeMedia(true), apply: () => undefined }); // system now dark
    expect(reloaded.getState().mode).toBe('bright');
  });

  it('the latest choice is the one remembered', () => {
    const storage = new FakeModeStorage();
    const first = createColorModeStore({ storage, media: null, apply: () => undefined });
    first.set('dark');
    first.set('bright');
    first.set('dark');
    expect(createColorModeStore({ storage, media: null, apply: () => undefined }).getState().mode).toBe('dark');
  });
});

describe('following the system while the user has not chosen (R12.2)', () => {
  it('updates when the system flips, in both directions, and applies each change', () => {
    const { store, media, applied } = setup({ systemDark: false });
    media.setSystemDark(true);
    expect(store.getState()).toEqual({ mode: 'dark', source: 'system', saved: false });
    media.setSystemDark(false);
    expect(store.getState()).toEqual({ mode: 'bright', source: 'system', saved: false });
    expect(applied).toEqual(['bright', 'dark', 'bright']);
  });

  it('does not save a system-driven change: it is not the user\'s choice', () => {
    const { media, storage } = setup({ systemDark: false });
    media.setSystemDark(true);
    expect(storage.writes).toEqual([]);
  });

  it('does not notify when the system "changes" to the mode it already is in', () => {
    const { store, media } = setup({ systemDark: true });
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    media.setSystemDark(true);
    expect(calls).toBe(0);
  });

  it('STOPS following the system once the user has chosen', () => {
    const { store, media } = setup({ systemDark: false });
    store.set('bright');
    media.setSystemDark(true);
    expect(store.getState().mode).toBe('bright');
    media.setSystemDark(false);
    media.setSystemDark(true);
    expect(store.getState().mode).toBe('bright');
  });

  it('a saved choice at start-up is not overridden by the system flipping', () => {
    const { store, media } = setup({ stored: 'dark', systemDark: false });
    media.setSystemDark(false);
    media.setSystemDark(true);
    media.setSystemDark(false);
    expect(store.getState()).toMatchObject({ mode: 'dark', source: 'user' });
  });

  it('dispose() stops listening to the system and drops listeners', () => {
    const { store, media } = setup({ systemDark: false });
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    expect(media.listeners.size).toBe(1);
    store.dispose();
    expect(media.listeners.size).toBe(0);
    media.setSystemDark(true);
    expect(calls).toBe(0);
  });
});

describe('when the browser gets in the way (R12.3)', () => {
  it('blocked storage on read: starts from the system and does not crash', () => {
    const storage = new FakeModeStorage('dark');
    storage.failReads = true;
    const { store } = setup({ storage, systemDark: false });
    expect(store.getState()).toMatchObject({ mode: 'bright', source: 'system' });
  });

  it('blocked or full storage on write: the choice still applies for this visit, and says it was not saved', () => {
    const storage = new FakeModeStorage();
    storage.failWrites = true;
    const { store, applied } = setup({ storage });
    expect(() => store.set('dark')).not.toThrow();
    expect(store.getState()).toEqual({ mode: 'dark', source: 'user', saved: false });
    expect(applied.at(-1)).toBe('dark');
  });

  it('still follows the system after a failed save? No: it is the user\'s choice for this visit', () => {
    const storage = new FakeModeStorage();
    storage.failWrites = true;
    const { store, media } = setup({ storage });
    store.set('dark');
    media.setSystemDark(false);
    expect(store.getState().mode).toBe('dark');
  });

  it('a later successful save marks it saved again', () => {
    const storage = new FakeModeStorage();
    storage.failWrites = true;
    const { store } = setup({ storage });
    store.set('dark');
    storage.failWrites = false;
    store.set('bright');
    expect(store.getState()).toEqual({ mode: 'bright', source: 'user', saved: true });
  });

  it('no storage at all: works, and says nothing was saved', () => {
    const { store } = setup({ storage: null });
    store.set('dark');
    expect(store.getState()).toEqual({ mode: 'dark', source: 'user', saved: false });
  });

  it('no matchMedia at all: the system counts as bright, and choosing still works', () => {
    const { store } = setup({ media: null });
    expect(store.getState().mode).toBe('bright');
    store.toggle();
    expect(store.getState().mode).toBe('dark');
  });

  it('an old browser whose media query cannot listen for changes still works', () => {
    const media: MediaLike = { matches: true };
    const { store } = setup({ media });
    expect(store.getState().mode).toBe('dark');
    expect(() => store.dispose()).not.toThrow();
  });
});

describe('the real browser pieces (no browser here, so they must be safe)', () => {
  it('browserColorModeDeps does not throw without a document or matchMedia, and apply does nothing', () => {
    // These tests run on a server-like environment: there is no document and no matchMedia.
    const deps = browserColorModeDeps();
    expect(deps.media).toBeNull();
    expect(() => deps.apply('dark')).not.toThrow();
  });

  it('a store built from them starts bright with nothing saved', () => {
    const store = createColorModeStore(browserColorModeDeps());
    expect(store.getState().mode).toBe('bright');
  });

  it('uses the standard query for "the system is set to dark"', () => {
    expect(DARK_QUERY).toBe('(prefers-color-scheme: dark)');
  });
});
