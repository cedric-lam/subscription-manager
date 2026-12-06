// One row of the main list [R2.3]: name, account, category, price and cycle, effective next renewal
// with days remaining, the following charge as secondary text [R2.8], and the reminder badge [R3.4].

import type { ListRow } from '../domain/listing.ts';
import { daysText, priceWithCycle } from '../ui/format.ts';
import { ReminderBadge } from './ReminderBadge.tsx';

interface SubscriptionRowProps {
  row: ListRow;
  onEdit: (id: string) => void;
  onCancel: (id: string) => void;
  onDelete: (id: string) => void;
}

export function SubscriptionRow({ row, onEdit, onCancel, onDelete }: SubscriptionRowProps) {
  const { subscription: sub } = row;
  return (
    <li className="sub-row" data-subscription-id={sub.id}>
      <div className="sub-main">
        <span className="sub-name">{sub.name}</span>
        <div className="sub-meta">
          <span className="pill">{row.categoryName}</span>
          {sub.account ? <span className="muted small sub-account">{sub.account}</span> : null}
        </div>
        {sub.notes ? <span className="muted small">{sub.notes}</span> : null}
      </div>

      <div className="sub-when">
        <span className="sub-price">{priceWithCycle(sub.priceMinor, sub.currency, sub.cycle)}</span>
        <span>
          Renews <time dateTime={row.nextDate}>{row.nextDate}</time> ({daysText(row.daysUntil)})
        </span>
        <span className="muted small">
          then <time dateTime={row.followingDate}>{row.followingDate}</time>
        </span>
        {row.reminder ? <ReminderBadge reminder={row.reminder} /> : null}
      </div>

      <div className="sub-actions">
        <button type="button" className="btn btn-small" onClick={() => onEdit(sub.id)} aria-label={`Edit ${sub.name}`}>
          Edit
        </button>
        <button type="button" className="btn btn-small" onClick={() => onCancel(sub.id)} aria-label={`Mark ${sub.name} as cancelled`}>
          Mark cancelled
        </button>
        <button type="button" className="btn btn-small" onClick={() => onDelete(sub.id)} aria-label={`Delete ${sub.name}`}>
          Delete
        </button>
      </div>
    </li>
  );
}
