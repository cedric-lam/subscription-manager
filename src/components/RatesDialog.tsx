// The exchange-rates dialog [R5.2 to R5.4, R5.6]: "1 unit of the currency = N HKD". HKD is always 1 and cannot be edited.
// An empty field means "no rate", which the totals then flag instead of guessing [R4.8].

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { isValidDate } from '../domain/dates.ts';
import type { Currency, Rates } from '../domain/types.ts';
import { EDITABLE_CURRENCIES, parseRatesForm, ratesToFormValues } from '../ui/ratesForm.ts';
import type { RateFieldValues } from '../ui/ratesForm.ts';
import type { RatesInput } from '../state/actions.ts';
import { Modal } from './Modal.tsx';

interface RatesDialogProps {
  rates: Rates;
  /** Return null when saved, or messages to show next to the fields. */
  onSave: (input: RatesInput) => Partial<Record<Currency | 'updatedOn', string>> | null;
  onClose: () => void;
}

export function RatesDialog({ rates, onSave, onClose }: RatesDialogProps) {
  const [values, setValues] = useState<RateFieldValues>(() => ratesToFormValues(rates));
  const [errors, setErrors] = useState<Partial<Record<Currency | 'updatedOn', string>>>({});
  const base = useId();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseRatesForm(values);
    const next: Partial<Record<Currency | 'updatedOn', string>> = parsed.ok ? {} : { ...parsed.errors };
    if (!isValidDate(values.updatedOn)) next.updatedOn = 'Enter a real date as YYYY-MM-DD.';
    if (!parsed.ok || next.updatedOn) {
      setErrors(next);
      return;
    }
    const problems = onSave(parsed.input);
    if (problems) setErrors(problems);
  };

  return (
    <Modal title="Exchange rates" onClose={onClose} initialFocusId={`${base}-TRY`}>
      <form className="form" onSubmit={submit} noValidate>
        <p className="muted">
          Each rate says how many Hong Kong dollars one unit of the currency is worth. They are used only for the
          approximate HKD figures (≈). Your real prices are never changed. Nothing is fetched from the internet.
        </p>

        <div className="rates-table">
          <div className="rate-row">
            <span className="label">HKD</span>
            <span className="fixed-rate">1 (always, not editable)</span>
          </div>

          {EDITABLE_CURRENCIES.map((currency) => {
            const id = `${base}-${currency}`;
            const error = errors[currency];
            return (
              <div className="field" key={currency}>
                <label htmlFor={id}>1 {currency} = how many HKD?</label>
                <input
                  id={id}
                  type="text"
                  inputMode="decimal"
                  value={values[currency] ?? ''}
                  onChange={(e) => {
                    setValues((v) => ({ ...v, [currency]: e.target.value }));
                    setErrors((er) => ({ ...er, [currency]: undefined }));
                  }}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${id}-error` : `${id}-hint`}
                  autoComplete="off"
                />
                {error ? (
                  <span id={`${id}-error`} className="field-error" role="alert">
                    {error}
                  </span>
                ) : (
                  <span id={`${id}-hint`} className="field-hint">
                    {currency === 'TRY'
                      ? 'Placeholder estimate (about 0.157). Please check it and update it. Empty means no rate.'
                      : 'Empty means no rate. Totals will then say this currency is left out.'}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        <div className="field">
          <label htmlFor={`${base}-date`}>Rates last checked on</label>
          <input
            id={`${base}-date`}
            type="date"
            value={values.updatedOn}
            onChange={(e) => {
              setValues((v) => ({ ...v, updatedOn: e.target.value }));
              setErrors((er) => ({ ...er, updatedOn: undefined }));
            }}
            aria-invalid={errors.updatedOn ? true : undefined}
            aria-describedby={errors.updatedOn ? `${base}-date-error` : undefined}
          />
          {errors.updatedOn ? (
            <span id={`${base}-date-error`} className="field-error" role="alert">
              {errors.updatedOn}
            </span>
          ) : null}
        </div>

        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary">
            Save rates
          </button>
        </div>
      </form>
    </Modal>
  );
}
