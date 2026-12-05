// Shared helpers for tests that render screens to HTML (not a test file).

import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App.tsx';
import { exampleSeed } from '../src/data/seed.example.ts';
import { createStore } from '../src/state/store.ts';
import type { Store } from '../src/state/store.ts';
import { FakeStore } from './helpers.ts';

/** A store on a fixed date. Optionally set the TRY rate to the acceptance value, 0.2, like a user would in the Rates dialog. */
export function makeStore(today = '2026-12-05', options: { acceptanceRate?: boolean; storage?: FakeStore } = {}) {
  const storage = options.storage ?? new FakeStore();
  const clock = { today };
  let n = 0;
  const store = createStore({ storage, seed: exampleSeed, today: () => clock.today, newId: () => `id-${(n += 1)}` });
  if (options.acceptanceRate) store.updateRates({ perUnitHKD: { TRY: 0.2 }, updatedOn: '2026-12-05' });
  return { store, storage, clock };
}

export const html = (store: Store, initialView: 'active' | 'graveyard' = 'active') =>
  renderToStaticMarkup(<App store={store} initialView={initialView} />);

/** The text of the page with tags removed and spaces tidied, so tests read like a person would. */
export const text = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** Everything between the first occurrence of `start` and the next `end`, for checking one part of the page. */
export const between = (markup: string, start: string, end: string) => {
  const from = markup.indexOf(start);
  if (from < 0) throw new Error(`"${start}" not found`);
  const to = markup.indexOf(end, from + start.length);
  return markup.slice(from, to < 0 ? undefined : to);
};

/**
 * One category card inside the "By category" section. A card contains lists of its own, so cutting at the first
 * closing list item would stop too early. Cards are separated by the start of the next card, so cut there instead.
 */
export const categoryCard = (markup: string, name: string): string => {
  const section = between(markup, 'id="by-category-title"', '</section>');
  const from = section.indexOf(`data-category="${name}"`);
  if (from < 0) throw new Error(`no category card for ${name}`);
  const next = section.indexOf('data-category="', from + 1);
  return section.slice(from, next < 0 ? undefined : next);
};

/** One tombstone card in the Graveyard, found by the subscription id. */
export const tombstone = (markup: string, id: string): string => {
  const from = markup.indexOf(`data-subscription-id="${id}"`);
  if (from < 0) throw new Error(`no tombstone for ${id}`);
  const next = markup.indexOf('data-subscription-id="', from + 1);
  return markup.slice(from, next < 0 ? undefined : next);
};
