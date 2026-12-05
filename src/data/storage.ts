// Loading and saving the app's single JSON document [R7.1 to R7.7].
//
// The browser store is passed in (KeyValueStore), so tests use a fake one and the app uses localStorage.
//
// Safety rules:
//  - Data that is corrupt or from an unknown version is NEVER overwritten or deleted here. The
//    caller gets the raw text back and the user chooses what to do [R7.6].
//  - If the store cannot even be READ, the app runs on the seed in memory and must not save,
//    because a later successful write could replace data that is really there.
//  - The seed is copied every time, so the app can never change it.

import { parseAppData, SCHEMA_VERSION } from '../domain/appData.ts';
import type { AppData, SeedData } from '../domain/types.ts';

/** The one localStorage key the app uses [design 3]. */
export const STORAGE_KEY = 'subscription-manager:v1';

/** The part of localStorage the app needs. */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Why stored data could not be used. */
export type LoadErrorKind = 'corrupt' | 'unknown-version';

export interface LoadError {
  kind: LoadErrorKind;
  /** A short, plain-language explanation for the error screen. */
  message: string;
  /** Details for the user, for example which field is wrong. */
  details: string[];
  /** The stored text exactly as found, so it can be downloaded before any reset [design 4.8]. */
  raw: string;
}

export type SaveResult = { ok: true } | { ok: false; error: string };

export type LoadResult =
  | {
      status: 'ok';
      data: AppData;
      /** True when nothing was stored and the seed was loaded [R7.3]. */
      firstRun: boolean;
      /** Subscriptions whose category no longer existed and became Uncategorized [R9.8]. */
      uncategorizedFixed: number;
      /** Set when the first-run save failed. The app still works, but nothing is stored yet. */
      saveError?: string;
    }
  | { status: 'error'; error: LoadError }
  | {
      /** The store could not be read. The app runs in memory on the seed and must not save. */
      status: 'unavailable';
      data: AppData;
      message: string;
    };

/** A fresh document built from a seed. The seed is deep-copied so it can never be changed by the app [R7.5]. */
export function buildInitialData(seed: SeedData): AppData {
  const copy = structuredClone(seed);
  return {
    schemaVersion: SCHEMA_VERSION,
    seeded: true,
    categories: copy.categories,
    subscriptions: copy.subscriptions,
    rates: copy.rates,
  };
}

function describeError(error: unknown): string {
  return error instanceof Error && error.message !== '' ? error.message : 'The browser refused the request.';
}

/** Write the document. Never throws: a full disk or a blocked store returns an error instead [design 4.8]. */
export function save(store: KeyValueStore, data: AppData): SaveResult {
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(data));
    return { ok: true };
  } catch (error) {
    return { ok: false, error: describeError(error) };
  }
}

/**
 * Read the document.
 *  - Nothing stored: load the seed, save it, and report firstRun [R7.3].
 *  - Valid data: return it. Deleting everything later does not bring the seed back,
 *    because `seeded` stays true and the key exists [R7.4].
 *  - Invalid data: return an error with the raw text and change nothing [R7.6].
 */
export function load(store: KeyValueStore, seed: SeedData): LoadResult {
  let raw: string | null;
  try {
    raw = store.getItem(STORAGE_KEY);
  } catch (error) {
    return {
      status: 'unavailable',
      data: buildInitialData(seed),
      message: `This browser does not allow saving data here (${describeError(error)}). You can look around, but changes will not be kept.`,
    };
  }

  if (raw === null) {
    const data = buildInitialData(seed);
    const saved = save(store, data);
    return {
      status: 'ok',
      data,
      firstRun: true,
      uncategorizedFixed: 0,
      ...(saved.ok ? {} : { saveError: saved.error }),
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      status: 'error',
      error: {
        kind: 'corrupt',
        message: 'The saved data could not be read. It is not valid JSON.',
        details: [],
        raw,
      },
    };
  }

  const result = parseAppData(parsed);
  if (!result.ok) {
    const unknownVersion =
      typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) &&
      (parsed as Record<string, unknown>).schemaVersion !== SCHEMA_VERSION;
    return {
      status: 'error',
      error: {
        kind: unknownVersion ? 'unknown-version' : 'corrupt',
        message: unknownVersion
          ? 'The saved data comes from a different version of the app.'
          : 'The saved data has problems and was not loaded.',
        details: result.errors,
        raw,
      },
    };
  }

  return { status: 'ok', data: result.data, firstRun: false, uncategorizedFixed: result.uncategorizedFixed };
}

/** Replace everything (subscriptions, categories and rates) with the seed [R7.5]. The caller must have asked the user first. */
export function resetToSeed(store: KeyValueStore, seed: SeedData): { data: AppData; saved: SaveResult } {
  const data = buildInitialData(seed);
  return { data, saved: save(store, data) };
}

/** The browser's localStorage, or a store that always fails if the browser blocks access to it. */
export function getBrowserStore(): KeyValueStore {
  try {
    const local = globalThis.localStorage;
    // Touching the object can throw in sandboxed frames or when cookies are blocked.
    void local.length;
    return local;
  } catch (error) {
    const message = describeError(error);
    return {
      getItem: () => {
        throw new Error(message);
      },
      setItem: () => {
        throw new Error(message);
      },
    };
  }
}
