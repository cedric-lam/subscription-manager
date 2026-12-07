// Validation for the add/edit form [R1.2 to R1.4, R6.7]. It returns one message per field,
// so the screen can show each error next to the right input. Backup import reuses it [R10.3].

import { isValidDate } from './dates.ts';
import { parsePrice } from './money.ts';
import { isCurrency } from './types.ts';
import type { Currency, Cycle, DateString, Status, Subscription } from './types.ts';

/** What the form holds. Text fields are strings exactly as typed. */
export interface SubscriptionFormValues {
  name: string;
  account: string;
  /** The price as typed, for example "1,588" or "219.99". */
  price: string;
  currency: string;
  cycle: string;
  renewalDate: string;
  status: string;
  /** Only used when the status is 'cancelled'. Empty means "use today" [R6.7]. */
  cancelledOn: string;
  /** '' means Uncategorized. */
  categoryId: string;
  notes: string;
}

export type SubscriptionField =
  | 'name'
  | 'account'
  | 'price'
  | 'currency'
  | 'cycle'
  | 'renewalDate'
  | 'status'
  | 'cancelledOn'
  | 'notes';

export type FieldErrors = Partial<Record<SubscriptionField, string>>;

export const MAX_NAME_LENGTH = 100;
export const MAX_ACCOUNT_LENGTH = 200;
export const MAX_NOTES_LENGTH = 2000;

export type SubscriptionValidation =
  | { ok: true; value: Omit<Subscription, 'id'> }
  | { ok: false; errors: FieldErrors };

export interface ValidateOptions {
  /** Today, for the default cancellation date. Passed in, never read from the clock. */
  today: DateString;
  /** The ids of categories that exist. An unknown category id becomes Uncategorized [R9.8]. */
  categoryIds: readonly string[];
}

export function validateSubscriptionForm(
  values: SubscriptionFormValues,
  options: ValidateOptions,
): SubscriptionValidation {
  const errors: FieldErrors = {};

  const name = values.name.trim();
  if (name === '') errors.name = 'Enter a name.';
  else if (name.length > MAX_NAME_LENGTH) errors.name = `Use at most ${MAX_NAME_LENGTH} characters.`;

  const currency: Currency | null = isCurrency(values.currency) ? values.currency : null;
  if (currency === null) errors.currency = 'Choose a currency.';

  // The price is checked against the chosen currency, because JPY has no decimals.
  let priceMinor = 0;
  if (currency !== null) {
    const parsed = parsePrice(values.price, currency);
    if (parsed.ok) priceMinor = parsed.minor;
    else errors.price = parsed.error;
  } else if (values.price.trim() === '') {
    errors.price = 'Enter a price.';
  }

  const cycle: Cycle | null = values.cycle === 'monthly' || values.cycle === 'yearly' ? values.cycle : null;
  if (cycle === null) errors.cycle = 'Choose monthly or yearly.';

  const renewalDate = values.renewalDate.trim();
  if (renewalDate === '') errors.renewalDate = 'Enter the next renewal date.';
  else if (!isValidDate(renewalDate)) errors.renewalDate = 'Enter a real date as YYYY-MM-DD.';

  const status: Status | null = values.status === 'active' || values.status === 'cancelled' ? values.status : null;
  if (status === null) errors.status = 'Choose active or cancelled.';

  let cancelledOn: DateString | undefined;
  if (status === 'cancelled') {
    const typed = values.cancelledOn.trim();
    if (typed === '') cancelledOn = options.today; // defaults to today [R6.7]
    else if (!isValidDate(typed)) errors.cancelledOn = 'Enter a real date as YYYY-MM-DD.';
    else cancelledOn = typed;
  }

  const account = values.account.trim();
  if (account.length > MAX_ACCOUNT_LENGTH) errors.account = `Use at most ${MAX_ACCOUNT_LENGTH} characters.`;

  const notes = values.notes.trim();
  if (notes.length > MAX_NOTES_LENGTH) errors.notes = `Use at most ${MAX_NOTES_LENGTH} characters.`;

  if (Object.keys(errors).length > 0 || currency === null || cycle === null || status === null) {
    return { ok: false, errors };
  }

  const categoryId = options.categoryIds.includes(values.categoryId) ? values.categoryId : null;
  const value: Omit<Subscription, 'id'> = {
    name,
    account,
    priceMinor,
    currency,
    cycle,
    renewalDate,
    status,
    categoryId,
    notes,
  };
  if (cancelledOn !== undefined) value.cancelledOn = cancelledOn;
  return { ok: true, value };
}
