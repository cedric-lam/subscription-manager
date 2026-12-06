// Shared test helpers (not a test file).

import type { KeyValueStore } from '../src/data/storage.ts';

/** An in-memory stand-in for localStorage that records every write, so tests can prove a value was not touched. */
export class FakeStore implements KeyValueStore {
  values = new Map<string, string>();
  writes: Array<{ key: string; value: string }> = [];
  failReads = false;
  failWrites = false;

  constructor(initial: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(initial)) this.values.set(key, value);
  }

  getItem(key: string): string | null {
    if (this.failReads) throw new Error('SecurityError: access denied');
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError: storage is full');
    this.writes.push({ key, value });
    this.values.set(key, value);
  }
}
