// The rates dialog: moving between stored exchange rates and the text typed into its fields [R5.2 to R5.4].

import { CURRENCIES } from '../domain/types.ts';
import type { Currency, Rates } from '../domain/types.ts';
import type { RatesInput } from '../state/actions.ts';

/** Currencies the user can edit. HKD is always 1 and has no field [R5.2]. */
export const EDITABLE_CURRENCIES: readonly Currency[] = CURRENCIES.filter((c) => c !== 'HKD');

export type RateFieldValues = Partial<Record<Currency, string>> & { updatedOn: string };

/** Text for each field. A currency with no rate gets an empty field. */
export function ratesToFormValues(rates: Rates): RateFieldValues {
  const values: RateFieldValues = { updatedOn: rates.updatedOn };
  for (const currency of EDITABLE_CURRENCIES) {
    const rate = rates.perUnitHKD[currency];
    values[currency] = rate === undefined ? '' : String(rate);
  }
  return values;
}

export type RateTextResult = { ok: true; value: number | null } | { ok: false; error: string };

/** One typed rate. Empty means "no rate" (null). Otherwise a plain decimal number above zero. */
export function parseRateText(text: string): RateTextResult {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (!/^\d*\.?\d+$/.test(trimmed) && !/^\d+\.$/.test(trimmed)) {
    return { ok: false, error: 'Enter a number such as 0.157, or leave it empty.' };
  }
  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0) return { ok: false, error: 'The rate must be more than zero.' };
  return { ok: true, value };
}

export type RatesFormResult =
  | { ok: true; input: RatesInput }
  | { ok: false; errors: Partial<Record<Currency, string>> };

/** Turn the whole form into the input the rates action expects, or per-currency error messages. */
export function parseRatesForm(values: RateFieldValues): RatesFormResult {
  const errors: Partial<Record<Currency, string>> = {};
  const perUnitHKD: RatesInput['perUnitHKD'] = {};
  for (const currency of EDITABLE_CURRENCIES) {
    const parsed = parseRateText(values[currency] ?? '');
    if (parsed.ok) perUnitHKD[currency] = parsed.value;
    else errors[currency] = parsed.error;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, input: { perUnitHKD, updatedOn: values.updatedOn } };
}
