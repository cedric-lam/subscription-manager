// Pure state changes. Each function takes the current AppData and returns either new AppData or an
// error, and never changes its input. A failed action leaves the data exactly as it was.
//
// No storage, no React and no clock in here: "today" and new ids are passed in, so tests are exact.

import { isValidDate } from '../domain/dates.ts';
import { addCategory, deleteCategory, renameCategory } from '../domain/categories.ts';
import { CURRENCIES } from '../domain/types.ts';
import type { AppData, Currency, DateString, Subscription } from '../domain/types.ts';
import { validateSubscriptionForm } from '../domain/validation.ts';
import type { FieldErrors, SubscriptionFormValues } from '../domain/validation.ts';

export interface ActionContext {
  today: DateString;
}

export type SubscriptionActionResult =
  | { ok: true; data: AppData; subscription: Subscription }
  | { ok: false; errors: FieldErrors };

export type SimpleActionResult = { ok: true; data: AppData } | { ok: false; error: string };

const notFound = (what: string): { ok: false; error: string } => ({ ok: false, error: `${what} no longer exists.` });

/** Add a subscription from form values [R1.1, R1.2]. The id comes from the caller. */
export function addSubscription(
  data: AppData,
  values: SubscriptionFormValues,
  ctx: ActionContext & { newId: string },
): SubscriptionActionResult {
  if (data.subscriptions.some((s) => s.id === ctx.newId)) {
    return { ok: false, errors: { name: 'Could not create the subscription. Please try again.' } };
  }
  const checked = validateSubscriptionForm(values, {
    today: ctx.today,
    categoryIds: data.categories.map((c) => c.id),
  });
  if (!checked.ok) return checked;
  const subscription: Subscription = { id: ctx.newId, ...checked.value };
  return { ok: true, data: { ...data, subscriptions: [...data.subscriptions, subscription] }, subscription };
}

/** Save an edited subscription [R1.5]. The id never changes. */
export function updateSubscription(
  data: AppData,
  id: string,
  values: SubscriptionFormValues,
  ctx: ActionContext,
): SubscriptionActionResult {
  if (!data.subscriptions.some((s) => s.id === id)) {
    return { ok: false, errors: { name: 'This subscription no longer exists.' } };
  }
  const checked = validateSubscriptionForm(values, {
    today: ctx.today,
    categoryIds: data.categories.map((c) => c.id),
  });
  if (!checked.ok) return checked;
  const subscription: Subscription = { id, ...checked.value };
  return {
    ok: true,
    data: { ...data, subscriptions: data.subscriptions.map((s) => (s.id === id ? subscription : s)) },
    subscription,
  };
}

/** Delete permanently [R1.6]. The caller must have asked the user to confirm first. */
export function deleteSubscription(data: AppData, id: string): SimpleActionResult {
  if (!data.subscriptions.some((s) => s.id === id)) return notFound('This subscription');
  return { ok: true, data: { ...data, subscriptions: data.subscriptions.filter((s) => s.id !== id) } };
}

/** Move an active subscription to the NaughtyList, recording today's date [R6.2]. The category is kept [R6.3]. */
export function cancelSubscription(data: AppData, id: string, ctx: ActionContext): SimpleActionResult {
  const existing = data.subscriptions.find((s) => s.id === id);
  if (!existing) return notFound('This subscription');
  if (existing.status === 'cancelled') return { ok: false, error: 'This subscription is already cancelled.' };
  return {
    ok: true,
    data: {
      ...data,
      subscriptions: data.subscriptions.map((s) =>
        s.id === id ? { ...s, status: 'cancelled' as const, cancelledOn: ctx.today } : s,
      ),
    },
  };
}

/**
 * Bring a cancelled subscription back [R6.4]. It needs a NEW renewal date: the old one is stale and is never
 * reused. The category and everything else stay as they were.
 */
export function restoreSubscription(data: AppData, id: string, newRenewalDate: string): SimpleActionResult {
  const existing = data.subscriptions.find((s) => s.id === id);
  if (!existing) return notFound('This subscription');
  if (existing.status !== 'cancelled') return { ok: false, error: 'This subscription is not cancelled.' };
  const date = newRenewalDate.trim();
  if (date === '') return { ok: false, error: 'Enter the next renewal date.' };
  if (!isValidDate(date)) return { ok: false, error: 'Enter a real date as YYYY-MM-DD.' };
  return {
    ok: true,
    data: {
      ...data,
      subscriptions: data.subscriptions.map((s) => {
        if (s.id !== id) return s;
        const { cancelledOn: _removed, ...rest } = s;
        return { ...rest, status: 'active' as const, renewalDate: date };
      }),
    },
  };
}

export type CategoryActionResult =
  | { ok: true; data: AppData; categoryId: string }
  | { ok: false; error: string };

/** Add a category at the end of the list [R9.2]. */
export function addCategoryAction(data: AppData, name: string, newId: string): CategoryActionResult {
  const result = addCategory(data.categories, name, newId);
  if (!result.ok) return result;
  return { ok: true, data: { ...data, categories: result.categories }, categoryId: result.category.id };
}

/** Rename a category. Subscriptions follow because they refer to the id [R9.4]. */
export function renameCategoryAction(data: AppData, id: string, name: string): CategoryActionResult {
  const result = renameCategory(data.categories, id, name);
  if (!result.ok) return result;
  return { ok: true, data: { ...data, categories: result.categories }, categoryId: id };
}

/** Delete a category. Its subscriptions become Uncategorized and none is deleted [R9.5]. */
export function deleteCategoryAction(
  data: AppData,
  id: string,
): { ok: true; data: AppData; movedCount: number } | { ok: false; error: string } {
  if (!data.categories.some((c) => c.id === id)) return notFound('This category');
  const after = deleteCategory(data, id);
  return {
    ok: true,
    data: { ...data, categories: after.categories, subscriptions: after.subscriptions },
    movedCount: after.movedCount,
  };
}

/**
 * Replace EVERYTHING with imported data [R10.5]. It never merges: subscriptions, categories and rates all come
 * from the import. The data was already checked by parseBackup. The result is marked as seeded, so the demo data
 * never comes back on its own [R7.4].
 */
export function replaceAllData(imported: AppData): AppData {
  return {
    schemaVersion: imported.schemaVersion,
    seeded: true,
    categories: imported.categories.map((c) => ({ ...c })),
    subscriptions: imported.subscriptions.map((s) => ({ ...s })),
    rates: { perUnitHKD: { ...imported.rates.perUnitHKD }, updatedOn: imported.rates.updatedOn },
  };
}

/**
 * What the rates dialog sends: one number per currency, or null to remove a rate [R5.3, R5.4].
 * HKD is not part of it, because HKD is always 1 and not editable [R5.2].
 */
export interface RatesInput {
  perUnitHKD: Partial<Record<Currency, number | null>>;
  updatedOn: string;
}

export type RatesActionResult =
  | { ok: true; data: AppData }
  | { ok: false; errors: Partial<Record<Currency | 'updatedOn', string>> };

/** Save new exchange rates. Every figure that uses them is recalculated by the screens afterwards [R5.3]. */
export function updateRates(data: AppData, input: RatesInput): RatesActionResult {
  const errors: Partial<Record<Currency | 'updatedOn', string>> = {};
  const perUnitHKD: AppData['rates']['perUnitHKD'] = {};

  for (const currency of CURRENCIES) {
    if (currency === 'HKD') continue;
    // A currency the input does not mention keeps its current rate.
    const wanted = currency in input.perUnitHKD ? input.perUnitHKD[currency] : data.rates.perUnitHKD[currency];
    if (wanted === undefined || wanted === null) continue; // removed: the totals will flag it [R4.8]
    if (typeof wanted !== 'number' || !Number.isFinite(wanted) || wanted <= 0) {
      errors[currency] = 'Enter a number above zero, or leave it empty.';
    } else {
      perUnitHKD[currency] = wanted;
    }
  }

  const updatedOn = input.updatedOn.trim();
  if (!isValidDate(updatedOn)) errors.updatedOn = 'Enter a real date as YYYY-MM-DD.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, data: { ...data, rates: { perUnitHKD, updatedOn } } };
}
