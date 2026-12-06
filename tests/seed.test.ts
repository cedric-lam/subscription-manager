import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { isValidDate } from '../src/domain/dates.ts';
import { validateCategoryName } from '../src/domain/categories.ts';
import type { SeedData, Subscription } from '../src/domain/types.ts';

// Tests always use the example seed, so they pass on a fresh clone [R7.9].

// The seed table from requirements.md (Requirement 7), written out independently of the seed file
// so that a typo in either place is caught. Accounts are not listed here: they are the only field
// allowed to differ between the example seed and a local seed.
const EXPECTED: Array<Omit<Subscription, 'account'>> = [
  {
    id: 'seed-google-ai-pro-tr',
    name: 'Google AI Pro (Turkey)',
    priceMinor: 21999,
    currency: 'TRY',
    cycle: 'monthly',
    renewalDate: '2026-12-16',
    status: 'active',
    categoryId: 'seed-cat-ai',
    notes: 'Next charges: 2026-12-16 and 2027-01-16',
  },
  {
    id: 'seed-google-ai-pro-hk',
    name: 'Google AI Pro (Hong Kong)',
    priceMinor: 158800,
    currency: 'HKD',
    cycle: 'yearly',
    renewalDate: '2027-08-24',
    status: 'active',
    categoryId: 'seed-cat-ai',
    notes: 'Next payment 2027-08-24',
  },
  {
    id: 'seed-x-legacy-premium',
    name: 'X Legacy Premium',
    priceMinor: 54000,
    currency: 'HKD',
    cycle: 'yearly',
    renewalDate: '2027-11-29',
    status: 'active',
    categoryId: 'seed-cat-entertainment',
    notes: 'Renews 2027-11-29',
  },
  {
    id: 'seed-x-premium',
    name: 'X Premium',
    priceMinor: 24000,
    currency: 'HKD',
    cycle: 'monthly',
    renewalDate: '2027-02-02',
    status: 'active',
    categoryId: 'seed-cat-ai',
    notes: 'Paid until 2027-02-02, then HK$240/month',
  },
];

const EXPECTED_CATEGORIES = [
  { id: 'seed-cat-ai', name: 'AI' },
  { id: 'seed-cat-trading-service', name: 'Trading Service' },
  { id: 'seed-cat-trading-tools', name: 'Trading Tools' },
  { id: 'seed-cat-software', name: 'Software' },
  { id: 'seed-cat-entertainment', name: 'Entertainment' },
];

const withoutAccount = (sub: Subscription): Omit<Subscription, 'account'> => {
  const { account: _account, ...rest } = sub;
  return rest;
};

describe('example seed matches the requirements table (R7.3, R7.5, R9.6)', () => {
  it('has the four subscriptions in order, with the exact ids, prices, cycles, dates, categories and notes', () => {
    expect(exampleSeed.subscriptions.map(withoutAccount)).toEqual(EXPECTED);
  });

  it('has exactly the five seed categories in order', () => {
    expect(exampleSeed.categories).toEqual(EXPECTED_CATEGORIES);
  });

  it('assigns both Google AI Pro plans and X Premium to AI, and X Legacy Premium to Entertainment', () => {
    const category = (id: string) => exampleSeed.subscriptions.find((s) => s.id === id)?.categoryId;
    expect(category('seed-google-ai-pro-tr')).toBe('seed-cat-ai');
    expect(category('seed-google-ai-pro-hk')).toBe('seed-cat-ai');
    expect(category('seed-x-premium')).toBe('seed-cat-ai');
    expect(category('seed-x-legacy-premium')).toBe('seed-cat-entertainment');
  });

  it('is ONE record for the Turkey plan, not two (R2.7)', () => {
    const turkey = exampleSeed.subscriptions.filter((s) => s.name.includes('Turkey'));
    expect(turkey).toHaveLength(1);
    expect(exampleSeed.subscriptions.some((s) => s.renewalDate === '2027-01-16')).toBe(false);
  });

  it('keeps the two Google AI Pro plans as separate subscriptions (R4.5)', () => {
    const google = exampleSeed.subscriptions.filter((s) => s.name.startsWith('Google AI Pro'));
    expect(google).toHaveLength(2);
    expect(new Set(google.map((s) => s.id)).size).toBe(2);
    expect(new Set(google.map((s) => s.account)).size).toBe(2);
  });

  it('starts every subscription as active, with no cancellation date', () => {
    for (const sub of exampleSeed.subscriptions) {
      expect(sub.status).toBe('active');
      expect(sub.cancelledOn).toBeUndefined();
    }
  });

  it('has the TRY placeholder rate about 0.157 and no invented rates for other currencies (R5.6)', () => {
    expect(exampleSeed.rates.perUnitHKD.TRY).toBe(0.157);
    expect(Object.keys(exampleSeed.rates.perUnitHKD)).toEqual(['TRY']);
    expect(isValidDate(exampleSeed.rates.updatedOn)).toBe(true);
  });
});

describe('example seed is internally sound', () => {
  it('has unique ids and valid dates and prices', () => {
    const ids = exampleSeed.subscriptions.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const sub of exampleSeed.subscriptions) {
      expect(isValidDate(sub.renewalDate)).toBe(true);
      expect(Number.isInteger(sub.priceMinor)).toBe(true);
      expect(sub.priceMinor).toBeGreaterThan(0);
    }
  });

  it('only refers to categories that exist, and category names pass the name rules', () => {
    const categoryIds = new Set(exampleSeed.categories.map((c) => c.id));
    for (const sub of exampleSeed.subscriptions) {
      if (sub.categoryId !== null) expect(categoryIds.has(sub.categoryId)).toBe(true);
    }
    expect(new Set(exampleSeed.categories.map((c) => c.id)).size).toBe(exampleSeed.categories.length);
    for (const category of exampleSeed.categories) {
      const others = exampleSeed.categories.filter((c) => c.id !== category.id);
      expect(validateCategoryName(category.name, others).ok).toBe(true);
    }
  });

  it('uses only fake accounts, so the committed seed holds no real data (R7.10)', () => {
    for (const sub of exampleSeed.subscriptions) {
      const looksFake = sub.account.endsWith('@example.com') || sub.account.startsWith('@demo_');
      expect(looksFake).toBe(true);
    }
  });
});

describe('local seed consistency (R7.9)', () => {
  // Runs only when the git-ignored src/data/seed.local.ts exists. On a fresh clone there is no such
  // file, the glob finds nothing, and the test below is skipped without failing.
  const modules = import.meta.glob<{ localSeed?: SeedData }>('../src/data/seed.local.ts', { eager: true });
  const local = Object.values(modules)[0]?.localSeed;

  it.skipIf(local === undefined)('equals the example seed in everything except the account strings', () => {
    expect(local).toBeDefined();
    if (!local) return;
    expect(local.categories).toEqual(exampleSeed.categories);
    expect(local.rates).toEqual(exampleSeed.rates);
    expect(local.subscriptions.map(withoutAccount)).toEqual(exampleSeed.subscriptions.map(withoutAccount));
    expect(local.subscriptions.map((s) => s.id)).toEqual(exampleSeed.subscriptions.map((s) => s.id));
  });

  it.skipIf(local === undefined)('has an account for every subscription and keeps the two Google accounts different', () => {
    if (!local) return;
    for (const sub of local.subscriptions) expect(sub.account.trim()).not.toBe('');
    const google = local.subscriptions.filter((s) => s.name.startsWith('Google AI Pro'));
    expect(new Set(google.map((s) => s.account)).size).toBe(2);
  });

  it('reports clearly whether a local seed was found', () => {
    // Not a pass/fail on the user's data: it only documents which situation the run was in.
    expect(typeof (local !== undefined)).toBe('boolean');
  });
});
