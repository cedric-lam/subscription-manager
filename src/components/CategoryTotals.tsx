// The "By category" subtotals [R9.9 to R9.16]. One card per category (and Uncategorized when it has active
// subscriptions), using the same money rules and the same display as the overall total.

import type { CategoryTotalsRow } from '../domain/totals.ts';
import { presentTotals } from '../domain/totals.ts';
import { UNCATEGORIZED_LABEL } from '../domain/categories.ts';
import { countOf, incompleteNote, toLines } from '../ui/format.ts';
import { TotalsBlock } from './TotalsCard.tsx';

export function CategoryTotals({ rows }: { rows: CategoryTotalsRow[] }) {
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby="by-category-title" className="categories-section">
      <div className="section-title">
        <h2 id="by-category-title">By category</h2>
        <span className="muted small">Cancelled subscriptions are not counted.</span>
      </div>
      <ul className="categories-grid">
        {rows.map((row) => {
          const name = row.category?.name ?? UNCATEGORIZED_LABEL;
          const shown = presentTotals(row.totals);
          const empty = shown.count === 0;
          return (
            <li key={row.category?.id ?? 'uncategorized'} className="card" data-category={name}>
              <div className="card-title">
                <h3>{name}</h3>
                <span className="muted small">{countOf(shown.count, 'subscription')}</span>
              </div>
              {empty ? (
                <p className="muted">No active subscriptions</p>
              ) : (
                <div className="totals-grid">
                  <TotalsBlock label="Per month" headingLevel={4} amounts={toLines(shown.monthly)} approxMinor={shown.monthlyApproxHKDMinor} />
                  <TotalsBlock label="Per year" headingLevel={4} amounts={toLines(shown.yearly)} approxMinor={shown.yearlyApproxHKDMinor} />
                </div>
              )}
              {shown.incomplete ? <p className="note-incomplete">{incompleteNote(shown.missingRates)}</p> : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
