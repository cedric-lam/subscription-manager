// The add/edit form [R1.1 to R1.5, R1.8, R6.7, R9.7]. Every field has a visible label. Errors appear next to the field,
// and focus moves to the first field with an error after a failed save [R8.4]. Closing the dialog discards the edits.

import { useId, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { UNCATEGORIZED_LABEL } from '../domain/categories.ts';
import { CURRENCIES } from '../domain/types.ts';
import type { Category } from '../domain/types.ts';
import type { FieldErrors, SubscriptionField, SubscriptionFormValues } from '../domain/validation.ts';
import { firstFieldWithError } from '../ui/formValues.ts';
import { Modal } from './Modal.tsx';

interface SubscriptionFormProps {
  /** "Add subscription" or "Edit subscription". */
  title: string;
  initial: SubscriptionFormValues;
  categories: readonly Category[];
  /** Return null when saved (the dialog then closes), or the field errors to show. */
  onSubmit: (values: SubscriptionFormValues) => FieldErrors | null;
  onClose: () => void;
  /** Where focus goes if saving removes the button that opened the form (an edit that moves the row away). See Modal. */
  fallbackFocusId?: string;
}

export function SubscriptionForm({ title, initial, categories, onSubmit, onClose, fallbackFocusId }: SubscriptionFormProps) {
  const [values, setValues] = useState<SubscriptionFormValues>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const base = useId();
  const fieldId = (field: string) => `${base}-${field}`;
  const formRef = useRef<HTMLFormElement>(null);

  const set = <K extends keyof SubscriptionFormValues>(key: K, value: SubscriptionFormValues[K]) => {
    setValues((current) => ({ ...current, [key]: value }));
    // Editing a field clears its own error, so a stale message never sits next to a fixed value.
    if (key in errors) setErrors((current) => ({ ...current, [key]: undefined }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const result = onSubmit(values);
    if (result) {
      setErrors(result);
      // The fields are already on the page, so focus the first one with an error right away [R8.4].
      const first = firstFieldWithError(result);
      if (first) formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
    }
  };

  /** Props shared by every input: id, error link and invalid state. */
  const common = (field: SubscriptionField) => ({
    id: fieldId(field),
    'data-field': field,
    'aria-invalid': errors[field] ? (true as const) : undefined,
    'aria-describedby': errors[field] ? `${fieldId(field)}-error` : undefined,
  });

  const error = (field: SubscriptionField) =>
    errors[field] ? (
      <span id={`${fieldId(field)}-error`} className="field-error" role="alert">
        {errors[field]}
      </span>
    ) : null;

  return (
    <Modal title={title} onClose={onClose} initialFocusId={fieldId('name')} {...(fallbackFocusId ? { fallbackFocusId } : {})}>
      <form ref={formRef} className="form" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor={fieldId('name')}>Name</label>
          <input {...common('name')} type="text" value={values.name} onChange={(e) => set('name', e.target.value)} autoComplete="off" />
          {error('name')}
        </div>

        <div className="field">
          <label htmlFor={fieldId('account')}>Account or email (optional)</label>
          <input {...common('account')} type="text" value={values.account} onChange={(e) => set('account', e.target.value)} autoComplete="off" />
          {error('account')}
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor={fieldId('price')}>Price</label>
            <input
              {...common('price')}
              type="text"
              inputMode="decimal"
              value={values.price}
              onChange={(e) => set('price', e.target.value)}
              autoComplete="off"
            />
            {error('price')}
          </div>
          <div className="field">
            <label htmlFor={fieldId('currency')}>Currency</label>
            <select {...common('currency')} value={values.currency} onChange={(e) => set('currency', e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {error('currency')}
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor={fieldId('cycle')}>Billing cycle</label>
            <select {...common('cycle')} value={values.cycle} onChange={(e) => set('cycle', e.target.value)}>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
            </select>
            {error('cycle')}
          </div>
          <div className="field">
            <label htmlFor={fieldId('renewalDate')}>Next renewal date</label>
            <input {...common('renewalDate')} type="date" value={values.renewalDate} onChange={(e) => set('renewalDate', e.target.value)} />
            {error('renewalDate')}
          </div>
        </div>

        <div className="field-row">
          <div className="field">
            <label htmlFor={fieldId('status')}>Status</label>
            <select {...common('status')} value={values.status} onChange={(e) => set('status', e.target.value)}>
              <option value="active">Active</option>
              <option value="cancelled">Cancelled</option>
            </select>
            {error('status')}
          </div>
          <div className="field">
            <label htmlFor={`${base}-category`}>Category</label>
            <select id={`${base}-category`} value={values.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
              <option value="">{UNCATEGORIZED_LABEL}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {values.status === 'cancelled' ? (
          <div className="field">
            <label htmlFor={fieldId('cancelledOn')}>Cancelled on</label>
            <input {...common('cancelledOn')} type="date" value={values.cancelledOn} onChange={(e) => set('cancelledOn', e.target.value)} />
            <span className="field-hint">Leave empty to use today.</span>
            {error('cancelledOn')}
          </div>
        ) : null}

        <div className="field">
          <label htmlFor={fieldId('notes')}>Notes (optional)</label>
          <textarea {...common('notes')} value={values.notes} onChange={(e) => set('notes', e.target.value)} />
          {error('notes')}
        </div>

        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
