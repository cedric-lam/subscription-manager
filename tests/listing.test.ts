import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildCancelled, buildActiveRows } from '../src/domain/listing.ts';
import type { Subscription } from '../src/domain/types.ts';

const TODAY = '2026-12-05';
const subs = (): Subscription[] => structuredClone(exampleSeed.subscriptions);
const cats = () => structuredClone(exampleSeed.categories);

function make(overrides: Partial<Subscription> & { id: string }): Subscription {
  return {
    name: overrides.id,
    account: '',
    priceMinor: 1000,
    currency: 'HKD',
    cycle: 'yearly',
    renewalDate: '2027-06-01',
    status: 'active',
    categoryId: null,
    notes: '',
    ...overrides,
  };
}

describe('buildActiveRows: acceptance section A, through the real function', () => {
  const rows = buildActiveRows(subs(), cats(), TODAY);

  it('lists the four subscriptions earliest first', () => {
    expect(rows.map((r) => r.subscription.name)).toEqual([
      'Google AI Pro (Turkey)',
      'X Premium',
      'Google AI Pro (Hong Kong)',
      'X Legacy Premium',
    ]);
  });

  it('has the effective dates, day counts and categories from the requirements', () => {
    expect(rows.map((r) => [r.nextDate, r.daysUntil, r.categoryName])).toEqual([
      ['2026-12-16', 11, 'AI'],
      ['2027-02-02', 59, 'AI'],
      ['2027-08-24', 262, 'AI'],
      ['2027-11-29', 359, 'Entertainment'],
    ]);
  });

  it('shows "then 2027-01-16" for the Turkey plan, from its cycle (R2.7, R2.8)', () => {
    expect(rows[0]?.followingDate).toBe('2027-01-16');
  });

  it('has no reminder for any row on 2026-12-05 (acceptance B1)', () => {
    expect(rows.every((r) => r.reminder === null)).toBe(true);
  });
});

describe('buildActiveRows: rules', () => {
  it('leaves out cancelled subscriptions (R6.1)', () => {
    const list = subs().map((s) => (s.id === 'seed-x-premium' ? { ...s, status: 'cancelled' as const, cancelledOn: TODAY } : s));
    expect(buildActiveRows(list, cats(), TODAY).map((r) => r.subscription.id)).not.toContain('seed-x-premium');
    expect(buildActiveRows(list, cats(), TODAY)).toHaveLength(3);
  });

  it('sorts by the EFFECTIVE date, not the stored one (R2.1, R2.4)', () => {
    const list = [
      make({ id: 'a', cycle: 'monthly', renewalDate: '2026-01-31' }), // stored long ago, next charge 2026-12-31
      make({ id: 'b', cycle: 'yearly', renewalDate: '2027-01-10' }),
    ];
    const rows = buildActiveRows(list, [], TODAY);
    expect(rows.map((r) => [r.subscription.id, r.nextDate])).toEqual([
      ['a', '2026-12-31'],
      ['b', '2027-01-10'],
    ]);
  });

  it('orders equal dates by name, A to Z, then by id (R2.2)', () => {
    const list = [
      make({ id: '3', name: 'Charlie', renewalDate: '2027-01-01' }),
      make({ id: '2', name: 'Alpha', renewalDate: '2027-01-01' }),
      make({ id: '1', name: 'Alpha', renewalDate: '2027-01-01' }),
      make({ id: '4', name: 'Bravo', renewalDate: '2027-01-01' }),
    ];
    expect(buildActiveRows(list, [], TODAY).map((r) => r.subscription.id)).toEqual(['1', '2', '4', '3']);
  });

  it('gives the same order whatever order the data came in', () => {
    const forward = subs();
    const backward = [...forward].reverse();
    expect(buildActiveRows(forward, cats(), TODAY).map((r) => r.subscription.id)).toEqual(
      buildActiveRows(backward, cats(), TODAY).map((r) => r.subscription.id),
    );
  });

  it('shows "today" for a plan renewing today (R2.6)', () => {
    const rows = buildActiveRows([make({ id: 'x', cycle: 'monthly', renewalDate: TODAY })], [], TODAY);
    expect(rows[0]?.daysUntil).toBe(0);
    expect(rows[0]?.reminder?.label).toBe('Due today');
  });

  it('labels a subscription with a missing category as Uncategorized (R9.1, R9.8)', () => {
    const rows = buildActiveRows([make({ id: 'a', categoryId: null }), make({ id: 'b', categoryId: 'gone' })], cats(), TODAY);
    expect(rows.map((r) => r.categoryName)).toEqual(['Uncategorized', 'Uncategorized']);
  });

  it('carries the reminder for rows that have one, using the cycle rule (R3)', () => {
    const list = [
      make({ id: 'monthly', cycle: 'monthly', renewalDate: '2026-12-09' }), // 4 days, monthly -> urgent
      make({ id: 'yearly', cycle: 'yearly', renewalDate: '2026-12-25' }), // 20 days, yearly -> soon
      make({ id: 'monthly-far', cycle: 'monthly', renewalDate: '2026-12-25' }), // 20 days, monthly -> none
    ];
    const rows = buildActiveRows(list, [], TODAY);
    const tier = (id: string) => rows.find((r) => r.subscription.id === id)?.reminder?.tier ?? null;
    expect(tier('monthly')).toBe('urgent');
    expect(tier('yearly')).toBe('soon');
    expect(tier('monthly-far')).toBeNull();
  });

  it('does not change its input', () => {
    const list = subs();
    const snapshot = JSON.stringify(list);
    buildActiveRows(list, cats(), TODAY);
    expect(JSON.stringify(list)).toBe(snapshot);
  });
});

describe('buildCancelled', () => {
  it('returns only cancelled subscriptions, most recently cancelled first', () => {
    const list = [
      make({ id: 'a', status: 'cancelled', cancelledOn: '2026-10-01' }),
      make({ id: 'b', status: 'cancelled', cancelledOn: '2026-12-01' }),
      make({ id: 'c' }),
      make({ id: 'd', status: 'cancelled', cancelledOn: '2026-11-15' }),
    ];
    expect(buildCancelled(list).map((s) => s.id)).toEqual(['b', 'd', 'a']);
  });
});
