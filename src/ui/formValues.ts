// Moving between a stored subscription and the text fields of the add/edit form.

import { minorToInputString } from '../domain/money.ts';
import type { Subscription } from '../domain/types.ts';
import type { FieldErrors, SubscriptionField, SubscriptionFormValues } from '../domain/validation.ts';

/** A blank form for "Add subscription". The renewal date is left empty on purpose, so no date is saved by accident. */
export function emptyFormValues(defaults: Partial<SubscriptionFormValues> = {}): SubscriptionFormValues {
  return {
    name: '',
    account: '',
    price: '',
    currency: 'HKD',
    cycle: 'monthly',
    renewalDate: '',
    status: 'active',
    cancelledOn: '',
    categoryId: '',
    notes: '',
    ...defaults,
  };
}

/** The form filled in from a stored subscription. The price becomes plain text such as "219.99". */
export function formValuesFromSubscription(sub: Subscription): SubscriptionFormValues {
  return {
    name: sub.name,
    account: sub.account,
    price: minorToInputString(sub.priceMinor, sub.currency),
    currency: sub.currency,
    cycle: sub.cycle,
    renewalDate: sub.renewalDate,
    status: sub.status,
    cancelledOn: sub.cancelledOn ?? '',
    categoryId: sub.categoryId ?? '',
    notes: sub.notes,
  };
}

/** The order the fields appear in the form, so focus can go to the first one with an error. */
export const FIELD_ORDER: readonly SubscriptionField[] = [
  'name',
  'account',
  'price',
  'currency',
  'cycle',
  'renewalDate',
  'status',
  'cancelledOn',
  'notes',
];

export function firstFieldWithError(errors: FieldErrors): SubscriptionField | null {
  return FIELD_ORDER.find((field) => errors[field] !== undefined) ?? null;
}
