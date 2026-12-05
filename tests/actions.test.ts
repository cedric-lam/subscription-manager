import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildInitialData } from '../src/data/storage.ts';
import { daysUntilRenewal } from '../src/domain/renewal.ts';
import { computeTotals, presentTotals } from '../src/domain/totals.ts';
import {
  addCategoryAction,
  addSubscription,
  cancelSubscription,
  deleteCategoryAction,
  deleteSubscription,
  renameCategoryAction,
  resurrectSubscription,
  updateRates,
  updateSubscription,
} from '../src/state/actions.ts';
import type { AppData } from '../src/domain/types.ts';
import type { SubscriptionFormValues } from '../src/domain/validation.ts';

const TODAY = '2026-12-05';
const CTX = { today: TODAY };
const fresh = (): AppData => buildInitialData(exampleSeed);

function formValues(overrides: Partial<SubscriptionFormValues> = {}): SubscriptionFormValues {
  return {
    name: 'Netflix',
    account: 'demo@example.com',
    price: '78',
    currency: 'HKD',
    cycle: 'monthly',
    renewalDate: '2026-12-20',
    status: 'active',
    cancelledOn: '',
    categoryId: 'seed-cat-entertainment',
    notes: '',
    ...overrides,
  };
}

/** Runs an action and proves the input data object was not changed. */
function withoutMutation<T>(data: AppData, run: (d: AppData) => T): T {
  const snapshot = JSON.stringify(data);
  const result = run(data);
  expect(JSON.stringify(data)).toBe(snapshot);
  return result;
}

describe('addSubscription (R1.1, R1.2)', () => {
  it('adds a valid subscription at the end with the given id and the price in minor units', () => {
    const data = fresh();
    const result = withoutMutation(data, (d) => addSubscription(d, formValues(), { ...CTX, newId: 'new-1' }));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.subscriptions).toHaveLength(5);
      expect(result.data.subscriptions[4]).toEqual({
        id: 'new-1',
        name: 'Netflix',
        account: 'demo@example.com',
        priceMinor: 7800,
        currency: 'HKD',
        cycle: 'monthly',
        renewalDate: '2026-12-20',
        status: 'active',
        categoryId: 'seed-cat-entertainment',
        notes: '',
      });
      expect(result.subscription.id).toBe('new-1');
    }
  });

  it('refuses invalid input with field errors and returns no new data (R1.3, R1.4)', () => {
    const data = fresh();
    const result = withoutMutation(data, (d) =>
      addSubscription(d, formValues({ price: '0', renewalDate: '2027-02-30' }), { ...CTX, newId: 'new-1' }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(['price', 'renewalDate']);
  });

  it('refuses an id that is already used instead of overwriting', () => {
    const result = addSubscription(fresh(), formValues(), { ...CTX, newId: 'seed-x-premium' });
    expect(result.ok).toBe(false);
  });

  it('turns an unknown category into Uncategorized', () => {
    const result = addSubscription(fresh(), formValues({ categoryId: 'nope' }), { ...CTX, newId: 'n' });
    expect(result.ok && result.subscription.categoryId).toBeNull();
  });

  it('can add a subscription that is already cancelled, with today as its cancellation date (R6.7)', () => {
    const result = addSubscription(fresh(), formValues({ status: 'cancelled' }), { ...CTX, newId: 'n' });
    expect(result.ok && result.subscription.cancelledOn).toBe(TODAY);
  });

  it('lets two subscriptions share a name, because they are separate subscriptions (R4.5)', () => {
    const result = addSubscription(fresh(), formValues({ name: 'Google AI Pro (Hong Kong)' }), { ...CTX, newId: 'n' });
    expect(result.ok).toBe(true);
    expect(result.ok && result.data.subscriptions.filter((s) => s.name === 'Google AI Pro (Hong Kong)')).toHaveLength(2);
  });
});

describe('updateSubscription (R1.5)', () => {
  it('replaces the subscription, keeps its id and position, and changes nothing else', () => {
    const data = fresh();
    const result = withoutMutation(data, (d) =>
      updateSubscription(d, 'seed-google-ai-pro-hk', formValues({ name: 'Google AI Pro HK', price: '1,700' }), CTX),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      const index = data.subscriptions.findIndex((s) => s.id === 'seed-google-ai-pro-hk');
      expect(result.data.subscriptions[index]?.id).toBe('seed-google-ai-pro-hk');
      expect(result.data.subscriptions[index]?.name).toBe('Google AI Pro HK');
      expect(result.data.subscriptions[index]?.priceMinor).toBe(170000);
      expect(result.data.subscriptions.map((s) => s.id)).toEqual(data.subscriptions.map((s) => s.id));
      expect(result.data.subscriptions.filter((_, i) => i !== index)).toEqual(data.subscriptions.filter((_, i) => i !== index));
    }
  });

  it('changes totals immediately (R1.5)', () => {
    const data = fresh();
    const rates = { perUnitHKD: { TRY: 0.2 }, updatedOn: TODAY };
    const before = computeTotals(data.subscriptions, rates).yearlyMinor.HKD;
    const result = updateSubscription(data, 'seed-x-legacy-premium', formValues({ name: 'X Legacy Premium', price: '640', cycle: 'yearly' }), CTX);
    expect(result.ok).toBe(true);
    if (result.ok) {
      const after = computeTotals(result.data.subscriptions, rates).yearlyMinor.HKD;
      expect((after ?? 0) - (before ?? 0)).toBe(10000); // 540 -> 640
    }
  });

  it('moving a subscription to cancelled sets the cancellation date; moving it back to active removes it', () => {
    const cancelled = updateSubscription(fresh(), 'seed-x-premium', formValues({ name: 'X Premium', status: 'cancelled' }), CTX);
    expect(cancelled.ok && cancelled.subscription.cancelledOn).toBe(TODAY);
    if (cancelled.ok) {
      const active = updateSubscription(cancelled.data, 'seed-x-premium', formValues({ name: 'X Premium', status: 'active' }), CTX);
      expect(active.ok && 'cancelledOn' in active.subscription).toBe(false);
    }
  });

  it('refuses invalid input and an unknown id, returning errors and no data', () => {
    const data = fresh();
    expect(withoutMutation(data, (d) => updateSubscription(d, 'seed-x-premium', formValues({ name: '' }), CTX)).ok).toBe(false);
    expect(withoutMutation(data, (d) => updateSubscription(d, 'missing', formValues(), CTX)).ok).toBe(false);
  });
});

describe('deleteSubscription (R1.6)', () => {
  it('removes exactly that subscription', () => {
    const data = fresh();
    const result = withoutMutation(data, (d) => deleteSubscription(d, 'seed-x-premium'));
    expect(result.ok && result.data.subscriptions.map((s) => s.id)).toEqual([
      'seed-google-ai-pro-tr',
      'seed-google-ai-pro-hk',
      'seed-x-legacy-premium',
    ]);
  });

  it('refuses an unknown id', () => {
    expect(deleteSubscription(fresh(), 'missing').ok).toBe(false);
  });

  it('works for a subscription in the Graveyard too (R6.5)', () => {
    const cancelled = cancelSubscription(fresh(), 'seed-x-premium', CTX);
    if (!cancelled.ok) throw new Error('setup failed');
    const result = deleteSubscription(cancelled.data, 'seed-x-premium');
    expect(result.ok && result.data.subscriptions).toHaveLength(3);
  });
});

describe('cancelSubscription (R6.1 to R6.3, acceptance F)', () => {
  it('sets status and today as the cancellation date, and keeps the category', () => {
    const data = fresh();
    const result = withoutMutation(data, (d) => cancelSubscription(d, 'seed-x-premium', CTX));
    expect(result.ok).toBe(true);
    if (result.ok) {
      const xp = result.data.subscriptions.find((s) => s.id === 'seed-x-premium');
      expect(xp?.status).toBe('cancelled');
      expect(xp?.cancelledOn).toBe(TODAY);
      expect(xp?.categoryId).toBe('seed-cat-ai');
      expect(xp?.renewalDate).toBe('2027-02-02'); // the old date is kept as the record
    }
  });

  it('takes the plan out of the totals: HKD yearly 2,128.00, approx 2,655.98', () => {
    const result = cancelSubscription(fresh(), 'seed-x-premium', CTX);
    if (!result.ok) throw new Error('setup failed');
    const totals = computeTotals(result.data.subscriptions, { perUnitHKD: { TRY: 0.2 }, updatedOn: TODAY });
    expect(totals.yearlyMinor.HKD).toBe(212800);
    expect(presentTotals(totals).yearlyApproxHKDMinor).toBe(265598);
  });

  it('refuses an unknown id and a subscription that is already cancelled', () => {
    expect(cancelSubscription(fresh(), 'missing', CTX).ok).toBe(false);
    const once = cancelSubscription(fresh(), 'seed-x-premium', CTX);
    if (!once.ok) throw new Error('setup failed');
    const twice = cancelSubscription(once.data, 'seed-x-premium', { today: '2026-12-09' });
    expect(twice.ok).toBe(false);
    expect(once.data.subscriptions.find((s) => s.id === 'seed-x-premium')?.cancelledOn).toBe(TODAY); // date not overwritten
  });
});

describe('resurrectSubscription (R6.4, acceptance F)', () => {
  const cancelledData = (): AppData => {
    const result = cancelSubscription(fresh(), 'seed-x-premium', CTX);
    if (!result.ok) throw new Error('setup failed');
    return result.data;
  };

  it('needs a new date, sets the status to active, removes the cancellation date and keeps the category', () => {
    const data = cancelledData();
    const result = withoutMutation(data, (d) => resurrectSubscription(d, 'seed-x-premium', '2027-03-02'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      const xp = result.data.subscriptions.find((s) => s.id === 'seed-x-premium');
      expect(xp?.status).toBe('active');
      expect(xp?.renewalDate).toBe('2027-03-02');
      expect(xp).not.toHaveProperty('cancelledOn');
      expect(xp?.categoryId).toBe('seed-cat-ai');
    }
  });

  it('never reuses the old date: an empty or invalid date is refused and nothing changes', () => {
    const data = cancelledData();
    for (const bad of ['', '   ', '2027-02-30', 'tomorrow', '02/03/2027']) {
      const result = withoutMutation(data, (d) => resurrectSubscription(d, 'seed-x-premium', bad));
      expect(result.ok).toBe(false);
    }
  });

  it('brings the totals back to section C', () => {
    const result = resurrectSubscription(cancelledData(), 'seed-x-premium', '2027-03-02');
    if (!result.ok) throw new Error('setup failed');
    const totals = computeTotals(result.data.subscriptions, { perUnitHKD: { TRY: 0.2 }, updatedOn: TODAY });
    expect(totals.yearlyMinor.HKD).toBe(500800);
    expect(presentTotals(totals).yearlyApproxHKDMinor).toBe(553598);
  });

  it('uses the new date for the effective renewal', () => {
    const result = resurrectSubscription(cancelledData(), 'seed-x-premium', '2027-03-02');
    if (!result.ok) throw new Error('setup failed');
    const xp = result.data.subscriptions.find((s) => s.id === 'seed-x-premium')!;
    expect(daysUntilRenewal(xp, TODAY)).toBe(87);
  });

  it('refuses to resurrect without a new date, so the old date is never reused: it stays cancelled (R6.4)', () => {
    const data = cancelledData();
    const oldDate = data.subscriptions.find((s) => s.id === 'seed-x-premium')!.renewalDate;
    for (const noDate of ['', '   ']) {
      const result = withoutMutation(data, (d) => resurrectSubscription(d, 'seed-x-premium', noDate));
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error).toContain('Enter the next renewal date');
    }
    // And even when the old date is typed in, that is the user's choice: the new date replaces it.
    const same = resurrectSubscription(data, 'seed-x-premium', oldDate);
    expect(same.ok).toBe(true);
  });

  it('refuses a subscription that is not cancelled, and an unknown id', () => {
    expect(resurrectSubscription(fresh(), 'seed-x-premium', '2027-03-02').ok).toBe(false);
    expect(resurrectSubscription(cancelledData(), 'missing', '2027-03-02').ok).toBe(false);
  });
});

describe('category actions (R9.2 to R9.5)', () => {
  it('adds a category at the end and returns its id', () => {
    const data = fresh();
    const result = withoutMutation(data, (d) => addCategoryAction(d, ' Hobbies ', 'cat-hobbies'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.categoryId).toBe('cat-hobbies');
      expect(result.data.categories.map((c) => c.name)).toEqual([
        'AI', 'Trading Service', 'Trading Tools', 'Software', 'Entertainment', 'Hobbies',
      ]);
      expect(result.data.subscriptions).toEqual(data.subscriptions);
    }
  });

  it('refuses duplicates in any case and the reserved name, changing nothing', () => {
    const data = fresh();
    for (const name of ['ai', 'AI', 'Uncategorized', '', 'x'.repeat(41)]) {
      expect(withoutMutation(data, (d) => addCategoryAction(d, name, 'x')).ok).toBe(false);
    }
  });

  it('renames: the id and the subscriptions stay, only the name changes (G5)', () => {
    const data = fresh();
    const result = withoutMutation(data, (d) => renameCategoryAction(d, 'seed-cat-ai', 'AI Tools'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.categories[0]).toEqual({ id: 'seed-cat-ai', name: 'AI Tools' });
      expect(result.data.subscriptions).toEqual(data.subscriptions);
    }
  });

  it('refuses a rename to another category\'s name, to "Uncategorized", or of an unknown id', () => {
    const data = fresh();
    expect(renameCategoryAction(data, 'seed-cat-ai', 'software').ok).toBe(false);
    expect(renameCategoryAction(data, 'seed-cat-ai', 'Uncategorized').ok).toBe(false);
    expect(renameCategoryAction(data, 'nope', 'Whatever').ok).toBe(false);
  });

  it('deletes a category, moves its three subscriptions to Uncategorized and deletes none (G5)', () => {
    const data = fresh();
    const result = withoutMutation(data, (d) => deleteCategoryAction(d, 'seed-cat-ai'));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.movedCount).toBe(3);
      expect(result.data.categories.map((c) => c.id)).not.toContain('seed-cat-ai');
      expect(result.data.subscriptions).toHaveLength(4);
      expect(result.data.subscriptions.filter((s) => s.categoryId === null)).toHaveLength(3);
      const rates = { perUnitHKD: { TRY: 0.2 }, updatedOn: TODAY };
      expect(computeTotals(result.data.subscriptions, rates)).toEqual(computeTotals(data.subscriptions, rates));
    }
  });

  it('refuses to delete an unknown category', () => {
    expect(deleteCategoryAction(fresh(), 'nope').ok).toBe(false);
  });
});

describe('updateRates (R5.2 to R5.4)', () => {
  it('saves new rates and the date, and removes a rate set to null', () => {
    const data = fresh();
    const result = withoutMutation(data, (d) =>
      updateRates(d, { perUnitHKD: { TRY: 0.31, USD: 7.8 }, updatedOn: '2026-12-09' }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data.rates).toEqual({ perUnitHKD: { TRY: 0.31, USD: 7.8 }, updatedOn: '2026-12-09' });

    const removed = updateRates(data, { perUnitHKD: { TRY: null }, updatedOn: '2026-12-09' });
    expect(removed.ok && removed.data.rates.perUnitHKD).toEqual({});
  });

  it('keeps the current rate of any currency the input does not mention', () => {
    const result = updateRates(fresh(), { perUnitHKD: { USD: 7.8 }, updatedOn: '2026-12-09' });
    expect(result.ok && result.data.rates.perUnitHKD).toEqual({ TRY: 0.157, USD: 7.8 });
  });

  it('refuses zero, negative, NaN and Infinity, naming the currency', () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const result = updateRates(fresh(), { perUnitHKD: { TRY: bad }, updatedOn: '2026-12-09' });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.TRY).toBeDefined();
    }
  });

  it('refuses an invalid date', () => {
    const result = updateRates(fresh(), { perUnitHKD: {}, updatedOn: '2026-02-30' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.updatedOn).toBeDefined();
  });

  it('can never set a rate for HKD: HKD is always 1', () => {
    const result = updateRates(fresh(), { perUnitHKD: { HKD: 9 }, updatedOn: '2026-12-09' });
    expect(result.ok && 'HKD' in result.data.rates.perUnitHKD).toBe(false);
  });

  it('changes the HKD approx immediately (R5.3)', () => {
    const data = fresh();
    const result = updateRates(data, { perUnitHKD: { TRY: 0.2 }, updatedOn: TODAY });
    if (!result.ok) throw new Error('setup failed');
    const approx = (d: AppData) => presentTotals(computeTotals(d.subscriptions, d.rates)).yearlyApproxHKDMinor;
    expect(approx(result.data)).toBe(553598); // at 0.2
    expect(approx(data)).not.toBe(553598); // at the 0.157 placeholder
  });
});
