import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { minorToInputString, parsePrice } from '../src/domain/money.ts';
import { validateSubscriptionForm } from '../src/domain/validation.ts';
import {
  amountLines,
  approxHKD,
  countOf,
  daysText,
  incompleteNote,
  joinCurrencies,
  priceWithCycle,
} from '../src/ui/format.ts';
import { emptyFormValues, firstFieldWithError, formValuesFromSubscription } from '../src/ui/formValues.ts';
import {
  EDITABLE_CURRENCIES,
  parseRatesForm,
  parseRateText,
  ratesToFormValues,
} from '../src/ui/ratesForm.ts';
import { CURRENCIES } from '../src/domain/types.ts';

describe('minorToInputString', () => {
  it('writes minor units as plain decimal text with no float error', () => {
    expect(minorToInputString(21999, 'TRY')).toBe('219.99');
    expect(minorToInputString(158800, 'HKD')).toBe('1588.00');
    expect(minorToInputString(5, 'HKD')).toBe('0.05');
    expect(minorToInputString(100, 'HKD')).toBe('1.00');
    expect(minorToInputString(1500, 'JPY')).toBe('1500');
    expect(minorToInputString(0, 'HKD')).toBe('0.00');
  });

  it('round-trips through parsePrice for many values and currencies', () => {
    // JPY has no decimals, so its largest allowed price (10,000,000) is a smaller minor number than for 2-decimal currencies.
    const values: Record<'HKD' | 'TRY' | 'JPY', number[]> = {
      HKD: [1, 7, 99, 100, 101, 1234, 21999, 158800, 99999999],
      TRY: [1, 7, 99, 100, 101, 1234, 21999, 158800, 99999999],
      JPY: [1, 7, 99, 100, 101, 1234, 21999, 158800, 9999999],
    };
    for (const currency of ['HKD', 'TRY', 'JPY'] as const) {
      for (const minor of values[currency]) {
        const text = minorToInputString(minor, currency);
        const parsed = parsePrice(text, currency);
        expect(parsed).toEqual({ ok: true, minor });
      }
    }
  });
});

describe('format', () => {
  it('prices with the cycle (R2.3)', () => {
    expect(priceWithCycle(21999, 'TRY', 'monthly')).toBe('₺219.99 / month');
    expect(priceWithCycle(158800, 'HKD', 'yearly')).toBe('HK$1,588.00 / year');
  });

  it('describes days in words (R2.6)', () => {
    expect(daysText(0)).toBe('today');
    expect(daysText(1)).toBe('tomorrow');
    expect(daysText(11)).toBe('in 11 days');
  });

  it('marks approximate amounts (R4.9)', () => {
    expect(approxHKD(553598)).toBe('≈ HK$5,535.98');
  });

  it('lists amounts per original currency (R4.2)', () => {
    expect(amountLines([{ currency: 'HKD', minor: 41733 }, { currency: 'TRY', minor: 21999 }])).toEqual(['HK$417.33', '₺219.99']);
  });

  it('names missing rates in plain words (R4.8)', () => {
    expect(joinCurrencies(['TRY'])).toBe('TRY');
    expect(joinCurrencies(['TRY', 'USD'])).toBe('TRY and USD');
    expect(joinCurrencies(['TRY', 'USD', 'EUR'])).toBe('TRY, USD and EUR');
    expect(incompleteNote(['TRY'])).toBe('No exchange rate for TRY, so the HKD figure leaves it out.');
    expect(incompleteNote(['TRY', 'USD'])).toBe('No exchange rate for TRY and USD, so the HKD figure leaves them out.');
  });

  it('counts with the right plural', () => {
    expect(countOf(1, 'subscription')).toBe('1 subscription');
    expect(countOf(0, 'subscription')).toBe('0 subscriptions');
    expect(countOf(3, 'subscription')).toBe('3 subscriptions');
  });
});

describe('form values', () => {
  it('a blank form leaves the renewal date empty on purpose and starts as active, monthly, HKD, Uncategorized', () => {
    expect(emptyFormValues()).toMatchObject({ name: '', price: '', renewalDate: '', status: 'active', cycle: 'monthly', currency: 'HKD', categoryId: '' });
  });

  it('turns every seed subscription into form text and back to the identical subscription (edit then save changes nothing)', () => {
    const categoryIds = exampleSeed.categories.map((c) => c.id);
    for (const sub of exampleSeed.subscriptions) {
      const result = validateSubscriptionForm(formValuesFromSubscription(sub), { today: '2026-12-05', categoryIds });
      expect(result.ok).toBe(true);
      if (result.ok) expect({ id: sub.id, ...result.value }).toEqual(sub);
    }
  });

  it('shows the price as plain text, an unset category as empty, and a cancellation date when there is one', () => {
    const sub = { ...exampleSeed.subscriptions[0]!, categoryId: null, status: 'cancelled' as const, cancelledOn: '2026-12-05' };
    const values = formValuesFromSubscription(sub);
    expect(values.price).toBe('219.99');
    expect(values.categoryId).toBe('');
    expect(values.cancelledOn).toBe('2026-12-05');
  });

  it('finds the first field with an error in form order', () => {
    expect(firstFieldWithError({ renewalDate: 'x', price: 'y' })).toBe('price');
    expect(firstFieldWithError({ notes: 'x', name: 'y' })).toBe('name');
    expect(firstFieldWithError({})).toBeNull();
  });
});

describe('rates form (R5.2 to R5.4)', () => {
  it('has a field for every currency except HKD', () => {
    expect(EDITABLE_CURRENCIES).toEqual(CURRENCIES.filter((c) => c !== 'HKD'));
    expect(EDITABLE_CURRENCIES).not.toContain('HKD');
  });

  it('shows stored rates as text and a missing rate as an empty field', () => {
    const values = ratesToFormValues(exampleSeed.rates);
    expect(values.TRY).toBe('0.157');
    expect(values.USD).toBe('');
    expect(values.updatedOn).toBe('2026-12-05');
  });

  it('parses a typed rate, and empty as "no rate"', () => {
    expect(parseRateText('0.157')).toEqual({ ok: true, value: 0.157 });
    expect(parseRateText(' 7.8 ')).toEqual({ ok: true, value: 7.8 });
    expect(parseRateText('1')).toEqual({ ok: true, value: 1 });
    expect(parseRateText('.5')).toEqual({ ok: true, value: 0.5 });
    expect(parseRateText('')).toEqual({ ok: true, value: null });
    expect(parseRateText('   ')).toEqual({ ok: true, value: null });
  });

  it('refuses zero, negatives, text, exponents and commas', () => {
    for (const bad of ['0', '0.0', '-1', 'abc', '1e2', '1,5', '0.1.2', '0x10', 'NaN', 'Infinity']) {
      expect(parseRateText(bad).ok).toBe(false);
    }
  });

  it('turns the whole form into the action input, or names the bad currencies', () => {
    const ok = parseRatesForm({ ...ratesToFormValues(exampleSeed.rates), TRY: '0.2', USD: '7.8' });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.input.perUnitHKD.TRY).toBe(0.2);
      expect(ok.input.perUnitHKD.USD).toBe(7.8);
      expect(ok.input.perUnitHKD.EUR).toBeNull();
      expect(ok.input.updatedOn).toBe('2026-12-05');
    }

    const bad = parseRatesForm({ ...ratesToFormValues(exampleSeed.rates), TRY: 'abc', GBP: '0' });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(['GBP', 'TRY']);
  });
});
