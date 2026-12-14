// Bright or dark mode [R12].
//
//  - With no saved choice, the app follows the system setting (prefers-color-scheme), and keeps following it if the
//    system setting changes while the app is open [R12.2].
//  - Once the user chooses, the choice is saved in this browser and wins over the system setting from then on [R12.3].
//  - The mode is applied as an attribute on the <html> element (data-mode), above every view and dialog [R12.5].
//
// No React in here. The browser pieces (storage, the media query, the page) are passed in, so tests control them.
// Anything the browser refuses (blocked storage, no matchMedia, no document) is handled, never thrown.

export type ColorMode = 'bright' | 'dark';

/** The one localStorage key for the mode. It holds only the word "bright" or "dark" [R12.8]. */
export const COLOR_MODE_KEY = 'subscription-manager:color-mode';

/** The media query for "the system is set to dark". */
export const DARK_QUERY = '(prefers-color-scheme: dark)';

/** A saved value is only trusted if it is exactly one of the two words. Anything else is ignored [R12.3]. */
export function parseStoredMode(value: string | null | undefined): ColorMode | null {
  return value === 'bright' || value === 'dark' ? value : null;
}

/** What the mode is: the user's saved choice if there is one, otherwise the system setting [R12.2, R12.3]. */
export function resolveMode(stored: ColorMode | null, systemPrefersDark: boolean): ColorMode {
  return stored ?? (systemPrefersDark ? 'dark' : 'bright');
}

export interface ColorModeState {
  mode: ColorMode;
  /** "system" until the user chooses. Then "user". */
  source: 'system' | 'user';
  /** For a user choice: whether it was saved in this browser. False when storage is blocked or full. */
  saved: boolean;
}

/** The part of localStorage the mode needs. */
export interface ModeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** The part of a MediaQueryList the mode needs. addEventListener may be missing in very old browsers. */
export interface MediaLike {
  readonly matches: boolean;
  addEventListener?(type: 'change', listener: (event: { matches: boolean }) => void): void;
  removeEventListener?(type: 'change', listener: (event: { matches: boolean }) => void): void;
}

export interface ColorModeDeps {
  /** null when the browser has no usable storage. */
  storage: ModeStorage | null;
  /** null when the browser has no matchMedia. The system is then treated as bright. */
  media: MediaLike | null;
  /** Puts the mode on the page. */
  apply: (mode: ColorMode) => void;
}

export interface ColorModeStore {
  getState(): ColorModeState;
  subscribe(listener: () => void): () => void;
  /** The user chooses a mode. It is saved and applied, and wins over the system from now on. */
  set(mode: ColorMode): void;
  /** Switch to the other mode. */
  toggle(): void;
  /** Stop listening to the system setting. Tests use it. The app keeps its store for its whole life. */
  dispose(): void;
}

export function createColorModeStore(deps: ColorModeDeps): ColorModeStore {
  const listeners = new Set<() => void>();

  let stored: ColorMode | null = null;
  try {
    stored = parseStoredMode(deps.storage?.getItem(COLOR_MODE_KEY));
  } catch {
    stored = null; // blocked storage: behave as if nothing was saved
  }

  const systemDark = () => deps.media?.matches === true;

  let state: ColorModeState = {
    mode: resolveMode(stored, systemDark()),
    source: stored === null ? 'system' : 'user',
    saved: stored !== null,
  };
  deps.apply(state.mode);

  function setState(next: ColorModeState): void {
    state = next;
    deps.apply(state.mode);
    for (const listener of [...listeners]) listener();
  }

  // Follow the system setting, but only while the user has not chosen [R12.2].
  const onSystemChange = (event: { matches: boolean }) => {
    if (state.source !== 'system') return;
    const mode = resolveMode(null, event.matches);
    if (mode !== state.mode) setState({ mode, source: 'system', saved: false });
  };
  deps.media?.addEventListener?.('change', onSystemChange);

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    set(mode) {
      let saved = true;
      try {
        if (!deps.storage) throw new Error('no storage');
        deps.storage.setItem(COLOR_MODE_KEY, mode);
      } catch {
        saved = false; // the choice still applies for this visit
      }
      setState({ mode, source: 'user', saved });
    },

    toggle() {
      this.set(state.mode === 'dark' ? 'bright' : 'dark');
    },

    dispose() {
      deps.media?.removeEventListener?.('change', onSystemChange);
      listeners.clear();
    },
  };
}

/** The real browser pieces. Safe where there is no browser (a server render) and where the browser blocks things. */
export function browserColorModeDeps(): ColorModeDeps {
  let storage: ModeStorage | null = null;
  try {
    storage = globalThis.localStorage ?? null;
  } catch {
    storage = null; // reading the property can throw in sandboxed frames
  }

  let media: MediaLike | null = null;
  try {
    media = typeof globalThis.matchMedia === 'function' ? globalThis.matchMedia(DARK_QUERY) : null;
  } catch {
    media = null;
  }

  return {
    storage,
    media,
    apply: (mode) => {
      if (typeof document !== 'undefined') document.documentElement.setAttribute('data-mode', mode);
    },
  };
}
