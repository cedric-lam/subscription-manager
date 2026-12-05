import { describe, expect, it } from 'vitest';
import {
  annualMinor,
  computeCancelledTotals,
  computeTotals,
  presentTotals,
  totalsByCategory,
} from '../src/domain/totals.ts';
import type { Category, Rates, Subscription } from '../src/domain/types.ts';

// Fixture rate for tests: 1 TRY = 0.2 HKD (not the app's default placeholder).
const RATES: Rates = { perUnitHKD: { TRY: 0.2 }, updatedOn: '2026-12-05' };

const CATEGORIES: Category[] = [
  { id: 'cat-ai', name: 'AI' },
  { id: 'cat-trading-service', name: 'Trading Service' },
  { id: 'cat-trading-tools', name: 'Trading Tools' },
  { id: 'cat-software', name: 'Software' },
  { id: 'cat-entertainment', name: 'Entertainment' },
];

function make(overrides: Partial<Subscription> & { id: string }): Subscription {
  return {
    name: overrides.id,
    account: '',
    priceMinor: 1000,
    currency: 'HKD',
    cycle: 'monthly',
    renewalDate: '2027-01-01',
    status: 'active',
    categoryId: null,
    notes: '',
    ...overrides,
  };
}

// The four seed subscriptions (same prices, cycles and categories as the requirements).
const TURKEY = make({ id: 'tr', name: 'Google AI Pro', currency: 'TRY', priceMinor: 21999, cycle: 'monthly', categoryId: 'cat-ai' });
const GOOGLE_HK = make({ id: 'hk', name: 'Google AI Pro', currency: 'HKD', priceMinor: 158800, cycle: 'yearly', categoryId: 'cat-ai' });
const X_LEGACY = make({ id: 'legacy', name: 'X Legacy Premium', currency: 'HKD', priceMinor: 54000, cycle: 'yearly', categoryId: 'cat-entertainment' });
const X_PREMIUM = make({ id: 'xp', name: 'X Premium', currency: 'HKD', priceMinor: 24000, cycle: 'monthly', categoryId: 'cat-ai' });
const SEED_LIKE = [TURKEY, GOOGLE_HK, X_LEGACY, X_PREMIUM];

describe('annualMinor', () => {
  it('multiplies monthly prices by 12 and keeps yearly prices as they are (R4.3)', () => {
    expect(annualMinor({ priceMinor: 21999, cycle: 'monthly' })).toBe(263988);
    expect(annualMinor({ priceMinor: 158800, cycle: 'yearly' })).toBe(158800);
  });
});

describe('computeTotals: acceptance sections C, D and E', () => {
  const totals = computeTotals(SEED_LIKE, RATES);
  const shown = presentTotals(totals);

  it('yearly per currency: TRY 2,639.88 and HKD 5,008.00 (C)', () => {
    expect(totals.yearlyMinor.TRY).toBe(263988);
    expect(totals.yearlyMinor.HKD).toBe(500800);
    expect(shown.yearly).toEqual([
      { currency: 'HKD', minor: 500800 },
      { currency: 'TRY', minor: 263988 },
    ]);
  });

  it('yearly HKD approx is 5,535.98 (C)', () => {
    expect(totals.yearlyApproxHKD).toBeCloseTo(5535.976, 9);
    expect(shown.yearlyApproxHKDMinor).toBe(553598);
  });

  it('monthly per currency: TRY 219.99 and HKD 417.33 (D)', () => {
    expect(shown.monthly).toEqual([
      { currency: 'HKD', minor: 41733 },
      { currency: 'TRY', minor: 21999 },
    ]);
  });

  it('monthly HKD approx is 461.33 (D)', () => {
    expect(shown.monthlyApproxHKDMinor).toBe(46133);
  });

  it('counts the Turkey plan once: TRY yearly is 2,639.88 and NOT 5,279.76 (E)', () => {
    expect(totals.yearlyMinor.TRY).toBe(263988);
    expect(totals.yearlyMinor.TRY).not.toBe(527976);
  });

  it('counts HK$1,588 exactly once and does not merge the two same-named Google AI Pro plans (E)', () => {
    expect(TURKEY.name).toBe(GOOGLE_HK.name); // same product name on purpose
    expect(totals.count).toBe(4);
    expect(totals.yearlyMinor.HKD).toBe(158800 + 54000 + 24000 * 12);
    expect(totals.yearlyMinor.TRY).toBe(21999 * 12);
  });

  it('sum of per-subscription annualized costs equals the yearly total (E)', () => {
    const sumTry = SEED_LIKE.filter((s) => s.currency === 'TRY').reduce((n, s) => n + annualMinor(s), 0);
    const sumHkd = SEED_LIKE.filter((s) => s.currency === 'HKD').reduce((n, s) => n + annualMinor(s), 0);
    expect(totals.yearlyMinor.TRY).toBe(sumTry);
    expect(totals.yearlyMinor.HKD).toBe(sumHkd);
  });

  it('is not complete-flagged when every rate is known', () => {
    expect(totals.incomplete).toBe(false);
    expect(totals.missingRates).toEqual([]);
  });

  it('is the same however many upcoming charge dates the plan has (R4.4)', () => {
    // The stored date does not change the cost: only price, currency and cycle do.
    const early = computeTotals([{ ...TURKEY, renewalDate: '2026-12-16' }], RATES);
    const late = computeTotals([{ ...TURKEY, renewalDate: '2030-06-01' }], RATES);
    expect(early.yearlyMinor).toEqual(late.yearlyMinor);
  });
});

describe('computeTotals: cancelled subscriptions (R4.6)', () => {
  it('excludes a cancelled subscription from every figure (acceptance F)', () => {
    const cancelled = SEED_LIKE.map((s) => (s.id === 'xp' ? { ...s, status: 'cancelled' as const, cancelledOn: '2026-12-05' } : s));
    const totals = computeTotals(cancelled, RATES);
    const shown = presentTotals(totals);
    expect(totals.yearlyMinor.HKD).toBe(212800); // HK$2,128.00
    expect(shown.yearlyApproxHKDMinor).toBe(265598); // HK$2,655.98
    expect(totals.count).toBe(3);
  });

  it('returns to the section C totals when resurrected (acceptance F)', () => {
    const back = computeTotals(SEED_LIKE, RATES);
    expect(presentTotals(back).yearlyApproxHKDMinor).toBe(553598);
  });

  it('a list with only cancelled subscriptions totals zero and is not incomplete', () => {
    const totals = computeTotals([{ ...TURKEY, status: 'cancelled' }], { perUnitHKD: {}, updatedOn: '2026-12-05' });
    expect(totals.count).toBe(0);
    expect(totals.yearlyMinor).toEqual({});
    expect(totals.incomplete).toBe(false); // a cancelled plan's missing rate does not matter
  });
});

describe('computeTotals: empty and single currency', () => {
  it('handles no subscriptions', () => {
    const shown = presentTotals(computeTotals([], RATES));
    expect(shown.yearly).toEqual([]);
    expect(shown.monthly).toEqual([]);
    expect(shown.yearlyApproxHKDMinor).toBe(0);
    expect(shown.monthlyApproxHKDMinor).toBe(0);
    expect(shown.incomplete).toBe(false);
  });

  it('handles one currency', () => {
    const totals = computeTotals([make({ id: 'a', priceMinor: 10000 }), make({ id: 'b', priceMinor: 5000, cycle: 'yearly' })], RATES);
    expect(totals.yearlyMinor).toEqual({ HKD: 120000 + 5000 });
  });

  it('uses 0 decimals for JPY when converting to HKD', () => {
    const totals = computeTotals([make({ id: 'jp', currency: 'JPY', priceMinor: 1000, cycle: 'yearly' })], {
      perUnitHKD: { JPY: 0.05 },
      updatedOn: '2026-12-05',
    });
    expect(totals.yearlyMinor.JPY).toBe(1000);
    expect(totals.yearlyApproxHKD).toBeCloseTo(50, 9); // 1000 yen x 0.05
  });
});

describe('computeTotals: rounding happens once, at the end (R4.3, R4.7)', () => {
  it('derives monthly from the yearly total, not from rounded monthly parts', () => {
    // Three yearly plans of HK$100.00 each. Rounding each monthly part (8.33) and adding gives 24.99.
    const subs = ['a', 'b', 'c'].map((id) => make({ id, priceMinor: 10000, cycle: 'yearly' }));
    const shown = presentTotals(computeTotals(subs, RATES));
    expect(shown.yearly).toEqual([{ currency: 'HKD', minor: 30000 }]);
    expect(shown.monthly).toEqual([{ currency: 'HKD', minor: 2500 }]); // HK$25.00, not 24.99
  });

  it('rounds half up on the monthly figure', () => {
    // HK$1.50 per year -> 0.125 per month = 12.5 cents -> 13 cents
    const shown = presentTotals(computeTotals([make({ id: 'a', priceMinor: 150, cycle: 'yearly' })], RATES));
    expect(shown.monthly).toEqual([{ currency: 'HKD', minor: 13 }]);
  });
});

describe('computeTotals: missing exchange rates (R4.8)', () => {
  const NO_TRY: Rates = { perUnitHKD: {}, updatedOn: '2026-12-05' };

  it('keeps the per-currency amounts, flags incomplete, names the currency and does not guess a rate', () => {
    const totals = computeTotals(SEED_LIKE, NO_TRY);
    expect(totals.yearlyMinor.TRY).toBe(263988); // still shown in its own currency
    expect(totals.incomplete).toBe(true);
    expect(totals.missingRates).toEqual(['TRY']);
    // The approx only has the HKD part. TRY is not treated as rate 1 or rate 0 silently: it is flagged.
    expect(totals.yearlyApproxHKD).toBeCloseTo(5008, 9);
  });

  it('treats 0, negative and not-a-number rates as missing', () => {
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const totals = computeTotals([TURKEY], { perUnitHKD: { TRY: bad }, updatedOn: '2026-12-05' });
      expect(totals.missingRates).toEqual(['TRY']);
      expect(totals.incomplete).toBe(true);
    }
  });

  it('never needs a rate for HKD, and ignores any stored HKD rate other than 1', () => {
    const totals = computeTotals([GOOGLE_HK], { perUnitHKD: { HKD: 5 }, updatedOn: '2026-12-05' });
    expect(totals.incomplete).toBe(false);
    expect(totals.yearlyApproxHKD).toBeCloseTo(1588, 9);
  });

  it('flags every missing currency', () => {
    const subs = [TURKEY, make({ id: 'u', currency: 'USD' }), make({ id: 'e', currency: 'EUR' })];
    const totals = computeTotals(subs, { perUnitHKD: {}, updatedOn: '2026-12-05' });
    // Reported in the app's currency order (HKD, TRY, USD, EUR, ...), so the list is stable.
    expect(totals.missingRates).toEqual(['TRY', 'USD', 'EUR']);
  });
});

describe('computeCancelledTotals: money no longer spent (R6.8)', () => {
  const cancel = (ids: string[]) =>
    SEED_LIKE.map((s) => (ids.includes(s.id) ? { ...s, status: 'cancelled' as const, cancelledOn: '2026-12-05' } : s));

  it('is zero when nothing is cancelled', () => {
    const totals = computeCancelledTotals(SEED_LIKE, RATES);
    expect(totals.count).toBe(0);
    expect(totals.yearlyMinor).toEqual({});
    expect(totals.incomplete).toBe(false);
    expect(presentTotals(totals).yearlyApproxHKDMinor).toBe(0);
  });

  it('after cancelling X Premium: HK$240.00 a month and HK$2,880.00 a year', () => {
    const shown = presentTotals(computeCancelledTotals(cancel(['xp']), RATES));
    expect(shown.count).toBe(1);
    expect(shown.monthly).toEqual([{ currency: 'HKD', minor: 24000 }]);
    expect(shown.yearly).toEqual([{ currency: 'HKD', minor: 288000 }]);
    expect(shown.yearlyApproxHKDMinor).toBe(288000);
    expect(shown.monthlyApproxHKDMinor).toBe(24000);
  });

  it('keeps each original currency and converts to an HKD approx with the same rules as active totals', () => {
    const shown = presentTotals(computeCancelledTotals(cancel(['xp', 'tr']), RATES));
    expect(shown.count).toBe(2);
    expect(shown.yearly).toEqual([
      { currency: 'HKD', minor: 288000 },
      { currency: 'TRY', minor: 263988 },
    ]);
    // 2,880.00 + 2,639.88 x 0.2 = 3,407.976 -> 3,407.98
    expect(shown.yearlyApproxHKDMinor).toBe(340798);
  });

  it('is kept apart from the active totals: they never include it, and it never includes them', () => {
    const list = cancel(['xp']);
    const active = computeTotals(list, RATES);
    const gone = computeCancelledTotals(list, RATES);
    expect(active.yearlyMinor.HKD).toBe(212800); // 2,128.00: X Premium is NOT in here (acceptance F)
    expect(gone.yearlyMinor.HKD).toBe(288000); // and is the only thing in here
    expect(active.count + gone.count).toBe(4);
    // Together they make up everything, so nothing is lost or counted twice.
    const everything = computeTotals(list.map((s) => ({ ...s, status: 'active' as const })), RATES);
    expect((active.yearlyMinor.HKD ?? 0) + (gone.yearlyMinor.HKD ?? 0)).toBe(everything.yearlyMinor.HKD);
  });

  it('flags a missing rate and names the currency, like the active totals (R4.8)', () => {
    const noRate: Rates = { perUnitHKD: {}, updatedOn: '2026-12-05' };
    const totals = computeCancelledTotals(cancel(['tr']), noRate);
    expect(totals.yearlyMinor.TRY).toBe(263988);
    expect(totals.incomplete).toBe(true);
    expect(totals.missingRates).toEqual(['TRY']);
  });

  it('does not flag a missing rate for a currency that only an ACTIVE subscription uses', () => {
    const noRate: Rates = { perUnitHKD: {}, updatedOn: '2026-12-05' };
    expect(computeCancelledTotals(cancel(['xp']), noRate).incomplete).toBe(false);
  });

  it('does not change what it is given', () => {
    const list = cancel(['xp']);
    const snapshot = JSON.stringify(list);
    computeCancelledTotals(list, RATES);
    expect(JSON.stringify(list)).toBe(snapshot);
  });
});

describe('totalsByCategory: acceptance section G', () => {
  const result = totalsByCategory(SEED_LIKE, CATEGORIES, RATES);
  const row = (id: string) => {
    const found = result.rows.find((r) => r.category?.id === id);
    if (!found) throw new Error(`no row for ${id}`);
    return found;
  };

  it('has one row per category, in order, and no Uncategorized row when nothing is uncategorized (G1)', () => {
    expect(result.rows.map((r) => r.category?.name)).toEqual([
      'AI',
      'Trading Service',
      'Trading Tools',
      'Software',
      'Entertainment',
    ]);
  });

  it('AI yearly: TRY 2,639.88 + HKD 4,468.00, approx 4,995.98 (G1)', () => {
    const ai = row('cat-ai').totals;
    expect(ai.yearlyMinor.TRY).toBe(263988);
    expect(ai.yearlyMinor.HKD).toBe(446800);
    expect(presentTotals(ai).yearlyApproxHKDMinor).toBe(499598);
  });

  it('Entertainment yearly: HKD 540.00, approx 540.00 (G1)', () => {
    const ent = row('cat-entertainment').totals;
    expect(ent.yearlyMinor).toEqual({ HKD: 54000 });
    expect(presentTotals(ent).yearlyApproxHKDMinor).toBe(54000);
  });

  it('monthly subtotals: AI HKD 372.33 approx 416.33, TRY 219.99; Entertainment 45.00 (G2)', () => {
    const ai = presentTotals(row('cat-ai').totals);
    expect(ai.monthly).toEqual([
      { currency: 'HKD', minor: 37233 },
      { currency: 'TRY', minor: 21999 },
    ]);
    expect(ai.monthlyApproxHKDMinor).toBe(41633);
    const ent = presentTotals(row('cat-entertainment').totals);
    expect(ent.monthly).toEqual([{ currency: 'HKD', minor: 4500 }]);
    expect(ent.monthlyApproxHKDMinor).toBe(4500);
  });

  it('empty categories are zero, have no subscriptions and are not marked incomplete (R9.12)', () => {
    for (const id of ['cat-trading-service', 'cat-trading-tools', 'cat-software']) {
      const empty = row(id).totals;
      expect(empty.count).toBe(0);
      expect(empty.yearlyMinor).toEqual({});
      expect(empty.incomplete).toBe(false);
      expect(presentTotals(empty).yearlyApproxHKDMinor).toBe(0);
    }
  });

  it('the grand total is the same as the Requirement 4 total (G3)', () => {
    expect(result.grand).toEqual(computeTotals(SEED_LIKE, RATES));
    expect(presentTotals(result.grand).yearlyApproxHKDMinor).toBe(553598);
  });

  it('category rows add up to the grand total: exact integers and unrounded approx (G3, R9.15, R9.16)', () => {
    const sumYearly: Record<string, number> = {};
    let sumApprox = 0;
    let sumCount = 0;
    for (const { totals } of result.rows) {
      for (const [currency, minor] of Object.entries(totals.yearlyMinor)) {
        sumYearly[currency] = (sumYearly[currency] ?? 0) + (minor ?? 0);
      }
      sumApprox += totals.yearlyApproxHKD;
      sumCount += totals.count;
    }
    expect(sumYearly).toEqual(result.grand.yearlyMinor);
    expect(Math.abs(sumApprox - result.grand.yearlyApproxHKD)).toBeLessThan(1e-9);
    expect(sumCount).toBe(4); // every active subscription is in exactly one row (R9.13)
    expect(sumCount).toBe(result.grand.count);
  });

  it('displayed figures match for the seed data: 4,995.98 + 540.00 = 5,535.98 and 416.33 + 45.00 = 461.33 (G3)', () => {
    const ai = presentTotals(row('cat-ai').totals);
    const ent = presentTotals(row('cat-entertainment').totals);
    const grand = presentTotals(result.grand);
    expect(ai.yearlyApproxHKDMinor + ent.yearlyApproxHKDMinor).toBe(grand.yearlyApproxHKDMinor);
    expect(ai.monthlyApproxHKDMinor + ent.monthlyApproxHKDMinor).toBe(grand.monthlyApproxHKDMinor);
  });
});

describe('totalsByCategory: cancelling, deleting and missing data', () => {
  it('cancelling X Premium moves it out of the AI subtotal; the grand total matches section F (G4)', () => {
    const cancelled = SEED_LIKE.map((s) => (s.id === 'xp' ? { ...s, status: 'cancelled' as const, cancelledOn: '2026-12-05' } : s));
    const result = totalsByCategory(cancelled, CATEGORIES, RATES);
    const ai = result.rows.find((r) => r.category?.id === 'cat-ai')?.totals;
    const ent = result.rows.find((r) => r.category?.id === 'cat-entertainment')?.totals;
    expect(ai?.yearlyMinor).toEqual({ TRY: 263988, HKD: 158800 });
    expect(presentTotals(ai!).yearlyApproxHKDMinor).toBe(211598); // HK$2,115.98
    expect(presentTotals(ai!).monthly).toEqual([
      { currency: 'HKD', minor: 13233 }, // HK$132.33
      { currency: 'TRY', minor: 21999 },
    ]);
    expect(presentTotals(ai!).monthlyApproxHKDMinor).toBe(17633); // HK$176.33
    expect(ent?.yearlyMinor).toEqual({ HKD: 54000 });
    expect(presentTotals(result.grand).yearlyApproxHKDMinor).toBe(265598); // section F: HK$2,655.98
    expect(result.grand.yearlyMinor.HKD).toBe(212800);
  });

  it('shows an Uncategorized row last, only when it has active subscriptions (R9.9)', () => {
    const subs = [...SEED_LIKE, make({ id: 'loose', priceMinor: 1000, cycle: 'yearly', categoryId: null })];
    const result = totalsByCategory(subs, CATEGORIES, RATES);
    const last = result.rows[result.rows.length - 1];
    expect(last?.category).toBeNull();
    expect(last?.totals.yearlyMinor).toEqual({ HKD: 1000 });
    expect(result.rows).toHaveLength(CATEGORIES.length + 1);
  });

  it('does not show Uncategorized when its only subscription is cancelled', () => {
    const subs = [...SEED_LIKE, make({ id: 'loose', categoryId: null, status: 'cancelled' })];
    expect(totalsByCategory(subs, CATEGORIES, RATES).rows).toHaveLength(CATEGORIES.length);
  });

  it('treats a category id that does not exist as Uncategorized and counts it once (R9.8)', () => {
    const subs = [make({ id: 'orphan', priceMinor: 2000, cycle: 'yearly', categoryId: 'deleted-category' })];
    const result = totalsByCategory(subs, CATEGORIES, RATES);
    expect(result.rows.find((r) => r.category === null)?.totals.yearlyMinor).toEqual({ HKD: 2000 });
    expect(result.grand.yearlyMinor).toEqual({ HKD: 2000 });
    expect(result.rows.reduce((n, r) => n + r.totals.count, 0)).toBe(1);
  });

  it('deleting the AI category moves its subscriptions to Uncategorized without changing the grand total (G5)', () => {
    const before = totalsByCategory(SEED_LIKE, CATEGORIES, RATES);
    const withoutAi = CATEGORIES.filter((c) => c.id !== 'cat-ai');
    const moved = SEED_LIKE.map((s) => (s.categoryId === 'cat-ai' ? { ...s, categoryId: null } : s));
    const after = totalsByCategory(moved, withoutAi, RATES);
    const uncategorized = after.rows.find((r) => r.category === null)?.totals;
    const oldAi = before.rows.find((r) => r.category?.id === 'cat-ai')?.totals;
    expect(uncategorized?.yearlyMinor).toEqual(oldAi?.yearlyMinor);
    expect(presentTotals(uncategorized!).yearlyApproxHKDMinor).toBe(499598);
    expect(after.grand).toEqual(before.grand);
  });

  it('renaming a category does not change any figure (G5)', () => {
    const renamed = CATEGORIES.map((c) => (c.id === 'cat-ai' ? { ...c, name: 'AI Tools' } : c));
    const a = totalsByCategory(SEED_LIKE, CATEGORIES, RATES);
    const b = totalsByCategory(SEED_LIKE, renamed, RATES);
    expect(b.rows.map((r) => r.totals)).toEqual(a.rows.map((r) => r.totals));
    expect(b.rows[0]?.category?.name).toBe('AI Tools');
  });

  it('with the TRY rate missing, only rows containing TRY and the grand total are incomplete (G6, R9.14)', () => {
    const result = totalsByCategory(SEED_LIKE, CATEGORIES, { perUnitHKD: {}, updatedOn: '2026-12-05' });
    const flag = (id: string) => result.rows.find((r) => r.category?.id === id)?.totals;
    expect(flag('cat-ai')?.incomplete).toBe(true);
    expect(flag('cat-ai')?.missingRates).toEqual(['TRY']);
    expect(flag('cat-entertainment')?.incomplete).toBe(false);
    expect(flag('cat-software')?.incomplete).toBe(false);
    expect(result.grand.incomplete).toBe(true);
    expect(result.grand.missingRates).toEqual(['TRY']);
  });

  it('rows add up to the grand total for many mixed subscriptions, including odd amounts', () => {
    const subs: Subscription[] = [];
    const cats = [...CATEGORIES.map((c) => c.id), null, 'ghost'];
    const currencies = ['HKD', 'TRY', 'USD', 'JPY', 'EUR'] as const;
    for (let i = 0; i < 60; i += 1) {
      subs.push(
        make({
          id: `s${i}`,
          priceMinor: 137 + i * 911,
          currency: currencies[i % currencies.length] ?? 'HKD',
          cycle: i % 3 === 0 ? 'yearly' : 'monthly',
          categoryId: cats[i % cats.length] ?? null,
          status: i % 7 === 0 ? 'cancelled' : 'active',
        }),
      );
    }
    const rates: Rates = { perUnitHKD: { TRY: 0.157, USD: 7.8, JPY: 0.052, EUR: 8.4 }, updatedOn: '2026-12-05' };
    const result = totalsByCategory(subs, CATEGORIES, rates);
    const sums: Record<string, number> = {};
    let approx = 0;
    let count = 0;
    for (const { totals } of result.rows) {
      for (const [c, minor] of Object.entries(totals.yearlyMinor)) sums[c] = (sums[c] ?? 0) + (minor ?? 0);
      approx += totals.yearlyApproxHKD;
      count += totals.count;
    }
    expect(sums).toEqual(result.grand.yearlyMinor);
    expect(Math.abs(approx - result.grand.yearlyApproxHKD)).toBeLessThan(1e-6);
    expect(count).toBe(result.grand.count);
    expect(count).toBe(subs.filter((s) => s.status === 'active').length);
  });
});
