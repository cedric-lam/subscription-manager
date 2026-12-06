// Monthly and yearly totals [R4.1, R4.2, R4.8, R4.9]. TotalsBlock is shared with the category subtotals, so the overall
// total and every category subtotal read the same way.

import type { PresentedTotals } from '../domain/totals.ts';
import { approxHKD, incompleteNote, toLines } from '../ui/format.ts';

export function TotalsBlock({ label, amounts, approxMinor, headingLevel = 3 }: {
  label: string;
  amounts: Array<{ currency: string; text: string }>;
  approxMinor: number;
  headingLevel?: 3 | 4;
}) {
  const Heading = `h${headingLevel}` as 'h3' | 'h4';
  return (
    <div className="totals-block">
      <Heading className="totals-label">{label}</Heading>
      {amounts.length === 0 ? (
        <span className="muted">none</span>
      ) : (
        <ul className="amount-list">
          {amounts.map((a) => (
            <li key={a.currency} className="amount">
              {a.text}
            </li>
          ))}
        </ul>
      )}
      <span className="amount-approx">{approxHKD(approxMinor)}</span>
    </div>
  );
}

interface TotalsCardProps {
  totals: PresentedTotals;
  /** The date the exchange rates were last checked [R4.9]. */
  ratesUpdatedOn: string;
  onEditRates: () => void;
}

export function TotalsCard({ totals, ratesUpdatedOn, onEditRates }: TotalsCardProps) {
  return (
    <section className="card" aria-labelledby="totals-title">
      <div className="card-title">
        <h2 id="totals-title">Spending</h2>
        <span className="muted small">{totals.count === 1 ? '1 active subscription' : `${totals.count} active subscriptions`}</span>
      </div>

      {totals.count === 0 ? (
        <p className="muted">No active subscriptions, so nothing is being spent.</p>
      ) : (
        <div className="totals-grid">
          <TotalsBlock label="Per month" amounts={toLines(totals.monthly)} approxMinor={totals.monthlyApproxHKDMinor} />
          <TotalsBlock label="Per year" amounts={toLines(totals.yearly)} approxMinor={totals.yearlyApproxHKDMinor} />
        </div>
      )}

      {totals.incomplete ? (
        <p className="note-incomplete" role="status">
          {incompleteNote(totals.missingRates)}
        </p>
      ) : null}

      <div className="rates-line muted small">
        <span>
          ≈ is approximate. Rates as of <time dateTime={ratesUpdatedOn}>{ratesUpdatedOn}</time>.
        </span>
        <button type="button" className="btn btn-link" onClick={onEditRates}>
          Edit rates
        </button>
      </div>
      <p className="muted small">Yearly plans count as one twelfth per month.</p>
    </section>
  );
}
