// Filter chips above the list [R9.18]: All, each category, Uncategorized. The filter changes only which rows the list
// shows. Reminders, totals and subtotals never receive a filtered list.

import { UNCATEGORIZED_LABEL } from '../domain/categories.ts';
import type { CategoryFilter as Filter } from '../domain/categories.ts';
import type { Category } from '../domain/types.ts';

interface CategoryFilterProps {
  categories: readonly Category[];
  /** Whether any active subscription is Uncategorized. The chip is only shown then. */
  hasUncategorized: boolean;
  value: Filter;
  onChange: (filter: Filter) => void;
}

const same = (a: Filter, b: Filter): boolean =>
  typeof a === 'string' || typeof b === 'string'
    ? a === b
    : a.categoryId === b.categoryId;

export function CategoryFilter({ categories, hasUncategorized, value, onChange }: CategoryFilterProps) {
  const chip = (label: string, filter: Filter, key: string) => (
    <button key={key} type="button" className="chip" aria-pressed={same(value, filter)} onClick={() => onChange(filter)}>
      {label}
    </button>
  );
  return (
    <div className="chips" role="group" aria-label="Filter the list by category">
      {chip('All', 'all', 'all')}
      {categories.map((c) => chip(c.name, { categoryId: c.id }, c.id))}
      {hasUncategorized ? chip(UNCATEGORIZED_LABEL, 'uncategorized', 'uncategorized') : null}
    </div>
  );
}
