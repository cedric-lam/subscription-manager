// One cancelled subscription on the Naughty List [R6.3]: name, account, category, last price and cycle,
// cancellation date and notes, as a gift tag. The ribbon, rounded corners and punched hole are decoration only
// (christmas.css). Everything inside is plain text.

import type { Subscription } from '../domain/types.ts';
import { priceWithCycle } from '../ui/format.ts';

interface GiftTagCardProps {
  subscription: Subscription;
  /** The category name, or "Uncategorized". */
  categoryName: string;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
}

export function GiftTagCard({ subscription: sub, categoryName, onRestore, onDelete }: GiftTagCardProps) {
  return (
    <li className="gift-tag" data-subscription-id={sub.id}>
      <span className="gift-tag-ribbon" aria-hidden="true" />
      <h3 className="gift-tag-name">{sub.name}</h3>

      <p className="gift-tag-dates muted">
        {sub.cancelledOn ? (
          <>
            Cancelled on <time dateTime={sub.cancelledOn}>{sub.cancelledOn}</time>
          </>
        ) : (
          'Cancelled (date unknown)'
        )}
      </p>

      <p className="gift-tag-price">Last price: {priceWithCycle(sub.priceMinor, sub.currency, sub.cycle)}</p>

      <div className="sub-meta">
        <span className="pill">{categoryName}</span>
      </div>
      {sub.account ? <p className="gift-tag-account muted small">{sub.account}</p> : null}
      {sub.notes ? <p className="gift-tag-notes small">{sub.notes}</p> : null}

      <div className="gift-tag-actions">
        <button type="button" className="btn btn-primary btn-small" onClick={() => onRestore(sub.id)} aria-label={`Restore ${sub.name}`}>
          Restore
        </button>
        <button type="button" className="btn btn-small" onClick={() => onDelete(sub.id)} aria-label={`Delete ${sub.name} forever`}>
          Delete forever
        </button>
      </div>
    </li>
  );
}
