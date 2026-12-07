// Effective next renewal date [R2.4 to R2.8].
//
// A subscription stores ONE renewal date, the "anchor". When that date has passed, the
// effective next renewal is found by stepping forward whole billing cycles from the anchor.
// The stored date is never changed. The second upcoming charge of a monthly plan is derived
// from the cycle, so it is never stored as a second subscription [R2.7].

import { addMonths, daysBetween, parseDate } from './dates.ts';
import type { Cycle, DateString, Subscription } from './types.ts';

/** The fields renewal maths needs. */
export type RenewalInput = Pick<Subscription, 'renewalDate' | 'cycle'>;

const MONTHS_PER_CYCLE: Record<Cycle, number> = { monthly: 1, yearly: 12 };

interface Step {
  /** How many whole cycles after the anchor the effective renewal falls. 0 means the anchor itself. */
  cycles: number;
  date: DateString;
}

function findStep(sub: RenewalInput, today: DateString): Step {
  const anchor = parseDate(sub.renewalDate);
  const now = parseDate(today);
  if (!anchor) throw new Error(`Not a valid renewal date: "${sub.renewalDate}"`);
  if (!now) throw new Error(`Not a valid date for today: "${today}"`);

  // The anchor today or in the future is used as it is (an anchor of today means "due today" [R2.6]).
  if (daysBetween(today, sub.renewalDate) >= 0) return { cycles: 0, date: sub.renewalDate };

  const stepMonths = MONTHS_PER_CYCLE[sub.cycle];
  const monthGap = now.year * 12 + now.month - (anchor.year * 12 + anchor.month);

  // Start at the last cycle that is not later than today's month, then move forward at most one cycle.
  // Every candidate is calculated from the ORIGINAL anchor, so month-end dates never drift [R2.5].
  let cycles = Math.floor(monthGap / stepMonths);
  let date = addMonths(sub.renewalDate, cycles * stepMonths);
  while (daysBetween(today, date) < 0) {
    cycles += 1;
    date = addMonths(sub.renewalDate, cycles * stepMonths);
  }
  return { cycles, date };
}

/** The date of the next charge, today or later. */
export function effectiveRenewal(sub: RenewalInput, today: DateString): DateString {
  return findStep(sub, today).date;
}

/** The charge after the next one, for the "then 2027-01-16" text. It is for display only and never affects totals [R2.8]. */
export function followingRenewal(sub: RenewalInput, today: DateString): DateString {
  const { cycles } = findStep(sub, today);
  return addMonths(sub.renewalDate, (cycles + 1) * MONTHS_PER_CYCLE[sub.cycle]);
}

/** Whole days until the next charge. 0 means it renews today [R2.6]. */
export function daysUntilRenewal(sub: RenewalInput, today: DateString): number {
  return daysBetween(today, effectiveRenewal(sub, today));
}
