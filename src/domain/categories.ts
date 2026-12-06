// Category management [R9.1 to R9.8, R9.18]. Every function is pure: it returns new data and
// never changes what it is given.
//
// "Uncategorized" is not a stored category. A subscription is Uncategorized when its categoryId
// is null or points to a category that does not exist.

import type { AppData, Category, Subscription } from './types.ts';

export const UNCATEGORIZED_LABEL = 'Uncategorized';
export const MAX_CATEGORY_NAME_LENGTH = 40;

export type CategoryNameResult = { ok: true; name: string } | { ok: false; error: string };

/**
 * Check a category name [R9.3]: trimmed, 1 to 40 characters, not "Uncategorized",
 * and not the same as another category ignoring upper/lower case.
 * When renaming, pass the category's own id as `selfId` so it can keep its own name.
 */
export function validateCategoryName(
  input: string,
  categories: readonly Category[],
  selfId?: string,
): CategoryNameResult {
  const name = input.trim();
  if (name === '') return { ok: false, error: 'Enter a category name.' };
  if (name.length > MAX_CATEGORY_NAME_LENGTH) {
    return { ok: false, error: `Use at most ${MAX_CATEGORY_NAME_LENGTH} characters.` };
  }
  const lower = name.toLowerCase();
  if (lower === UNCATEGORIZED_LABEL.toLowerCase()) {
    return { ok: false, error: `"${UNCATEGORIZED_LABEL}" is a reserved name.` };
  }
  if (categories.some((c) => c.id !== selfId && c.name.toLowerCase() === lower)) {
    return { ok: false, error: 'A category with this name already exists.' };
  }
  return { ok: true, name };
}

export type CategoryChange =
  | { ok: true; categories: Category[]; category: Category }
  | { ok: false; error: string };

/** Add a category at the end of the list [R9.2]. The id comes from the caller so tests stay predictable. */
export function addCategory(categories: readonly Category[], name: string, id: string): CategoryChange {
  const checked = validateCategoryName(name, categories);
  if (!checked.ok) return checked;
  if (categories.some((c) => c.id === id)) return { ok: false, error: 'That category id is already used.' };
  const category: Category = { id, name: checked.name };
  return { ok: true, categories: [...categories, category], category };
}

/** Rename a category. Only the name changes. Subscriptions refer to the id, so they follow automatically [R9.4]. */
export function renameCategory(categories: readonly Category[], id: string, name: string): CategoryChange {
  const existing = categories.find((c) => c.id === id);
  if (!existing) return { ok: false, error: 'That category no longer exists.' };
  const checked = validateCategoryName(name, categories, id);
  if (!checked.ok) return checked;
  const category: Category = { ...existing, name: checked.name };
  return { ok: true, categories: categories.map((c) => (c.id === id ? category : c)), category };
}

/** How many subscriptions (active AND cancelled) use a category, for the delete confirmation [R9.5]. */
export function countAffected(subs: readonly Subscription[], categoryId: string): number {
  return subs.filter((s) => s.categoryId === categoryId).length;
}

/**
 * Delete a category [R9.5]. Subscriptions that used it become Uncategorized (categoryId null).
 * No subscription is ever deleted, so totals do not change.
 */
export function deleteCategory(
  data: Pick<AppData, 'categories' | 'subscriptions'>,
  id: string,
): Pick<AppData, 'categories' | 'subscriptions'> & { movedCount: number } {
  return {
    categories: data.categories.filter((c) => c.id !== id),
    subscriptions: data.subscriptions.map((s) => (s.categoryId === id ? { ...s, categoryId: null } : s)),
    movedCount: countAffected(data.subscriptions, id),
  };
}

/** The category's id if it exists, otherwise null (Uncategorized) [R9.8]. */
export function resolveCategoryId(sub: Pick<Subscription, 'categoryId'>, categories: readonly Category[]): string | null {
  return sub.categoryId !== null && categories.some((c) => c.id === sub.categoryId) ? sub.categoryId : null;
}

/** The text to show for a subscription's category [R2.3, R9.17]. */
export function categoryLabel(sub: Pick<Subscription, 'categoryId'>, categories: readonly Category[]): string {
  const id = resolveCategoryId(sub, categories);
  return categories.find((c) => c.id === id)?.name ?? UNCATEGORIZED_LABEL;
}

/** A list filter: everything, one category, or the Uncategorized group. */
export type CategoryFilter = 'all' | 'uncategorized' | { categoryId: string };

/**
 * Filter subscriptions for the LIST only [R9.18]. Never pass the result to the totals or reminders code:
 * those always receive the full list, so filtering cannot change a total.
 */
export function filterByCategory(
  subs: readonly Subscription[],
  categories: readonly Category[],
  filter: CategoryFilter,
): Subscription[] {
  if (filter === 'all') return [...subs];
  if (filter === 'uncategorized') return subs.filter((s) => resolveCategoryId(s, categories) === null);
  return subs.filter((s) => resolveCategoryId(s, categories) === filter.categoryId);
}
