// The React side of the mode. Thin on purpose: the logic is in colorMode.ts, which is tested without a browser.

import { useSyncExternalStore } from 'react';
import { browserColorModeDeps, createColorModeStore } from './colorMode.ts';
import type { ColorModeState, ColorModeStore } from './colorMode.ts';

let appStore: ColorModeStore | undefined;

/** The app's one shared mode store. Created the first time it is needed, so importing this file does no work. */
export function getAppColorModeStore(): ColorModeStore {
  appStore ??= createColorModeStore(browserColorModeDeps());
  return appStore;
}

/** Follow the mode from a component. The component re-renders when it changes. */
export function useColorMode(store: ColorModeStore = getAppColorModeStore()): { state: ColorModeState; store: ColorModeStore } {
  // The third argument is the server snapshot, needed when rendering to text.
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  return { state, store };
}
