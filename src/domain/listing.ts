// The rows of the main list [R2]: active subscriptions only, sorted by their effective next renewal
// date, with everything a row needs to show already worked out. Pure: "today" is passed in.

import { categoryLabel } from './categories.ts';
import { followingRenewal, daysUntilRenewal, effectiveRenewal } from './renewal.ts';
import { reminderFor } from './reminders.ts';
import type { Reminder } from './reminders.ts';
import type { Category, DateString, Subscription } from './types.ts';

export interface ListRow {
  subscription: Subscription;
  /** The category name, or "Uncategorized" [R2.3, R9.1]. */
  categoryName: string;
  /** The effective next renewal date, today or later [R2.4]. */
  nextDate: DateString;
  /** Whole days until it. 0 means today [R2.6]. */
  daysUntil: number;
  /** The charge after that, for "then 2027-01-16". Display only, never used in totals [R2.8]. */
  followingDate: DateString;
  /** The reminder badge for this row, or null [R3.4]. */
  reminder: Reminder | null;
}

/** Active subscriptions in list order: earliest renewal first, then by name, then by id so the order never jumps around [R2.1, R2.2]. */
export function buildActiveRows(
  subs: readonly Subscription[],
  categories: readonly Category[],
  today: DateString,
): ListRow[] {
  const rows: ListRow[] = subs
    .filter((s) => s.status === 'active')
    .map((subscription) => ({
      subscription,
      categoryName: categoryLabel(subscription, categories),
      nextDate: effectiveRenewal(subscription, today),
      daysUntil: daysUntilRenewal(subscription, today),
      followingDate: followingRenewal(subscription, today),
      reminder: reminderFor(subscription, today),
    }));

  return rows.sort(
    (a, b) =>
      a.nextDate.localeCompare(b.nextDate) ||
      a.subscription.name.localeCompare(b.subscription.name, 'en') ||
      a.subscription.id.localeCompare(b.subscription.id, 'en'),
  );
}

/** Cancelled subscriptions for the NaughtyList, most recently cancelled first. */
export function buildCancelled(subs: readonly Subscription[]): Subscription[] {
  return subs
    .filter((s) => s.status === 'cancelled')
    .sort(
      (a, b) =>
        (b.cancelledOn ?? '').localeCompare(a.cancelledOn ?? '') ||
        a.name.localeCompare(b.name, 'en') ||
        a.id.localeCompare(b.id, 'en'),
    );
}
