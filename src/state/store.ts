// The app's state holder. It connects storage and the pure actions: it keeps the current data,
// tells listeners when it changes, and saves after every successful change [R1.5, R7.2].
//
// It has no React in it, so it is tested directly. The React hook (useSubscriptions.ts) is a thin wrapper.
//
// Rules this file enforces:
//  - A failed action changes nothing and saves nothing.
//  - If a save fails, the change stays in memory and the state says so, so the screen can warn the user.
//  - If the store could not be READ, nothing is ever written ("unavailable"), because a later write could
//    replace real data that was simply unreachable at that moment.
//  - Corrupt or unknown-version data is never reset automatically. The user chooses [R7.6].
//  - getState() returns the same object until something changes, which React requires.

import { load, resetToSeed, save } from '../data/storage.ts';
import type { KeyValueStore, LoadError } from '../data/storage.ts';
import type { AppData, DateString, SeedData } from '../domain/types.ts';
import type { SubscriptionFormValues } from '../domain/validation.ts';
import {
  addCategoryAction,
  addSubscription,
  cancelSubscription,
  deleteCategoryAction,
  deleteSubscription,
  renameCategoryAction,
  replaceAllData,
  restoreSubscription,
  updateRates,
  updateSubscription,
} from './actions.ts';
import type {
  CategoryActionResult,
  RatesActionResult,
  RatesInput,
  SimpleActionResult,
  SubscriptionActionResult,
} from './actions.ts';

/** Whether the latest data is safely stored. */
export type Persistence =
  /** Saved. */
  | { kind: 'saved' }
  /** The last save failed (full or blocked storage). Changes exist only in this browser tab until a save works. */
  | { kind: 'failed'; message: string }
  /** The store could not be read, so nothing is saved at all this session. */
  | { kind: 'unavailable'; message: string };

export type StoreState =
  | {
      phase: 'ready';
      data: AppData;
      persistence: Persistence;
      /** Subscriptions that were moved to Uncategorized while loading because their category was gone [R9.8]. */
      uncategorizedFixed: number;
      /** True only for the very first load, when the seed data was put in place [R7.3]. */
      firstRun: boolean;
    }
  | { phase: 'error'; error: LoadError };

export interface StoreDependencies {
  storage: KeyValueStore;
  seed: SeedData;
  /** The user's local date. Called each time an action needs it, so a tab left open overnight stays correct. */
  today: () => DateString;
  /** Makes a new unique id. */
  newId: () => string;
}

export interface Store {
  getState(): StoreState;
  subscribe(listener: () => void): () => void;
  today(): DateString;

  addSubscription(values: SubscriptionFormValues): SubscriptionActionResult;
  updateSubscription(id: string, values: SubscriptionFormValues): SubscriptionActionResult;
  deleteSubscription(id: string): SimpleActionResult;
  cancelSubscription(id: string): SimpleActionResult;
  restoreSubscription(id: string, newRenewalDate: string): SimpleActionResult;

  addCategory(name: string): CategoryActionResult;
  renameCategory(id: string, name: string): CategoryActionResult;
  deleteCategory(id: string): ReturnType<typeof deleteCategoryAction>;

  updateRates(input: RatesInput): RatesActionResult;

  /** Replace EVERYTHING with data from a checked backup file [R10.5]. The screen must show the summary and ask first. */
  importBackup(imported: AppData): { ok: true } | { ok: false; error: string };

  /** Replace everything with the seed [R7.5]. The screen must ask the user first. */
  resetToSeed(): void;
  /** From the error screen: replace the unreadable data with the seed. The screen must ask the user first. */
  resetFromError(): void;
}

/** A unique id. crypto.randomUUID needs a secure page (https or localhost), so there is a fallback. */
export function generateId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const random = () => Math.random().toString(16).slice(2, 10).padEnd(8, '0');
  return `id-${Date.now().toString(16)}-${random()}${random()}`;
}

export function createStore(deps: StoreDependencies): Store {
  const listeners = new Set<() => void>();

  function fromLoad(result: ReturnType<typeof load>): StoreState {
    switch (result.status) {
      case 'ok':
        return {
          phase: 'ready',
          data: result.data,
          persistence: result.saveError ? { kind: 'failed', message: result.saveError } : { kind: 'saved' },
          uncategorizedFixed: result.uncategorizedFixed,
          firstRun: result.firstRun,
        };
      case 'unavailable':
        return {
          phase: 'ready',
          data: result.data,
          persistence: { kind: 'unavailable', message: result.message },
          uncategorizedFixed: 0,
          firstRun: false,
        };
      case 'error':
        return { phase: 'error', error: result.error };
    }
  }

  let state: StoreState = fromLoad(load(deps.storage, deps.seed));

  function setState(next: StoreState): void {
    state = next;
    for (const listener of [...listeners]) listener();
  }

  /** Store new data. Saves it unless the store is unavailable, and records whether the save worked. */
  function commit(data: AppData): void {
    if (state.phase !== 'ready') return;
    if (state.persistence.kind === 'unavailable') {
      setState({ ...state, data, firstRun: false });
      return;
    }
    const saved = save(deps.storage, data);
    setState({
      ...state,
      data,
      firstRun: false,
      persistence: saved.ok ? { kind: 'saved' } : { kind: 'failed', message: saved.error },
    });
  }

  /** The current data, or null when the app is on the error screen. */
  function currentData(): AppData | null {
    return state.phase === 'ready' ? state.data : null;
  }

  const noData = { ok: false as const, error: 'The app has no data loaded.' };

  return {
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    today: () => deps.today(),

    addSubscription(values) {
      const data = currentData();
      if (!data) return { ok: false, errors: { name: noData.error } };
      const result = addSubscription(data, values, { today: deps.today(), newId: deps.newId() });
      if (result.ok) commit(result.data);
      return result;
    },

    updateSubscription(id, values) {
      const data = currentData();
      if (!data) return { ok: false, errors: { name: noData.error } };
      const result = updateSubscription(data, id, values, { today: deps.today() });
      if (result.ok) commit(result.data);
      return result;
    },

    deleteSubscription(id) {
      const data = currentData();
      if (!data) return noData;
      const result = deleteSubscription(data, id);
      if (result.ok) commit(result.data);
      return result;
    },

    cancelSubscription(id) {
      const data = currentData();
      if (!data) return noData;
      const result = cancelSubscription(data, id, { today: deps.today() });
      if (result.ok) commit(result.data);
      return result;
    },

    restoreSubscription(id, newRenewalDate) {
      const data = currentData();
      if (!data) return noData;
      const result = restoreSubscription(data, id, newRenewalDate);
      if (result.ok) commit(result.data);
      return result;
    },

    addCategory(name) {
      const data = currentData();
      if (!data) return noData;
      const result = addCategoryAction(data, name, deps.newId());
      if (result.ok) commit(result.data);
      return result;
    },

    renameCategory(id, name) {
      const data = currentData();
      if (!data) return noData;
      const result = renameCategoryAction(data, id, name);
      if (result.ok) commit(result.data);
      return result;
    },

    deleteCategory(id) {
      const data = currentData();
      if (!data) return noData;
      const result = deleteCategoryAction(data, id);
      if (result.ok) commit(result.data);
      return result;
    },

    updateRates(input) {
      const data = currentData();
      if (!data) return { ok: false, errors: { updatedOn: noData.error } };
      const result = updateRates(data, input);
      if (result.ok) commit(result.data);
      return result;
    },

    importBackup(imported) {
      const data = currentData();
      if (!data) return noData; // never replace unreadable saved data except through the explicit Reset on the error screen
      commit(replaceAllData(imported));
      return { ok: true };
    },

    resetToSeed() {
      if (state.phase === 'ready' && state.persistence.kind === 'unavailable') {
        // Nothing can be saved, so only the in-memory data goes back to the seed.
        const { data } = resetToSeed({ getItem: () => null, setItem: () => undefined }, deps.seed);
        setState({ ...state, data, firstRun: false });
        return;
      }
      const { data, saved } = resetToSeed(deps.storage, deps.seed);
      setState({
        phase: 'ready',
        data,
        persistence: saved.ok ? { kind: 'saved' } : { kind: 'failed', message: saved.error },
        uncategorizedFixed: 0,
        firstRun: false,
      });
    },

    resetFromError() {
      if (state.phase !== 'error') return;
      const { data, saved } = resetToSeed(deps.storage, deps.seed);
      setState({
        phase: 'ready',
        data,
        persistence: saved.ok ? { kind: 'saved' } : { kind: 'failed', message: saved.error },
        uncategorizedFixed: 0,
        firstRun: false,
      });
    },
  };
}
