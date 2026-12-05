// The committed demo data. It has the exact prices, currencies, cycles, dates, statuses,
// categories and ids from the requirements (see "Seed data" in requirements.md, Requirement 7),
// but FAKE account strings, because this repository is public [R7.8, R7.10].
//
// To use your real accounts, create src/data/seed.local.ts (git-ignored). See the README.
// Tests always use this file, never the local one [R7.9].

import type { SeedData } from '../domain/types.ts';

export const exampleSeed: SeedData = {
  categories: [
    { id: 'seed-cat-ai', name: 'AI' },
    { id: 'seed-cat-trading-service', name: 'Trading Service' },
    { id: 'seed-cat-trading-tools', name: 'Trading Tools' },
    { id: 'seed-cat-software', name: 'Software' },
    { id: 'seed-cat-entertainment', name: 'Entertainment' },
  ],

  subscriptions: [
    {
      id: 'seed-google-ai-pro-tr',
      name: 'Google AI Pro (Turkey)',
      account: 'demo.tr@example.com',
      priceMinor: 21999, // TRY 219.99
      currency: 'TRY',
      cycle: 'monthly',
      renewalDate: '2026-12-16',
      status: 'active',
      categoryId: 'seed-cat-ai',
      // The following charge (2027-01-16) comes from the monthly cycle. It is NOT a second record [R2.7].
      notes: 'Next charges: 2026-12-16 and 2027-01-16',
    },
    {
      id: 'seed-google-ai-pro-hk',
      name: 'Google AI Pro (Hong Kong)',
      account: 'demo.hk@example.com',
      priceMinor: 158800, // HKD 1,588.00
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
      account: '@demo_legacy',
      priceMinor: 54000, // HKD 540.00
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
      account: '@demo_user',
      priceMinor: 24000, // HKD 240.00
      currency: 'HKD',
      cycle: 'monthly',
      // The date the prepaid period ends, which is when the first monthly charge happens.
      renewalDate: '2027-02-02',
      status: 'active',
      categoryId: 'seed-cat-ai',
      notes: 'Paid until 2027-02-02, then HK$240/month',
    },
  ],

  rates: {
    // TRY 0.157 is a PLACEHOLDER estimate from a quick look at a public converter. The user should
    // check it and edit it in the app [R5.6]. Other currencies have no rate until the user sets one,
    // and the app says so instead of guessing [R4.8]. HKD is always 1.
    perUnitHKD: { TRY: 0.157 },
    updatedOn: '2026-12-05',
  },
};
