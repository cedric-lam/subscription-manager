// The React side of the state layer. It is deliberately thin: all the logic is in store.ts and
// actions.ts, which are tested without a browser.
//
//   const { state, store } = useSubscriptions();
//   state.phase === 'ready'  -> state.data has subscriptions, categories and rates
//   state.phase === 'error'  -> stored data could not be used; show the error screen [R7.6]
//   store.addSubscription(values) etc. return the result, so a form can show field errors

import { useSyncExternalStore } from 'react';
import { activeSeed } from '../data/seed.ts';
import { getBrowserStore } from '../data/storage.ts';
import { todayString } from '../domain/dates.ts';
import { createStore, generateId } from './store.ts';
import type { Store, StoreState } from './store.ts';

let appStore: Store | undefined;

/** The app's one shared store. It is created the first time it is needed, so importing this file does no work. */
export function getAppStore(): Store {
  appStore ??= createStore({
    storage: getBrowserStore(),
    seed: activeSeed,
    today: () => todayString(),
    newId: generateId,
  });
  return appStore;
}

/** Follow a store from a component. The component re-renders whenever the state changes. */
export function useSubscriptions(store: Store = getAppStore()): { state: StoreState; store: Store } {
  // The third argument is the server snapshot. The app is browser-only, but React needs it when rendering to text.
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { state, store };
}
