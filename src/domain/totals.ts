// Spend totals and category subtotals [R4, R9.9 to R9.16].
//
// The same function, computeTotals, produces the overall total and every category subtotal,
// so all of them follow identical money rules.
//
// How double counting is avoided [R4.4, R4.5]:
//  - One subscription is one row, summed once. There is no table of charge dates to sum.
//  - Nothing here groups by name. Subscriptions are grouped only by currency (overall)
//    or by category id (subtotals).
//
// Exact values and rounded values are kept apart. computeTotals keeps exact values
// (whole-number minor units, plus an unrounded HKD figure). presentTotals does the single
// rounding step for display [R4.7].

import { minorToMajor, minorPerMajor, roundHalfUp } from './money.ts';
import { CURRENCIES } from './types.ts';
import type { Category, Currency, Rates, Subscription } from './types.ts';

/** What one active subscription costs per year, in minor units [R4.3]. */
export function annualMinor(sub: Pick<Subscription, 'priceMinor' | 'cycle'>): number {
  return sub.cycle === 'monthly' ? sub.priceMinor * 12 : sub.priceMinor;
}

/** Exact (unrounded) totals for a set of subscriptions. Cancelled ones are ignored [R4.6, R9.11]. */
export interface Totals {
  /** Yearly cost per original currency, in whole minor units. Only currencies in use have an entry. */
  yearlyMinor: Partial<Record<Currency, number>>;
  /** Yearly cost converted to HKD, in HKD major units, NOT rounded. Currencies with no rate are left out. */
  yearlyApproxHKD: number;
  /** Currencies in use that have no usable exchange rate [R4.8]. */
  missingRates: Currency[];
  /** True when at least one currency in use has no rate, so the HKD approx is a lower bound [R4.8]. */
  incomplete: boolean;
  /** How many active subscriptions were counted. */
  count: number;
}

function usableRate(rates: Rates, currency: Currency): number | null {
  if (currency === 'HKD') return 1; // HKD is always 1 and not editable [R5.2]
  const rate = rates.perUnitHKD[currency];
  return typeof rate === 'number' && Number.isFinite(rate) && rate > 0 ? rate : null;
}

export function computeTotals(subs: readonly Subscription[], rates: Rates): Totals {
  const yearlyMinor: Partial<Record<Currency, number>> = {};
  let count = 0;

  for (const sub of subs) {
    if (sub.status !== 'active') continue;
    count += 1;
    yearlyMinor[sub.currency] = (yearlyMinor[sub.currency] ?? 0) + annualMinor(sub);
  }

  let yearlyApproxHKD = 0;
  const missingRates: Currency[] = [];
  for (const currency of CURRENCIES) {
    const minor = yearlyMinor[currency];
    if (minor === undefined) continue;
    const rate = usableRate(rates, currency);
    if (rate === null) {
      missingRates.push(currency);
      continue;
    }
    yearlyApproxHKD += minorToMajor(minor, currency) * rate;
  }

  return { yearlyMinor, yearlyApproxHKD, missingRates, incomplete: missingRates.length > 0, count };
}

/**
 * The money NO LONGER being spent: the totals of the CANCELLED subscriptions, for the Naughty List [R6.8].
 * It uses exactly the same code and money rules as computeTotals (whole minor units, one rounding step,
 * missing-rate flag). The result is shown apart from the active totals and is never added to them [R6.1].
 * `count` is the number of cancelled subscriptions counted.
 */
export function computeCancelledTotals(subs: readonly Subscription[], rates: Rates): Totals {
  return computeTotals(
    subs.filter((sub) => sub.status === 'cancelled').map((sub) => ({ ...sub, status: 'active' as const })),
    rates,
  );
}

export interface CurrencyAmount {
  currency: Currency;
  minor: number;
}

/** Totals rounded once for display. */
export interface PresentedTotals {
  /** Yearly amount per original currency. Already whole numbers. */
  yearly: CurrencyAmount[];
  /** Monthly equivalent per original currency: yearly / 12, rounded half up once [R4.3]. */
  monthly: CurrencyAmount[];
  /** HKD approx per year, in HKD minor units (cents). */
  yearlyApproxHKDMinor: number;
  /** HKD approx per month, in HKD minor units (cents): the exact yearly value / 12, rounded once. */
  monthlyApproxHKDMinor: number;
  missingRates: Currency[];
  incomplete: boolean;
  count: number;
}

export function presentTotals(totals: Totals): PresentedTotals {
  const yearly: CurrencyAmount[] = [];
  const monthly: CurrencyAmount[] = [];
  for (const currency of CURRENCIES) {
    const minor = totals.yearlyMinor[currency];
    if (minor === undefined) continue;
    yearly.push({ currency, minor });
    monthly.push({ currency, minor: roundHalfUp(minor / 12) });
  }

  const hkdMinorPerMajor = minorPerMajor('HKD');
  return {
    yearly,
    monthly,
    yearlyApproxHKDMinor: roundHalfUp(totals.yearlyApproxHKD * hkdMinorPerMajor),
    monthlyApproxHKDMinor: roundHalfUp((totals.yearlyApproxHKD * hkdMinorPerMajor) / 12),
    missingRates: totals.missingRates,
    incomplete: totals.incomplete,
    count: totals.count,
  };
}

export interface CategoryTotalsRow {
  /** null is the Uncategorized row. */
  category: Category | null;
  totals: Totals;
}

export interface TotalsByCategory {
  /** One row per category in category order, then Uncategorized last, only when it has active subscriptions [R9.9]. */
  rows: CategoryTotalsRow[];
  /** All subscriptions together. Computed on its own, never by adding up the rows, so it IS the Requirement 4 total [R9.15]. */
  grand: Totals;
}

export function totalsByCategory(
  subs: readonly Subscription[],
  categories: readonly Category[],
  rates: Rates,
): TotalsByCategory {
  const known = new Set(categories.map((c) => c.id));
  // A missing category or an id that points nowhere both mean Uncategorized [R9.1, R9.8].
  const resolve = (sub: Subscription): string | null =>
    sub.categoryId !== null && known.has(sub.categoryId) ? sub.categoryId : null;

  const rows: CategoryTotalsRow[] = categories.map((category) => ({
    category,
    totals: computeTotals(
      subs.filter((sub) => resolve(sub) === category.id),
      rates,
    ),
  }));

  const uncategorized = computeTotals(
    subs.filter((sub) => resolve(sub) === null),
    rates,
  );
  if (uncategorized.count > 0) rows.push({ category: null, totals: uncategorized });

  return { rows, grand: computeTotals(subs, rates) };
}
