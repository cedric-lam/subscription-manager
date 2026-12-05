// The main list of active subscriptions, soonest renewal first [R2.1].

import type { ListRow } from '../domain/listing.ts';
import { SubscriptionRow } from './SubscriptionRow.tsx';

interface SubscriptionListProps {
  rows: ListRow[];
  /** Why the list may be empty: there are none at all, or a filter hides them. */
  emptyMessage: string;
  onEdit: (id: string) => void;
  onCancel: (id: string) => void;
  onDelete: (id: string) => void;
}

export function SubscriptionList({ rows, emptyMessage, onEdit, onCancel, onDelete }: SubscriptionListProps) {
  if (rows.length === 0) return <p className="empty">{emptyMessage}</p>;
  return (
    <ul className="sub-list" aria-label="Active subscriptions, soonest renewal first">
      {rows.map((row) => (
        <SubscriptionRow key={row.subscription.id} row={row} onEdit={onEdit} onCancel={onCancel} onDelete={onDelete} />
      ))}
    </ul>
  );
}
