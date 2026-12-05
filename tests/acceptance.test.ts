// THE ACCEPTANCE TEST. Sections A to G of requirements.md ("Acceptance test (fixed clock)").
//
// Fixed inputs:
//   today = 2026-12-05      (a fixed date: the reminder result depends on the real date;
//                            section B also uses other fixed dates, written out where they appear)
//   1 TRY = 0.2000 HKD      (a test rate, not the app's 0.157 placeholder)
//   data  = the EXAMPLE seed, never the local seed, so this passes on a fresh clone [R7.9]
//
// Every expected number below is written out as a literal from the requirements. Nothing is
// computed with the code under test, so the test cannot agree with a mistake by repeating it.

import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { addCategory, categoryLabel, deleteCategory, renameCategory } from '../src/domain/categories.ts';
import { daysUntilRenewal, effectiveRenewal, followingRenewal } from '../src/domain/renewal.ts';
import { getReminders } from '../src/domain/reminders.ts';
import { formatMoney } from '../src/domain/money.ts';
import { computeTotals, presentTotals, totalsByCategory } from '../src/domain/totals.ts';
import type { Category, Rates, Subscription } from '../src/domain/types.ts';

const TODAY = '2026-12-05';
const RATES: Rates = { perUnitHKD: { TRY: 0.2 }, updatedOn: TODAY };

// Fresh copies for each test, so one test can never change what another sees.
const subs = (): Subscription[] => structuredClone(exampleSeed.subscriptions);
const cats = (): Category[] => structuredClone(exampleSeed.categories);

const byName = (list: Subscription[], name: string): Subscription => {
  const found = list.find((s) => s.name === name);
  if (!found) throw new Error(`seed has no subscription named ${name}`);
  return found;
};

const cancelXPremium = (list: Subscription[]): Subscription[] =>
  list.map((s) => (s.name === 'X Premium' ? { ...s, status: 'cancelled' as const, cancelledOn: TODAY } : s));

describe('Acceptance A: list order, active, earliest renewal first', () => {
  it('shows Turkey, X Premium, Google HK, X Legacy with the right dates and day counts', () => {
    const list = subs()
      .filter((s) => s.status === 'active')
      .map((s) => ({
        name: s.name,
        category: categoryLabel(s, cats()),
        next: effectiveRenewal(s, TODAY),
        days: daysUntilRenewal(s, TODAY),
      }))
      .sort((a, b) => a.next.localeCompare(b.next) || a.name.localeCompare(b.name));

    expect(list).toEqual([
      { name: 'Google AI Pro (Turkey)', category: 'AI', next: '2026-12-16', days: 11 },
      { name: 'X Premium', category: 'AI', next: '2027-02-02', days: 59 },
      { name: 'Google AI Pro (Hong Kong)', category: 'AI', next: '2027-08-24', days: 262 },
      { name: 'X Legacy Premium', category: 'Entertainment', next: '2027-11-29', days: 359 },
    ]);
  });

  it('shows "then 2027-01-16" for the Turkey plan, derived and not stored (R2.7, R2.8)', () => {
    expect(followingRenewal(byName(subs(), 'Google AI Pro (Turkey)'), TODAY)).toBe('2027-01-16');
    expect(subs().some((s) => s.renewalDate === '2027-01-16')).toBe(false);
  });
});

describe('Acceptance B: reminders', () => {
  // The 30-day tier applies to yearly plans only. Monthly plans get the 7-day tier only (R3.2).
  const remindersAt = (today: string) => {
    const r = getReminders(subs(), today);
    const flat = (list: typeof r.urgent) => list.map((x) => ({ name: x.subscription.name, date: x.renewalDate, label: x.label }));
    return { urgent: flat(r.urgent), soon: flat(r.soon) };
  };

  describe('B1: with today = 2026-12-05 (seed state)', () => {
    it('flags no subscription: both tiers are empty (the panel says nothing is due soon)', () => {
      expect(getReminders(subs(), TODAY)).toEqual({ urgent: [], soon: [] });
    });

    it('does not flag Google AI Pro (Turkey): it is monthly and 11 days away, and monthly plans have no 30-day tier', () => {
      const turkey = byName(subs(), 'Google AI Pro (Turkey)');
      expect(turkey.cycle).toBe('monthly');
      expect(daysUntilRenewal(turkey, TODAY)).toBe(11);
      expect(getReminders([turkey], TODAY)).toEqual({ urgent: [], soon: [] });
    });

    it('does not flag the other three either: all are too far away', () => {
      expect(daysUntilRenewal(byName(subs(), 'X Premium'), TODAY)).toBe(59);
      expect(daysUntilRenewal(byName(subs(), 'Google AI Pro (Hong Kong)'), TODAY)).toBe(262);
      expect(daysUntilRenewal(byName(subs(), 'X Legacy Premium'), TODAY)).toBe(359);
    });
  });

  describe('B2: the same subscriptions on other fixed dates', () => {
    it('2026-12-08: nobody (Turkey is 8 days away and monthly)', () => {
      expect(remindersAt('2026-12-08')).toEqual({ urgent: [], soon: [] });
    });

    it('2026-12-09: Google AI Pro (Turkey), 2026-12-16, 7-day tier, "Due in 7 days"', () => {
      expect(remindersAt('2026-12-09')).toEqual({
        urgent: [{ name: 'Google AI Pro (Turkey)', date: '2026-12-16', label: 'Due in 7 days' }],
        soon: [],
      });
    });

    it('2026-12-16: Google AI Pro (Turkey), charge day, 7-day tier, "Due today"', () => {
      expect(remindersAt('2026-12-16')).toEqual({
        urgent: [{ name: 'Google AI Pro (Turkey)', date: '2026-12-16', label: 'Due today' }],
        soon: [],
      });
    });

    it('2027-07-24: nobody (the Hong Kong plan is 31 days away)', () => {
      expect(remindersAt('2027-07-24')).toEqual({ urgent: [], soon: [] });
    });

    it('2027-07-25: Google AI Pro (Hong Kong), 2027-08-24, 30-day tier, "Due in 30 days"', () => {
      expect(remindersAt('2027-07-25')).toEqual({
        urgent: [],
        soon: [{ name: 'Google AI Pro (Hong Kong)', date: '2027-08-24', label: 'Due in 30 days' }],
      });
    });

    it('2027-08-17: Google AI Pro (Hong Kong), 2027-08-24, 7-day tier, "Due in 7 days"', () => {
      expect(remindersAt('2027-08-17')).toEqual({
        urgent: [{ name: 'Google AI Pro (Hong Kong)', date: '2027-08-24', label: 'Due in 7 days' }],
        soon: [],
      });
    });
  });
});

describe('Acceptance C: yearly total', () => {
  const totals = computeTotals(subs(), RATES);
  const shown = presentTotals(totals);

  it('TRY is 2,639.88', () => {
    expect(formatMoney(totals.yearlyMinor.TRY ?? 0, 'TRY')).toBe('₺2,639.88');
  });
  it('HKD is 5,008.00', () => {
    expect(formatMoney(totals.yearlyMinor.HKD ?? 0, 'HKD')).toBe('HK$5,008.00');
  });
  it('HKD approx is 5,535.98', () => {
    expect(formatMoney(shown.yearlyApproxHKDMinor, 'HKD')).toBe('HK$5,535.98');
  });
  it('is not marked incomplete', () => {
    expect(shown.incomplete).toBe(false);
  });
});

describe('Acceptance D: monthly total', () => {
  const shown = presentTotals(computeTotals(subs(), RATES));
  const monthly = (currency: string) => shown.monthly.find((m) => m.currency === currency)?.minor ?? 0;

  it('TRY is 219.99', () => {
    expect(formatMoney(monthly('TRY'), 'TRY')).toBe('₺219.99');
  });
  it('HKD is 417.33', () => {
    expect(formatMoney(monthly('HKD'), 'HKD')).toBe('HK$417.33');
  });
  it('HKD approx is 461.33', () => {
    expect(formatMoney(shown.monthlyApproxHKDMinor, 'HKD')).toBe('HK$461.33');
  });
});

describe('Acceptance E: no double counting', () => {
  const list = subs();
  const totals = computeTotals(list, RATES);

  it('TRY yearly is 2,639.88 and NOT 5,279.76', () => {
    expect(formatMoney(totals.yearlyMinor.TRY ?? 0, 'TRY')).toBe('₺2,639.88');
    expect(formatMoney(totals.yearlyMinor.TRY ?? 0, 'TRY')).not.toBe('₺5,279.76');
  });

  it('HK$1,588 appears in the HKD yearly total exactly once', () => {
    // 5,008.00 = 240 x 12 (2,880) + 1,588 + 540. Counting the 1,588 twice would give 6,596.00.
    expect(totals.yearlyMinor.HKD).toBe(500800);
    expect(totals.yearlyMinor.HKD).not.toBe(659600);
  });

  it('counts both Google AI Pro plans, once each, and never merges them', () => {
    const google = list.filter((s) => s.name.startsWith('Google AI Pro'));
    expect(google).toHaveLength(2);
    expect(totals.count).toBe(4);
    // Merge-by-name bugs would give one Google plan: HKD 3,420 (no 1,588) or TRY missing.
    expect(totals.yearlyMinor.TRY).toBe(263988); // the Turkey plan is in the total
    expect(totals.yearlyMinor.HKD).toBe(500800); // the Hong Kong plan is in the total
  });

  it('the sum of per-subscription annualized costs equals the yearly total', () => {
    // Written out by hand from the requirements, not computed by the code under test.
    const perSubscriptionYearly: Array<[string, 'TRY' | 'HKD', number]> = [
      ['Google AI Pro (Turkey)', 'TRY', 263988], // 21,999 x 12
      ['Google AI Pro (Hong Kong)', 'HKD', 158800],
      ['X Legacy Premium', 'HKD', 54000],
      ['X Premium', 'HKD', 288000], // 24,000 x 12
    ];
    const sumTry = perSubscriptionYearly.filter(([, c]) => c === 'TRY').reduce((n, [, , v]) => n + v, 0);
    const sumHkd = perSubscriptionYearly.filter(([, c]) => c === 'HKD').reduce((n, [, , v]) => n + v, 0);
    expect(totals.yearlyMinor.TRY).toBe(sumTry);
    expect(totals.yearlyMinor.HKD).toBe(sumHkd);
  });
});

describe('Acceptance F: archive', () => {
  it('cancelling X Premium moves it to the Graveyard; HKD yearly becomes 2,128.00 and approx 2,655.98', () => {
    const list = cancelXPremium(subs());
    const xp = byName(list, 'X Premium');
    expect(xp.status).toBe('cancelled');
    expect(xp.cancelledOn).toBe(TODAY);

    const active = list.filter((s) => s.status === 'active').map((s) => s.name);
    const graveyard = list.filter((s) => s.status === 'cancelled').map((s) => s.name);
    expect(active).not.toContain('X Premium');
    expect(graveyard).toEqual(['X Premium']);

    const totals = computeTotals(list, RATES);
    expect(formatMoney(totals.yearlyMinor.HKD ?? 0, 'HKD')).toBe('HK$2,128.00');
    expect(formatMoney(presentTotals(totals).yearlyApproxHKDMinor, 'HKD')).toBe('HK$2,655.98');
    expect(totals.count).toBe(3);
  });

  it('a cancelled subscription gives no reminder', () => {
    const list = cancelXPremium(subs()).map((s) => (s.name === 'X Premium' ? { ...s, renewalDate: '2026-12-08' } : s));
    expect(getReminders(list, TODAY).urgent).toEqual([]);
  });

  it('resurrecting X Premium with a new renewal date returns the totals to section C', () => {
    const resurrected = cancelXPremium(subs()).map((s) => {
      if (s.name !== 'X Premium') return s;
      const { cancelledOn: _gone, ...rest } = s;
      return { ...rest, status: 'active' as const, renewalDate: '2027-03-02' };
    });
    const totals = computeTotals(resurrected, RATES);
    expect(formatMoney(totals.yearlyMinor.HKD ?? 0, 'HKD')).toBe('HK$5,008.00');
    expect(formatMoney(presentTotals(totals).yearlyApproxHKDMinor, 'HKD')).toBe('HK$5,535.98');
    expect(byName(resurrected, 'X Premium').categoryId).toBe('seed-cat-ai'); // category unchanged (R6.4)
  });
});

describe('Acceptance G: categories', () => {
  const result = totalsByCategory(subs(), cats(), RATES);
  const row = (name: string) => {
    const found = result.rows.find((r) => r.category?.name === name);
    if (!found) throw new Error(`no category row named ${name}`);
    return found.totals;
  };

  describe('G1: yearly subtotals (seed state)', () => {
    it('AI: TRY 2,639.88 + HKD 4,468.00, HKD approx 4,995.98', () => {
      const ai = row('AI');
      expect(formatMoney(ai.yearlyMinor.TRY ?? 0, 'TRY')).toBe('₺2,639.88');
      expect(formatMoney(ai.yearlyMinor.HKD ?? 0, 'HKD')).toBe('HK$4,468.00');
      expect(formatMoney(presentTotals(ai).yearlyApproxHKDMinor, 'HKD')).toBe('HK$4,995.98');
    });

    it('Entertainment: HKD 540.00, HKD approx 540.00', () => {
      const ent = row('Entertainment');
      expect(ent.yearlyMinor).toEqual({ HKD: 54000 });
      expect(formatMoney(presentTotals(ent).yearlyApproxHKDMinor, 'HKD')).toBe('HK$540.00');
    });

    it('Trading Service, Trading Tools and Software: no active subscriptions, HK$0.00, not incomplete', () => {
      for (const name of ['Trading Service', 'Trading Tools', 'Software']) {
        const empty = row(name);
        expect(empty.count).toBe(0);
        expect(empty.yearlyMinor).toEqual({});
        expect(formatMoney(presentTotals(empty).yearlyApproxHKDMinor, 'HKD')).toBe('HK$0.00');
        expect(empty.incomplete).toBe(false);
      }
    });

    it('Uncategorized is not shown, because it has no active subscriptions', () => {
      expect(result.rows.some((r) => r.category === null)).toBe(false);
      expect(result.rows.map((r) => r.category?.name)).toEqual([
        'AI',
        'Trading Service',
        'Trading Tools',
        'Software',
        'Entertainment',
      ]);
    });
  });

  describe('G2: monthly subtotals (seed state)', () => {
    it('AI: TRY 219.99, HKD 372.33, HKD approx 416.33', () => {
      const ai = presentTotals(row('AI'));
      const monthly = (currency: string) => ai.monthly.find((m) => m.currency === currency)?.minor ?? 0;
      expect(formatMoney(monthly('TRY'), 'TRY')).toBe('₺219.99');
      expect(formatMoney(monthly('HKD'), 'HKD')).toBe('HK$372.33');
      expect(formatMoney(ai.monthlyApproxHKDMinor, 'HKD')).toBe('HK$416.33');
    });

    it('Entertainment: HKD 45.00, HKD approx 45.00', () => {
      const ent = presentTotals(row('Entertainment'));
      expect(formatMoney(ent.monthly[0]?.minor ?? 0, 'HKD')).toBe('HK$45.00');
      expect(formatMoney(ent.monthlyApproxHKDMinor, 'HKD')).toBe('HK$45.00');
    });
  });

  describe('G3: category sums match the grand total (sections C and D)', () => {
    const ai = presentTotals(row('AI'));
    const ent = presentTotals(row('Entertainment'));
    const grand = presentTotals(result.grand);

    it('yearly TRY: 2,639.88 equals section C', () => {
      expect(row('AI').yearlyMinor.TRY).toBe(result.grand.yearlyMinor.TRY);
      expect(formatMoney(result.grand.yearlyMinor.TRY ?? 0, 'TRY')).toBe('₺2,639.88');
    });

    it('yearly HKD: 4,468.00 + 540.00 = 5,008.00 equals section C', () => {
      expect((row('AI').yearlyMinor.HKD ?? 0) + (row('Entertainment').yearlyMinor.HKD ?? 0)).toBe(500800);
      expect(result.grand.yearlyMinor.HKD).toBe(500800);
    });

    it('yearly HKD approx: unrounded 4,995.976 + 540 = 5,535.976; displayed 4,995.98 + 540.00 = 5,535.98', () => {
      const unrounded = result.rows.reduce((n, r) => n + r.totals.yearlyApproxHKD, 0);
      expect(unrounded).toBeCloseTo(5535.976, 9);
      expect(result.grand.yearlyApproxHKD).toBeCloseTo(5535.976, 9);
      expect(ai.yearlyApproxHKDMinor + ent.yearlyApproxHKDMinor).toBe(553598);
      expect(grand.yearlyApproxHKDMinor).toBe(553598);
    });

    it('monthly HKD: 372.33 + 45.00 = 417.33 equals section D', () => {
      const hkd = (p: typeof ai) => p.monthly.find((m) => m.currency === 'HKD')?.minor ?? 0;
      expect(hkd(ai) + hkd(ent)).toBe(41733);
      expect(hkd(grand)).toBe(41733);
    });

    it('monthly HKD approx: 416.33 + 45.00 = 461.33 equals section D', () => {
      expect(ai.monthlyApproxHKDMinor + ent.monthlyApproxHKDMinor).toBe(46133);
      expect(grand.monthlyApproxHKDMinor).toBe(46133);
    });

    it('the grand total is the Requirement 4 total, and every active subscription is in exactly one row', () => {
      expect(result.grand).toEqual(computeTotals(subs(), RATES));
      expect(result.rows.reduce((n, r) => n + r.totals.count, 0)).toBe(4);
    });
  });

  describe('G4: cancelling X Premium', () => {
    const list = cancelXPremium(subs());
    const after = totalsByCategory(list, cats(), RATES);
    const rowAfter = (name: string) => after.rows.find((r) => r.category?.name === name)!.totals;

    it('AI becomes TRY 2,639.88 + HKD 1,588.00, approx 2,115.98; monthly HKD 132.33, approx 176.33', () => {
      const ai = rowAfter('AI');
      expect(formatMoney(ai.yearlyMinor.TRY ?? 0, 'TRY')).toBe('₺2,639.88');
      expect(formatMoney(ai.yearlyMinor.HKD ?? 0, 'HKD')).toBe('HK$1,588.00');
      const shown = presentTotals(ai);
      expect(formatMoney(shown.yearlyApproxHKDMinor, 'HKD')).toBe('HK$2,115.98');
      expect(formatMoney(shown.monthly.find((m) => m.currency === 'HKD')?.minor ?? 0, 'HKD')).toBe('HK$132.33');
      expect(formatMoney(shown.monthlyApproxHKDMinor, 'HKD')).toBe('HK$176.33');
    });

    it('Entertainment is unchanged', () => {
      expect(rowAfter('Entertainment').yearlyMinor).toEqual({ HKD: 54000 });
    });

    it('the grand total is section F: HK$2,128.00, approx HK$2,655.98; 2,115.98 + 540.00 = 2,655.98', () => {
      const grand = presentTotals(after.grand);
      expect(formatMoney(after.grand.yearlyMinor.HKD ?? 0, 'HKD')).toBe('HK$2,128.00');
      expect(formatMoney(grand.yearlyApproxHKDMinor, 'HKD')).toBe('HK$2,655.98');
      const ai = presentTotals(rowAfter('AI')).yearlyApproxHKDMinor;
      const ent = presentTotals(rowAfter('Entertainment')).yearlyApproxHKDMinor;
      expect(ai + ent).toBe(265598);
    });

    it('X Premium keeps its category (AI) in the Graveyard and is in no subtotal', () => {
      const xp = byName(list, 'X Premium');
      expect(categoryLabel(xp, cats())).toBe('AI');
      expect(xp.status).toBe('cancelled');
      expect(after.rows.reduce((n, r) => n + r.totals.count, 0)).toBe(3);
    });
  });

  describe('G5: category management', () => {
    it('renaming "AI" to "AI Tools": all three AI subscriptions show the new name; totals unchanged', () => {
      const renamed = renameCategory(cats(), 'seed-cat-ai', 'AI Tools');
      if (!renamed.ok) throw new Error(renamed.error);
      const list = subs();
      const aiOnes = list.filter((s) => s.categoryId === 'seed-cat-ai');
      expect(aiOnes).toHaveLength(3);
      expect(aiOnes.map((s) => categoryLabel(s, renamed.categories))).toEqual(['AI Tools', 'AI Tools', 'AI Tools']);

      const after = totalsByCategory(list, renamed.categories, RATES);
      expect(after.grand).toEqual(result.grand);
      const row = after.rows.find((r) => r.category?.name === 'AI Tools');
      expect(row?.totals.yearlyMinor).toEqual({ TRY: 263988, HKD: 446800 });
    });

    it('deleting "AI": the three subscriptions become Uncategorized, none is deleted, grand total unchanged', () => {
      const after = deleteCategory({ categories: cats(), subscriptions: subs() }, 'seed-cat-ai');
      expect(after.movedCount).toBe(3);
      expect(after.subscriptions).toHaveLength(4);
      const moved = after.subscriptions.filter((s) => s.categoryId === null).map((s) => s.name).sort();
      expect(moved).toEqual(['Google AI Pro (Hong Kong)', 'Google AI Pro (Turkey)', 'X Premium']);

      const totals = totalsByCategory(after.subscriptions, after.categories, RATES);
      const uncategorized = totals.rows.find((r) => r.category === null)?.totals;
      expect(uncategorized?.yearlyMinor).toEqual({ TRY: 263988, HKD: 446800 });
      expect(formatMoney(presentTotals(uncategorized!).yearlyApproxHKDMinor, 'HKD')).toBe('HK$4,995.98');
      expect(totals.grand).toEqual(result.grand); // still section C
      expect(formatMoney(presentTotals(totals.grand).yearlyApproxHKDMinor, 'HKD')).toBe('HK$5,535.98');
    });

    it('adding "ai" while "AI" exists, or "Uncategorized", is refused with an error', () => {
      expect(addCategory(cats(), 'ai', 'new-1')).toMatchObject({ ok: false });
      expect(addCategory(cats(), 'Uncategorized', 'new-2')).toMatchObject({ ok: false });
      expect(addCategory(cats(), 'uncategorized', 'new-3')).toMatchObject({ ok: false });
    });
  });

  describe('G6: a missing rate', () => {
    it('with the TRY rate removed, the AI subtotal and the grand total are incomplete and name TRY; Entertainment is not', () => {
      const noRate: Rates = { perUnitHKD: {}, updatedOn: TODAY };
      const missing = totalsByCategory(subs(), cats(), noRate);
      const find = (name: string) => missing.rows.find((r) => r.category?.name === name)!.totals;
      expect(find('AI').incomplete).toBe(true);
      expect(find('AI').missingRates).toEqual(['TRY']);
      expect(find('Entertainment').incomplete).toBe(false);
      expect(missing.grand.incomplete).toBe(true);
      expect(missing.grand.missingRates).toEqual(['TRY']);
    });
  });
});
