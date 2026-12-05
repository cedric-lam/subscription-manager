// One cancelled subscription in the Graveyard [R6.3]: name, account, category, last price and cycle,
// cancellation date and notes. The tombstone look is decoration only (graveyard.css): everything inside is plain text.

import type { Subscription } from '../domain/types.ts';
import { priceWithCycle } from '../ui/format.ts';

interface TombstoneCardProps {
  subscription: Subscription;
  /** The category name, or "Uncategorized". */
  categoryName: string;
  onResurrect: (id: string) => void;
  onDelete: (id: string) => void;
}

export function TombstoneCard({ subscription: sub, categoryName, onResurrect, onDelete }: TombstoneCardProps) {
  return (
    <li className="tombstone" data-subscription-id={sub.id}>
      <p className="tombstone-rip">Rest in peace</p>
      <h3 className="tombstone-name">{sub.name}</h3>

      <p className="tombstone-dates muted">
        {sub.cancelledOn ? (
          <>
            Cancelled on <time dateTime={sub.cancelledOn}>{sub.cancelledOn}</time>
          </>
        ) : (
          'Cancelled (date unknown)'
        )}
      </p>

      <p className="tombstone-price">
        Last price: {priceWithCycle(sub.priceMinor, sub.currency, sub.cycle)}
      </p>

      <div className="sub-meta">
        <span className="pill">{categoryName}</span>
      </div>
      {sub.account ? <p className="tombstone-account muted small">{sub.account}</p> : null}
      {sub.notes ? <p className="tombstone-notes small">{sub.notes}</p> : null}

      <div className="tombstone-actions">
        <button type="button" className="btn btn-primary btn-small" onClick={() => onResurrect(sub.id)} aria-label={`Resurrect ${sub.name}`}>
          Resurrect
        </button>
        <button type="button" className="btn btn-small" onClick={() => onDelete(sub.id)} aria-label={`Delete ${sub.name} forever`}>
          Delete forever
        </button>
      </div>
    </li>
  );
}
