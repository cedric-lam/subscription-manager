// The Graveyard view [R6]: the cancelled subscriptions, and the money no longer being spent.
// The summary is shown apart from the active totals and is never added to them [R6.8].

import { categoryLabel } from '../domain/categories.ts';
import type { PresentedTotals } from '../domain/totals.ts';
import type { Category, Subscription } from '../domain/types.ts';
import { countOf, incompleteNote, toLines } from '../ui/format.ts';
import { TombstoneCard } from './TombstoneCard.tsx';
import { TotalsBlock } from './TotalsCard.tsx';

interface GraveyardProps {
  /** Cancelled subscriptions, most recently cancelled first. */
  cancelled: Subscription[];
  categories: readonly Category[];
  /** The money no longer being spent, already rounded for display. */
  noLongerSpent: PresentedTotals;
  ratesUpdatedOn: string;
  onResurrect: (id: string) => void;
  onDelete: (id: string) => void;
}

export function Graveyard({ cancelled, categories, noLongerSpent, ratesUpdatedOn, onResurrect, onDelete }: GraveyardProps) {
  return (
    <section className="graveyard" aria-labelledby="graveyard-title">
      <div className="graveyard-header">
        <h2 id="graveyard-title">The Graveyard</h2>
        <p className="muted">Cancelled subscriptions rest here. They are not counted in any total on the Active view.</p>
      </div>

      {cancelled.length === 0 ? (
        <div className="graveyard-empty">
          <span className="ghost" aria-hidden="true">
            👻
          </span>
          <p>Nothing buried here yet.</p>
          <p className="muted">When you mark a subscription as cancelled, it will rest here.</p>
        </div>
      ) : (
        <>
          <section className="card graveyard-summary" aria-labelledby="no-longer-spent-title">
            <div className="card-title">
              <h3 id="no-longer-spent-title">No longer spent</h3>
              <span className="muted small">{countOf(noLongerSpent.count, 'cancelled subscription')}</span>
            </div>
            <div className="totals-grid">
              <TotalsBlock label="Per month" headingLevel={4} amounts={toLines(noLongerSpent.monthly)} approxMinor={noLongerSpent.monthlyApproxHKDMinor} />
              <TotalsBlock label="Per year" headingLevel={4} amounts={toLines(noLongerSpent.yearly)} approxMinor={noLongerSpent.yearlyApproxHKDMinor} />
            </div>
            {noLongerSpent.incomplete ? <p className="note-incomplete">{incompleteNote(noLongerSpent.missingRates)}</p> : null}
            <p className="muted small">
              ≈ is approximate. Rates as of <time dateTime={ratesUpdatedOn}>{ratesUpdatedOn}</time>. Yearly plans count as one twelfth per month.
            </p>
          </section>

          <ul className="graveyard-grid" aria-label="Cancelled subscriptions, most recently cancelled first">
            {cancelled.map((sub) => (
              <TombstoneCard
                key={sub.id}
                subscription={sub}
                categoryName={categoryLabel(sub, categories)}
                onResurrect={onResurrect}
                onDelete={onDelete}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
