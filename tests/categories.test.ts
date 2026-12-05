import { describe, expect, it } from 'vitest';
import {
  addCategory,
  categoryLabel,
  countAffected,
  deleteCategory,
  filterByCategory,
  renameCategory,
  UNCATEGORIZED_LABEL,
  validateCategoryName,
} from '../src/domain/categories.ts';
import { computeTotals } from '../src/domain/totals.ts';
import type { Category, Rates, Subscription } from '../src/domain/types.ts';

const CATEGORIES: Category[] = [
  { id: 'cat-ai', name: 'AI' },
  { id: 'cat-software', name: 'Software' },
  { id: 'cat-entertainment', name: 'Entertainment' },
];

function sub(id: string, categoryId: string | null, overrides: Partial<Subscription> = {}): Subscription {
  return {
    id,
    name: id,
    account: '',
    priceMinor: 10000,
    currency: 'HKD',
    cycle: 'yearly',
    renewalDate: '2027-01-01',
    status: 'active',
    categoryId,
    notes: '',
    ...overrides,
  };
}

const SUBS: Subscription[] = [
  sub('tr', 'cat-ai'),
  sub('hk', 'cat-ai'),
  sub('xp', 'cat-ai', { status: 'cancelled', cancelledOn: '2026-12-05' }),
  sub('legacy', 'cat-entertainment'),
  sub('loose', null),
];

describe('validateCategoryName (R9.3)', () => {
  it('accepts and trims a good name', () => {
    expect(validateCategoryName('  Trading Tools  ', CATEGORIES)).toEqual({ ok: true, name: 'Trading Tools' });
  });

  it('refuses an empty or blank name', () => {
    expect(validateCategoryName('', CATEGORIES).ok).toBe(false);
    expect(validateCategoryName('    ', CATEGORIES).ok).toBe(false);
  });

  it('allows exactly 40 characters and refuses 41', () => {
    expect(validateCategoryName('a'.repeat(40), CATEGORIES).ok).toBe(true);
    expect(validateCategoryName('a'.repeat(41), CATEGORIES).ok).toBe(false);
  });

  it('refuses a duplicate in any letter case', () => {
    expect(validateCategoryName('ai', CATEGORIES).ok).toBe(false);
    expect(validateCategoryName('AI', CATEGORIES).ok).toBe(false);
    expect(validateCategoryName(' software ', CATEGORIES).ok).toBe(false);
  });

  it('refuses "Uncategorized" in any letter case', () => {
    for (const name of ['Uncategorized', 'uncategorized', 'UNCATEGORIZED', '  Uncategorized ']) {
      const result = validateCategoryName(name, CATEGORIES);
      expect(result.ok).toBe(false);
    }
  });

  it('lets a category keep its own name when renaming, including a change of case only', () => {
    expect(validateCategoryName('AI', CATEGORIES, 'cat-ai').ok).toBe(true);
    expect(validateCategoryName('ai', CATEGORIES, 'cat-ai').ok).toBe(true);
  });

  it('still refuses another category\'s name when renaming', () => {
    expect(validateCategoryName('software', CATEGORIES, 'cat-ai').ok).toBe(false);
  });
});

describe('addCategory (R9.2)', () => {
  it('appends to the end and returns the new category', () => {
    const result = addCategory(CATEGORIES, ' Hobbies ', 'cat-hobbies');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.categories.map((c) => c.name)).toEqual(['AI', 'Software', 'Entertainment', 'Hobbies']);
      expect(result.category).toEqual({ id: 'cat-hobbies', name: 'Hobbies' });
    }
  });

  it('refuses an invalid name and leaves the list unchanged', () => {
    const before = [...CATEGORIES];
    expect(addCategory(CATEGORIES, 'ai', 'x').ok).toBe(false);
    expect(addCategory(CATEGORIES, 'Uncategorized', 'x').ok).toBe(false);
    expect(CATEGORIES).toEqual(before);
  });

  it('refuses an id that is already taken', () => {
    expect(addCategory(CATEGORIES, 'New', 'cat-ai').ok).toBe(false);
  });

  it('does not change the list it was given', () => {
    const copy = [...CATEGORIES];
    addCategory(CATEGORIES, 'Hobbies', 'cat-hobbies');
    expect(CATEGORIES).toEqual(copy);
  });
});

describe('renameCategory (R9.4)', () => {
  it('changes only the name, keeps the id and the order', () => {
    const result = renameCategory(CATEGORIES, 'cat-ai', 'AI Tools');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.categories).toEqual([
        { id: 'cat-ai', name: 'AI Tools' },
        { id: 'cat-software', name: 'Software' },
        { id: 'cat-entertainment', name: 'Entertainment' },
      ]);
    }
  });

  it('keeps every subscription in the renamed category, and its label shows the new name', () => {
    const result = renameCategory(CATEGORIES, 'cat-ai', 'AI Tools');
    if (!result.ok) throw new Error('rename should succeed');
    const labels = SUBS.filter((s) => s.categoryId === 'cat-ai').map((s) => categoryLabel(s, result.categories));
    expect(labels).toEqual(['AI Tools', 'AI Tools', 'AI Tools']); // active and cancelled alike
  });

  it('refuses a duplicate, a reserved name and an unknown id', () => {
    expect(renameCategory(CATEGORIES, 'cat-ai', 'software').ok).toBe(false);
    expect(renameCategory(CATEGORIES, 'cat-ai', 'Uncategorized').ok).toBe(false);
    expect(renameCategory(CATEGORIES, 'nope', 'Whatever').ok).toBe(false);
  });
});

describe('deleteCategory (R9.5)', () => {
  const data = { categories: CATEGORIES, subscriptions: SUBS };

  it('counts affected subscriptions, active and cancelled, for the confirmation text', () => {
    expect(countAffected(SUBS, 'cat-ai')).toBe(3);
    expect(countAffected(SUBS, 'cat-software')).toBe(0);
    expect(deleteCategory(data, 'cat-ai').movedCount).toBe(3);
  });

  it('removes the category and moves its subscriptions to Uncategorized, deleting none', () => {
    const after = deleteCategory(data, 'cat-ai');
    expect(after.categories.map((c) => c.id)).toEqual(['cat-software', 'cat-entertainment']);
    expect(after.subscriptions).toHaveLength(SUBS.length);
    expect(after.subscriptions.map((s) => s.id)).toEqual(SUBS.map((s) => s.id));
    for (const id of ['tr', 'hk', 'xp']) {
      expect(after.subscriptions.find((s) => s.id === id)?.categoryId).toBeNull();
      expect(categoryLabel(after.subscriptions.find((s) => s.id === id)!, after.categories)).toBe(UNCATEGORIZED_LABEL);
    }
  });

  it('leaves every other subscription untouched, including cancelled status and dates', () => {
    const after = deleteCategory(data, 'cat-ai');
    expect(after.subscriptions.find((s) => s.id === 'legacy')).toEqual(SUBS.find((s) => s.id === 'legacy'));
    expect(after.subscriptions.find((s) => s.id === 'xp')?.status).toBe('cancelled');
    expect(after.subscriptions.find((s) => s.id === 'xp')?.cancelledOn).toBe('2026-12-05');
  });

  it('does not change any total (R9.5)', () => {
    const rates: Rates = { perUnitHKD: {}, updatedOn: '2026-12-05' };
    const after = deleteCategory(data, 'cat-ai');
    expect(computeTotals(after.subscriptions, rates)).toEqual(computeTotals(SUBS, rates));
  });

  it('deleting an empty or unknown category changes nothing else', () => {
    const empty = deleteCategory(data, 'cat-software');
    expect(empty.movedCount).toBe(0);
    expect(empty.subscriptions).toEqual(SUBS);
    expect(deleteCategory(data, 'nope').categories).toEqual(CATEGORIES);
  });

  it('does not change the data it was given', () => {
    const snapshot = JSON.stringify(data);
    deleteCategory(data, 'cat-ai');
    expect(JSON.stringify(data)).toBe(snapshot);
  });
});

describe('categoryLabel (R2.3, R9.1, R9.8)', () => {
  it('shows the category name', () => {
    expect(categoryLabel(sub('a', 'cat-entertainment'), CATEGORIES)).toBe('Entertainment');
  });
  it('shows Uncategorized for null', () => {
    expect(categoryLabel(sub('a', null), CATEGORIES)).toBe('Uncategorized');
  });
  it('shows Uncategorized when the category no longer exists', () => {
    expect(categoryLabel(sub('a', 'gone'), CATEGORIES)).toBe('Uncategorized');
  });
});

describe('filterByCategory (R9.18)', () => {
  it('returns everything for "all"', () => {
    expect(filterByCategory(SUBS, CATEGORIES, 'all').map((s) => s.id)).toEqual(['tr', 'hk', 'xp', 'legacy', 'loose']);
  });

  it('returns one category', () => {
    expect(filterByCategory(SUBS, CATEGORIES, { categoryId: 'cat-ai' }).map((s) => s.id)).toEqual(['tr', 'hk', 'xp']);
    expect(filterByCategory(SUBS, CATEGORIES, { categoryId: 'cat-software' })).toEqual([]);
  });

  it('returns the Uncategorized group, including subscriptions whose category is gone', () => {
    const withGhost = [...SUBS, sub('ghost', 'deleted')];
    expect(filterByCategory(withGhost, CATEGORIES, 'uncategorized').map((s) => s.id)).toEqual(['loose', 'ghost']);
  });

  it('does not change the list it was given, and a filtered list is not what totals should receive', () => {
    const copy = [...SUBS];
    filterByCategory(SUBS, CATEGORIES, { categoryId: 'cat-ai' });
    expect(SUBS).toEqual(copy);
  });
});
