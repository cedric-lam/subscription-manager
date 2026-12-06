// The reminders panel above the list [R3.4]: the 7-day tier first, then the 30-day tier (yearly plans only).
// When nothing qualifies it says so [R3.5].

import type { Reminder, Reminders } from '../domain/reminders.ts';
import { formatMoney } from '../domain/money.ts';
import { ReminderBadge } from './ReminderBadge.tsx';

function Group({ title, hint, items }: { title: string; hint: string; items: Reminder[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h3>{title}</h3>
      <p className="muted small">{hint}</p>
      <ul className="reminder-list">
        {items.map((reminder) => (
          <li key={reminder.subscription.id} className="reminder-item">
            <span>
              <strong>{reminder.subscription.name}</strong>{' '}
              <span className="muted">
                {formatMoney(reminder.subscription.priceMinor, reminder.subscription.currency)} on{' '}
                <time dateTime={reminder.renewalDate}>{reminder.renewalDate}</time>
              </span>
            </span>
            <ReminderBadge reminder={reminder} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RemindersPanel({ reminders }: { reminders: Reminders }) {
  const none = reminders.urgent.length === 0 && reminders.soon.length === 0;
  return (
    <section className="card" aria-labelledby="reminders-title">
      <h2 id="reminders-title">Reminders</h2>
      {none ? (
        <p className="muted">Nothing due soon.</p>
      ) : (
        <div className="reminder-groups">
          <Group title="Due within 7 days" hint="Monthly and yearly plans" items={reminders.urgent} />
          <Group title="Due within 30 days" hint="Yearly plans only" items={reminders.soon} />
        </div>
      )}
    </section>
  );
}
