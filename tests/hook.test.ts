// A small check that the React hook is wired to the store. It renders to text on the server side
// (react-dom/server), so no browser is needed. All the real logic is tested in store.test.ts.

import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { createStore } from '../src/state/store.ts';
import { useSubscriptions } from '../src/state/useSubscriptions.ts';
import { FakeStore } from './helpers.ts';
import { STORAGE_KEY } from '../src/data/storage.ts';

function render(storage: FakeStore): string {
  const store = createStore({ storage, seed: exampleSeed, today: () => '2026-12-05', newId: () => 'id' });
  function Probe() {
    const { state } = useSubscriptions(store);
    if (state.phase === 'error') return createElement('p', null, `error:${state.error.kind}`);
    return createElement(
      'p',
      null,
      `subs=${state.data.subscriptions.length} cats=${state.data.categories.length} saved=${state.persistence.kind}`,
    );
  }
  return renderToString(createElement(Probe));
}

describe('useSubscriptions', () => {
  it('shows the seed data on a first run', () => {
    expect(render(new FakeStore())).toContain('subs=4 cats=5 saved=saved');
  });

  it('shows the error phase for corrupt data', () => {
    expect(render(new FakeStore({ [STORAGE_KEY]: '{nope' }))).toContain('error:corrupt');
  });

  it('shows that nothing can be saved when the store is unreadable', () => {
    const storage = new FakeStore();
    storage.failReads = true;
    expect(render(storage)).toContain('saved=unavailable');
  });
});
