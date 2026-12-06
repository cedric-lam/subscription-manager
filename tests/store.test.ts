import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildInitialData, STORAGE_KEY } from '../src/data/storage.ts';
import { generateId, createStore } from '../src/state/store.ts';
import type { Store, StoreState } from '../src/state/store.ts';
import type { AppData } from '../src/domain/types.ts';
import { buildBackup, parseBackup } from '../src/domain/backup.ts';
import type { SubscriptionFormValues } from '../src/domain/validation.ts';
import { FakeStore } from './helpers.ts';

function makeStore(storage = new FakeStore(), today = '2026-12-05') {
  let counter = 0;
  const clock = { today };
  const store = createStore({
    storage,
    seed: exampleSeed,
    today: () => clock.today,
    newId: () => `id-${(counter += 1)}`,
  });
  return { store, storage, clock };
}

function ready(store: Store): Extract<StoreState, { phase: 'ready' }> {
  const state = store.getState();
  if (state.phase !== 'ready') throw new Error(`expected ready, got ${state.phase}`);
  return state;
}

const form = (overrides: Partial<SubscriptionFormValues> = {}): SubscriptionFormValues => ({
  name: 'Netflix',
  account: '',
  price: '78',
  currency: 'HKD',
  cycle: 'monthly',
  renewalDate: '2026-12-20',
  status: 'active',
  cancelledOn: '',
  categoryId: 'seed-cat-entertainment',
  notes: '',
  ...overrides,
});

const savedData = (storage: FakeStore): AppData => JSON.parse(storage.values.get(STORAGE_KEY) ?? 'null') as AppData;

describe('starting up', () => {
  it('first run: loads and saves the seed (R7.3)', () => {
    const { store, storage } = makeStore();
    const state = ready(store);
    expect(state.firstRun).toBe(true);
    expect(state.persistence).toEqual({ kind: 'saved' });
    expect(state.data).toEqual(buildInitialData(exampleSeed));
    expect(storage.writes).toHaveLength(1);
  });

  it('later runs load what was stored and do not seed again (R7.2, R7.4)', () => {
    const storage = new FakeStore();
    const first = makeStore(storage);
    first.store.deleteSubscription('seed-x-premium');
    const second = makeStore(storage);
    expect(ready(second.store).firstRun).toBe(false);
    expect(ready(second.store).data.subscriptions).toHaveLength(3);
  });

  it('corrupt data gives the error phase, with the raw text, and writes nothing (R7.6)', () => {
    const storage = new FakeStore({ [STORAGE_KEY]: '{oops' });
    const { store } = makeStore(storage);
    const state = store.getState();
    expect(state.phase).toBe('error');
    if (state.phase === 'error') {
      expect(state.error.kind).toBe('corrupt');
      expect(state.error.raw).toBe('{oops');
    }
    expect(storage.writes).toHaveLength(0);
  });

  it('an unreadable store gives a ready state that says nothing will be saved', () => {
    const storage = new FakeStore();
    storage.failReads = true;
    const { store } = makeStore(storage);
    const state = ready(store);
    expect(state.persistence.kind).toBe('unavailable');
    expect(state.data.subscriptions).toHaveLength(4);
  });
});

describe('saving after each change (R1.5)', () => {
  it('saves every successful action', () => {
    const { store, storage } = makeStore();
    const startWrites = storage.writes.length;

    store.addSubscription(form());
    store.cancelSubscription('seed-x-premium');
    store.addCategory('Hobbies');
    store.updateRates({ perUnitHKD: { USD: 7.8 }, updatedOn: '2026-12-06' });

    expect(storage.writes.length).toBe(startWrites + 4);
    expect(savedData(storage)).toEqual(ready(store).data);
    expect(savedData(storage).subscriptions).toHaveLength(5);
    expect(savedData(storage).categories).toHaveLength(6);
    expect(savedData(storage).rates.perUnitHKD.USD).toBe(7.8);
  });

  it('a failed action changes nothing and saves nothing', () => {
    const { store, storage } = makeStore();
    const before = ready(store);
    const writes = storage.writes.length;

    expect(store.addSubscription(form({ price: '-1' })).ok).toBe(false);
    expect(store.deleteSubscription('missing').ok).toBe(false);
    expect(store.addCategory('ai').ok).toBe(false);
    expect(store.restoreSubscription('seed-x-premium', '2027-03-02').ok).toBe(false); // not cancelled
    expect(store.updateRates({ perUnitHKD: { TRY: 0 }, updatedOn: '2026-12-06' }).ok).toBe(false);

    expect(storage.writes).toHaveLength(writes);
    expect(store.getState()).toBe(before); // the very same object: no change, no re-render
  });

  it('uses the clock at the time of the action (R6.2)', () => {
    const { store, clock } = makeStore();
    clock.today = '2026-12-09';
    store.cancelSubscription('seed-x-premium');
    expect(ready(store).data.subscriptions.find((s) => s.id === 'seed-x-premium')?.cancelledOn).toBe('2026-12-09');
    clock.today = '2026-12-10'; // a tab left open overnight
    store.cancelSubscription('seed-google-ai-pro-tr');
    expect(ready(store).data.subscriptions.find((s) => s.id === 'seed-google-ai-pro-tr')?.cancelledOn).toBe('2026-12-10');
  });

  it('gives new subscriptions and categories fresh ids', () => {
    const { store } = makeStore();
    const sub = store.addSubscription(form());
    const cat = store.addCategory('Hobbies');
    expect(sub.ok && sub.subscription.id).toBe('id-1');
    expect(cat.ok && cat.categoryId).toBe('id-2');
  });

  it('covers the whole cancel, restore, rename and delete-category flow (acceptance F and G5)', () => {
    const { store, storage } = makeStore();
    expect(store.cancelSubscription('seed-x-premium').ok).toBe(true);
    expect(store.restoreSubscription('seed-x-premium', '2027-03-02').ok).toBe(true);
    expect(store.renameCategory('seed-cat-ai', 'AI Tools').ok).toBe(true);
    const deleted = store.deleteCategory('seed-cat-ai');
    expect(deleted.ok && deleted.movedCount).toBe(3);
    expect(ready(store).data.subscriptions).toHaveLength(4);
    expect(savedData(storage)).toEqual(ready(store).data);
  });
});

describe('when saving fails', () => {
  it('keeps the change in memory and says the save failed, then recovers on the next good save', () => {
    const { store, storage } = makeStore();
    storage.failWrites = true;
    const result = store.addSubscription(form());
    expect(result.ok).toBe(true);
    expect(ready(store).data.subscriptions).toHaveLength(5);
    expect(ready(store).persistence.kind).toBe('failed');

    storage.failWrites = false;
    store.addCategory('Hobbies');
    expect(ready(store).persistence).toEqual({ kind: 'saved' });
    expect(savedData(storage).subscriptions).toHaveLength(5); // the earlier change is saved with this one
  });

  it('reports a failed first-run save', () => {
    const storage = new FakeStore();
    storage.failWrites = true;
    const { store } = makeStore(storage);
    expect(ready(store).persistence.kind).toBe('failed');
  });
});

describe('an unreadable store is never written to', () => {
  it('lets the user work in memory, but writes nothing, even after changes and a reset', () => {
    const real = JSON.stringify({ ...buildInitialData(exampleSeed), subscriptions: [] });
    const storage = new FakeStore({ [STORAGE_KEY]: real });
    storage.failReads = true;
    const { store } = makeStore(storage);

    store.addSubscription(form());
    store.cancelSubscription('seed-x-premium');
    store.resetToSeed();

    expect(storage.writes).toHaveLength(0);
    expect(storage.values.get(STORAGE_KEY)).toBe(real); // the real data was never touched
    expect(ready(store).persistence.kind).toBe('unavailable');
    expect(ready(store).data).toEqual(buildInitialData(exampleSeed));
  });
});

describe('the error screen', () => {
  it('actions do nothing and return an error while on the error screen', () => {
    const storage = new FakeStore({ [STORAGE_KEY]: 'garbage' });
    const { store } = makeStore(storage);
    expect(store.addSubscription(form()).ok).toBe(false);
    expect(store.deleteSubscription('x').ok).toBe(false);
    expect(store.addCategory('X').ok).toBe(false);
    expect(storage.writes).toHaveLength(0);
    expect(store.getState().phase).toBe('error');
  });

  it('resetFromError replaces the bad data with the seed only when asked', () => {
    const storage = new FakeStore({ [STORAGE_KEY]: 'garbage' });
    const { store } = makeStore(storage);
    expect(storage.values.get(STORAGE_KEY)).toBe('garbage'); // not reset automatically
    store.resetFromError();
    expect(ready(store).data).toEqual(buildInitialData(exampleSeed));
    expect(savedData(storage)).toEqual(buildInitialData(exampleSeed));
  });

  it('resetFromError does nothing when the app is not on the error screen', () => {
    const { store } = makeStore();
    store.deleteSubscription('seed-x-premium');
    store.resetFromError();
    expect(ready(store).data.subscriptions).toHaveLength(3);
  });
});

describe('reset to seed (R7.5)', () => {
  it('replaces subscriptions, categories and rates, with no duplicates', () => {
    const { store, storage } = makeStore();
    store.addSubscription(form());
    store.addCategory('Hobbies');
    store.updateRates({ perUnitHKD: { TRY: 0.9 }, updatedOn: '2030-01-01' });
    store.resetToSeed();
    expect(ready(store).data).toEqual(buildInitialData(exampleSeed));
    expect(savedData(storage)).toEqual(buildInitialData(exampleSeed));
  });
});

describe('importing a backup (R10.5)', () => {
  const backupOf = (store: Store, today = '2026-12-05') => {
    const result = parseBackup(buildBackup(ready(store).data, today).json);
    if (!result.ok) throw new Error('setup: the backup should be valid');
    return result.data;
  };

  it('replaces EVERYTHING: subscriptions, categories and rates, with nothing left from before (no merge)', () => {
    const source = makeStore();
    source.store.addSubscription(form({ name: 'From the backup' }));
    source.store.addCategory('Backup category');
    source.store.updateRates({ perUnitHKD: { USD: 7.8 }, updatedOn: '2026-12-01' });
    const imported = backupOf(source.store);

    const target = makeStore();
    target.store.addSubscription(form({ name: 'Only in the app' }));
    target.store.addCategory('Only here');
    target.store.updateRates({ perUnitHKD: { TRY: 0.9, EUR: 8 }, updatedOn: '2030-01-01' });

    expect(target.store.importBackup(imported)).toEqual({ ok: true });
    const data = ready(target.store).data;
    expect(data.subscriptions.map((s) => s.name)).toContain('From the backup');
    expect(data.subscriptions.map((s) => s.name)).not.toContain('Only in the app');
    expect(data.categories.map((c) => c.name)).toContain('Backup category');
    expect(data.categories.map((c) => c.name)).not.toContain('Only here');
    expect(data.rates).toEqual(imported.rates);
    expect(data.rates.perUnitHKD.EUR).toBeUndefined(); // a rate that was only in the app is gone
    expect(data).toEqual(imported);
  });

  it('saves what it imported, so a reload shows it', () => {
    const source = makeStore();
    source.store.addSubscription(form({ name: 'Saved by import' }));
    const imported = backupOf(source.store);

    const target = makeStore();
    target.store.importBackup(imported);
    expect(savedData(target.storage)).toEqual(imported);

    const reloaded = makeStore(target.storage);
    expect(ready(reloaded.store).data).toEqual(imported);
    expect(ready(reloaded.store).firstRun).toBe(false);
  });

  it('the demo data does not come back afterwards, even after an import of an EMPTY backup and a reload (R7.4)', () => {
    const empty: AppData = { ...buildInitialData(exampleSeed), subscriptions: [], categories: [] };
    const parsed = parseBackup(buildBackup(empty, '2026-12-05').json);
    if (!parsed.ok) throw new Error('setup');
    const target = makeStore();
    target.store.importBackup(parsed.data);
    const reloaded = makeStore(target.storage);
    expect(ready(reloaded.store).data.subscriptions).toEqual([]);
    expect(ready(reloaded.store).data.categories).toEqual([]);
  });

  it('brings back exactly the exported state: export, change the app, import', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium');
    store.renameCategory('seed-cat-ai', 'AI Tools');
    const exported = buildBackup(ready(store).data, '2026-12-05');
    const before = ready(store).data;

    store.deleteSubscription('seed-google-ai-pro-hk');
    store.addCategory('Later');
    store.updateRates({ perUnitHKD: { TRY: 0.9 }, updatedOn: '2031-01-01' });
    expect(ready(store).data).not.toEqual(before);

    const parsed = parseBackup(exported.json);
    if (!parsed.ok) throw new Error('setup');
    store.importBackup(parsed.data);
    expect(ready(store).data).toEqual(before);
  });

  it('notifies listeners once, and the new state is a new object', () => {
    const { store } = makeStore();
    let calls = 0;
    store.subscribe(() => {
      calls += 1;
    });
    const before = store.getState();
    store.importBackup(backupOf(store));
    expect(calls).toBe(1);
    expect(store.getState()).not.toBe(before);
  });

  it('keeps the import in memory and says the save failed, when the storage is full', () => {
    const { store, storage } = makeStore();
    const imported = backupOf(store);
    storage.failWrites = true;
    store.addCategory('x'); // the app is now on a failed save
    store.importBackup({ ...imported, categories: [] });
    expect(ready(store).data.categories).toEqual([]);
    expect(ready(store).persistence.kind).toBe('failed');
  });

  it('never writes when the browser store could not be read, even for an import', () => {
    const real = JSON.stringify({ ...buildInitialData(exampleSeed), subscriptions: [] });
    const storage = new FakeStore({ [STORAGE_KEY]: real });
    storage.failReads = true;
    const { store } = makeStore(storage);
    const parsed = parseBackup(buildBackup(buildInitialData(exampleSeed), '2026-12-05').json);
    if (!parsed.ok) throw new Error('setup');

    store.importBackup(parsed.data);
    expect(storage.writes).toHaveLength(0);
    expect(storage.values.get(STORAGE_KEY)).toBe(real); // the real data was never touched
    expect(ready(store).persistence.kind).toBe('unavailable');
  });

  it('is refused on the error screen, so unreadable saved data is never replaced except by the explicit Reset', () => {
    const storage = new FakeStore({ [STORAGE_KEY]: 'garbage' });
    const { store } = makeStore(storage);
    const parsed = parseBackup(buildBackup(buildInitialData(exampleSeed), '2026-12-05').json);
    if (!parsed.ok) throw new Error('setup');

    const result = store.importBackup(parsed.data);
    expect(result.ok).toBe(false);
    expect(store.getState().phase).toBe('error');
    expect(storage.writes).toHaveLength(0);
    expect(storage.values.get(STORAGE_KEY)).toBe('garbage');
  });

  it('does not share objects with the imported data, so editing the app cannot change the parsed file', () => {
    const source = makeStore();
    const imported = backupOf(source.store);
    const snapshot = JSON.stringify(imported);
    const target = makeStore();
    target.store.importBackup(imported);
    target.store.cancelSubscription('seed-x-premium');
    target.store.addCategory('More');
    expect(JSON.stringify(imported)).toBe(snapshot);
  });
});

describe('subscribing (what React relies on)', () => {
  it('notifies listeners on a change, not on a failed action, and stops after unsubscribe', () => {
    const { store } = makeStore();
    let calls = 0;
    const unsubscribe = store.subscribe(() => {
      calls += 1;
    });

    store.addSubscription(form({ price: 'x' })); // fails
    expect(calls).toBe(0);
    store.addCategory('Hobbies');
    expect(calls).toBe(1);
    store.resetToSeed();
    expect(calls).toBe(2);

    unsubscribe();
    store.addCategory('More');
    expect(calls).toBe(2);
  });

  it('returns the same state object until something changes', () => {
    const { store } = makeStore();
    const a = store.getState();
    expect(store.getState()).toBe(a);
    store.addCategory('Hobbies');
    expect(store.getState()).not.toBe(a);
  });

  it('a new state is visible to listeners when they are called', () => {
    const { store } = makeStore();
    let seen = 0;
    store.subscribe(() => {
      seen = ready(store).data.categories.length;
    });
    store.addCategory('Hobbies');
    expect(seen).toBe(6);
  });
});

describe('generateId', () => {
  it('gives distinct ids', () => {
    const ids = new Set(Array.from({ length: 200 }, () => generateId()));
    expect(ids.size).toBe(200);
  });

  it('still works when crypto.randomUUID is missing (an http page that is not localhost)', () => {
    const original = globalThis.crypto;
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true });
    try {
      const ids = new Set(Array.from({ length: 200 }, () => generateId()));
      expect(ids.size).toBe(200);
      for (const id of ids) expect(id.length).toBeGreaterThan(8);
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true });
    }
  });
});
