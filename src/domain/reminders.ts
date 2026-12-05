// Renewal reminders [R3]. Two tiers, based on whole days until the next charge:
//   urgent: 0 to 7 days away (inclusive), monthly AND yearly plans    "7-day reminder"
//   soon:   8 to 30 days away (inclusive), YEARLY plans only            "30-day reminder"
// Monthly plans never get the 30-day tier: they are never more than about 31 days from their
// next charge, so it would flag them almost every day [R3.2].
// A subscription is in at most one tier, the most urgent that applies [R3.3].
// Cancelled subscriptions never produce reminders [R3.6]. Reminders are shown in the app only [R3.7].

import { daysUntilRenewal, effectiveRenewal } from './renewal.ts';
import type { Cycle, DateString, Subscription } from './types.ts';

export const URGENT_DAYS = 7;
export const SOON_DAYS = 30;

export type ReminderTier = 'urgent' | 'soon';

export interface Reminder {
  subscription: Subscription;
  tier: ReminderTier;
  /** Whole days until the next charge. 0 means today. */
  daysUntil: number;
  /** The effective next renewal date, not the stored one. */
  renewalDate: DateString;
  /** Badge text. It says the days in words, so urgency never relies on colour alone [R8.7]. */
  label: string;
}

/**
 * The tier for a number of days and a billing cycle, or null when there is no reminder:
 * the charge is already past, too far away, or it is a monthly plan more than 7 days away [R3.1, R3.2].
 */
export function tierForDays(days: number, cycle: Cycle): ReminderTier | null {
  if (days < 0) return null;
  if (days <= URGENT_DAYS) return 'urgent';
  if (cycle === 'yearly' && days <= SOON_DAYS) return 'soon';
  return null;
}

/** "Due today", "Due tomorrow", "Due in 11 days". */
export function reminderLabel(days: number): string {
  if (days <= 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

/** The reminder for one subscription, or null if it has none. */
export function reminderFor(sub: Subscription, today: DateString): Reminder | null {
  if (sub.status !== 'active') return null;
  const daysUntil = daysUntilRenewal(sub, today);
  const tier = tierForDays(daysUntil, sub.cycle);
  if (!tier) return null;
  return {
    subscription: sub,
    tier,
    daysUntil,
    renewalDate: effectiveRenewal(sub, today),
    label: reminderLabel(daysUntil),
  };
}

export interface Reminders {
  /** 0 to 7 days away, soonest first. */
  urgent: Reminder[];
  /** 8 to 30 days away, soonest first. Only yearly plans can be in this tier. */
  soon: Reminder[];
}

/** All reminders, grouped by tier with the urgent tier first [R3.4]. Within a tier: soonest first, then by name. */
export function getReminders(subs: readonly Subscription[], today: DateString): Reminders {
  const result: Reminders = { urgent: [], soon: [] };
  for (const sub of subs) {
    const reminder = reminderFor(sub, today);
    if (reminder) result[reminder.tier].push(reminder);
  }
  const byDateThenName = (a: Reminder, b: Reminder) =>
    a.daysUntil - b.daysUntil || a.subscription.name.localeCompare(b.subscription.name);
  result.urgent.sort(byDateThenName);
  result.soon.sort(byDateThenName);
  return result;
}
