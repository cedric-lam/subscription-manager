// A reminder badge: an icon and words, so urgency never relies on colour alone [R3.4, R8.7].

import type { Reminder } from '../domain/reminders.ts';

export function ReminderBadge({ reminder }: { reminder: Reminder }) {
  const urgent = reminder.tier === 'urgent';
  return (
    <span className={`badge ${urgent ? 'badge-urgent' : 'badge-soon'}`}>
      <span aria-hidden="true">{urgent ? '⚠' : '⏰'}</span>
      <span>{reminder.label}</span>
      <span className="visually-hidden">{urgent ? ' (within 7 days)' : ' (within 30 days)'}</span>
    </span>
  );
}
