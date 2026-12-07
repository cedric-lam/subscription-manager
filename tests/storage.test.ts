import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildInitialData, load, resetToSeed, save, STORAGE_KEY } from '../src/data/storage.ts';
import type { AppData } from '../src/domain/types.ts';
import { FakeStore } from './helpers.ts';

const expectedSeedData = () => buildInitialData(exampleSeed);

function okResult(store: FakeStore) {
  const result = load(store, exampleSeed);
  if (result.status !== 'ok') throw new Error(`expected ok, got ${result.status}`);
  return result;
}

describe('first run (R7.3)', () => {
  it('loads the seed, sets the seeded marker, and saves it', () => {
    const store = new FakeStore();
    const result = okResult(store);
    expect(result.firstRun).toBe(true);
    expect(result.data).toEqual(expectedSeedData());
    expect(result.data.seeded).toBe(true);
    expect(result.data.schemaVersion).toBe(1);
    expect(result.data.subscriptions).toHaveLength(4);
    expect(result.data.categories).toHaveLength(5);
    expect(store.writes).toHaveLength(1);
    expect(store.writes[0]?.key).toBe(STORAGE_KEY);
  });

  it('seeds only once: a second load reads what was saved and writes nothing', () => {
    const store = new FakeStore();
    okResult(store);
    const second = okResult(store);
    expect(second.firstRun).toBe(false);
    expect(second.data).toEqual(expectedSeedData());
    expect(store.writes).toHaveLength(1);
  });

  it('does not bring seed data back when the stored data is loaded even if the seed has changed', () => {
    const store = new FakeStore();
    okResult(store);
    const changedSeed = { ...exampleSeed, subscriptions: [] };
    const again = load(store, changedSeed);
    expect(again.status === 'ok' && again.data.subscriptions).toHaveLength(4);
  });

  it('still works when the first save fails, and reports it (full or blocked storage)', () => {
    const store = new FakeStore();
    store.failWrites = true;
    const result = okResult(store);
    expect(result.firstRun).toBe(true);
    expect(result.data).toEqual(expectedSeedData());
    expect(result.saveError).toContain('full');
  });
});

describe('deleting everything does not re-seed (R7.4)', () => {
  it('stays empty after a reload', () => {
    const store = new FakeStore();
    const first = okResult(store);
    const empty: AppData = { ...first.data, subscriptions: [], categories: [] };
    expect(save(store, empty)).toEqual({ ok: true });

    const reloaded = okResult(store);
    expect(reloaded.firstRun).toBe(false);
    expect(reloaded.data.subscriptions).toEqual([]);
    expect(reloaded.data.categories).toEqual([]);
    expect(reloaded.data.seeded).toBe(true);
  });
});

describe('save and load round trip (R7.2)', () => {
  it('restores exactly what was saved, including cancelled subscriptions, categories and rates', () => {
    const store = new FakeStore();
    const first = okResult(store);
    const changed: AppData = {
      ...first.data,
      categories: [...first.data.categories, { id: 'c-new', name: 'Hobbies' }],
      subscriptions: first.data.subscriptions.map((s) =>
        s.id === 'seed-x-premium' ? { ...s, status: 'cancelled' as const, cancelledOn: '2026-12-05', categoryId: 'c-new' } : s,
      ),
      rates: { perUnitHKD: { TRY: 0.31, USD: 7.8 }, updatedOn: '2026-12-06' },
    };
    save(store, changed);
    expect(okResult(store).data).toEqual(changed);
  });
});

describe('corrupt data is never overwritten (R7.6)', () => {
  const originals: Array<[string, string]> = [
    ['not JSON', '{this is not json'],
    ['an empty string', ''],
    ['JSON of the wrong shape', '[1,2,3]'],
    ['JSON with a bad subscription', JSON.stringify({ ...expectedSeedData(), subscriptions: [{ id: 'x' }] })],
  ];

  for (const [label, text] of originals) {
    it(`returns an error, the raw text and writes nothing (${label})`, () => {
      const store = new FakeStore({ [STORAGE_KEY]: text });
      const result = load(store, exampleSeed);
      expect(result.status).toBe('error');
      if (result.status === 'error') {
        expect(result.error.kind).toBe('corrupt');
        expect(result.error.raw).toBe(text);
        expect(result.error.message.length).toBeGreaterThan(0);
      }
      expect(store.writes).toHaveLength(0);
      expect(store.values.get(STORAGE_KEY)).toBe(text);
    });
  }

  it('lists what is wrong in "details" for a bad subscription', () => {
    const text = JSON.stringify({ ...expectedSeedData(), subscriptions: [{ id: 'x' }] });
    const result = load(new FakeStore({ [STORAGE_KEY]: text }), exampleSeed);
    expect(result.status === 'error' && result.error.details.length).toBeGreaterThan(0);
  });
});

describe('unknown version is not loaded and not overwritten (R7.6, R7.7)', () => {
  it('reports unknown-version and keeps the stored text', () => {
    const text = JSON.stringify({ ...expectedSeedData(), schemaVersion: 2 });
    const store = new FakeStore({ [STORAGE_KEY]: text });
    const result = load(store, exampleSeed);
    expect(result.status).toBe('error');
    if (result.status === 'error') {
      expect(result.error.kind).toBe('unknown-version');
      expect(result.error.raw).toBe(text);
    }
    expect(store.writes).toHaveLength(0);
  });

  it('treats a missing version as unknown too', () => {
    const { schemaVersion: _version, ...rest } = expectedSeedData();
    const store = new FakeStore({ [STORAGE_KEY]: JSON.stringify(rest) });
    const result = load(store, exampleSeed);
    expect(result.status === 'error' && result.error.kind).toBe('unknown-version');
  });
});

describe('a category that no longer exists (R9.8)', () => {
  it('becomes Uncategorized on load and is counted, without an error', () => {
    const doc = expectedSeedData();
    doc.subscriptions[0] = { ...doc.subscriptions[0]!, categoryId: 'gone' };
    const store = new FakeStore({ [STORAGE_KEY]: JSON.stringify(doc) });
    const result = okResult(store);
    expect(result.data.subscriptions[0]?.categoryId).toBeNull();
    expect(result.uncategorizedFixed).toBe(1);
  });
});

describe('storage that cannot be read: nothing is ever written', () => {
  it('returns "unavailable" with the seed in memory and writes nothing', () => {
    const store = new FakeStore({ [STORAGE_KEY]: JSON.stringify({ ...expectedSeedData(), subscriptions: [] }) });
    store.failReads = true;
    const result = load(store, exampleSeed);
    expect(result.status).toBe('unavailable');
    if (result.status === 'unavailable') {
      expect(result.data).toEqual(expectedSeedData());
      expect(result.message).toContain('not allow saving');
    }
    expect(store.writes).toHaveLength(0);
    expect(store.values.get(STORAGE_KEY)).toContain('"subscriptions":[]'); // the real data is untouched
  });
});

describe('save never throws (design 4.8)', () => {
  it('returns the error when the store is full', () => {
    const store = new FakeStore();
    store.failWrites = true;
    const result = save(store, expectedSeedData());
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain('full');
  });
});

describe('reset to seed (R7.5)', () => {
  it('replaces subscriptions, categories and rates, and leaves no duplicates', () => {
    const store = new FakeStore();
    const first = okResult(store);
    const messy: AppData = {
      ...first.data,
      categories: [...first.data.categories.slice(1), { id: 'c-extra', name: 'Extra' }],
      subscriptions: [
        ...first.data.subscriptions.map((s) => ({ ...s, priceMinor: 1, status: 'cancelled' as const, cancelledOn: '2026-12-05' })),
        { ...first.data.subscriptions[0]!, id: 'my-own', name: 'My own' },
      ],
      rates: { perUnitHKD: { TRY: 9, USD: 1 }, updatedOn: '2030-01-01' },
    };
    save(store, messy);

    const { data, saved } = resetToSeed(store, exampleSeed);
    expect(saved).toEqual({ ok: true });
    expect(data).toEqual(expectedSeedData());
    expect(okResult(store).data).toEqual(expectedSeedData());
    expect(new Set(data.subscriptions.map((s) => s.id)).size).toBe(4);
    expect(new Set(data.categories.map((c) => c.id)).size).toBe(5);
  });

  it('is repeatable: resetting twice gives the same result, not a doubled one', () => {
    const store = new FakeStore();
    resetToSeed(store, exampleSeed);
    const again = resetToSeed(store, exampleSeed);
    expect(again.data.subscriptions).toHaveLength(4);
    expect(again.data.categories).toHaveLength(5);
  });

  it('reports a failed save', () => {
    const store = new FakeStore();
    store.failWrites = true;
    expect(resetToSeed(store, exampleSeed).saved.ok).toBe(false);
  });
});

describe('the seed can never be changed by the app (R7.5)', () => {
  it('gives out copies, so editing loaded data leaves the seed alone', () => {
    const before = JSON.stringify(exampleSeed);
    const store = new FakeStore();
    const { data } = okResult(store);
    data.subscriptions[0]!.priceMinor = 1;
    data.categories.pop();
    data.rates.perUnitHKD.TRY = 99;
    resetToSeed(store, exampleSeed).data.subscriptions.length = 0;
    expect(JSON.stringify(exampleSeed)).toBe(before);
  });
});
