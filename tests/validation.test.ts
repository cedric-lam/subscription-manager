import { describe, expect, it } from 'vitest';
import { validateSubscriptionForm } from '../src/domain/validation.ts';
import type { SubscriptionFormValues } from '../src/domain/validation.ts';

const OPTIONS = { today: '2026-12-05', categoryIds: ['cat-ai', 'cat-software'] };

function form(overrides: Partial<SubscriptionFormValues> = {}): SubscriptionFormValues {
  return {
    name: 'Google AI Pro (Turkey)',
    account: 'demo.tr@example.com',
    price: '219.99',
    currency: 'TRY',
    cycle: 'monthly',
    renewalDate: '2026-12-16',
    status: 'active',
    cancelledOn: '',
    categoryId: 'cat-ai',
    notes: 'Next charges: 2026-12-16 and 2027-01-16',
    ...overrides,
  };
}

function errorsOf(values: SubscriptionFormValues) {
  const result = validateSubscriptionForm(values, OPTIONS);
  if (result.ok) throw new Error('expected validation to fail');
  return result.errors;
}

describe('validateSubscriptionForm: a valid form', () => {
  it('produces a subscription with the price as integer minor units (R1.7)', () => {
    const result = validateSubscriptionForm(form(), OPTIONS);
    expect(result).toEqual({
      ok: true,
      value: {
        name: 'Google AI Pro (Turkey)',
        account: 'demo.tr@example.com',
        priceMinor: 21999,
        currency: 'TRY',
        cycle: 'monthly',
        renewalDate: '2026-12-16',
        status: 'active',
        categoryId: 'cat-ai',
        notes: 'Next charges: 2026-12-16 and 2027-01-16',
      },
    });
  });

  it('allows an empty account, category and notes (R1.2)', () => {
    const result = validateSubscriptionForm(form({ account: '', categoryId: '', notes: '' }), OPTIONS);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.account).toBe('');
      expect(result.value.categoryId).toBeNull();
      expect(result.value.notes).toBe('');
    }
  });

  it('trims the name, account and notes', () => {
    const result = validateSubscriptionForm(form({ name: '  X Premium  ', account: ' @demo_user ', notes: ' hi ' }), OPTIONS);
    expect(result.ok && result.value.name).toBe('X Premium');
    expect(result.ok && result.value.account).toBe('@demo_user');
    expect(result.ok && result.value.notes).toBe('hi');
  });

  it('turns an unknown category id into Uncategorized (R9.8)', () => {
    const result = validateSubscriptionForm(form({ categoryId: 'deleted-category' }), OPTIONS);
    expect(result.ok && result.value.categoryId).toBeNull();
  });

  it('does not set cancelledOn for an active subscription', () => {
    const result = validateSubscriptionForm(form({ cancelledOn: '2026-01-01' }), OPTIONS);
    expect(result.ok && 'cancelledOn' in result.value).toBe(false);
  });
});

describe('validateSubscriptionForm: required fields (R1.2)', () => {
  it('requires a name', () => {
    expect(errorsOf(form({ name: '' })).name).toBeDefined();
    expect(errorsOf(form({ name: '   ' })).name).toBeDefined();
  });

  it('requires a price, a currency, a cycle, a renewal date and a status', () => {
    const errors = errorsOf(form({ price: '', currency: '', cycle: '', renewalDate: '', status: '' }));
    expect(Object.keys(errors).sort()).toEqual(['currency', 'cycle', 'price', 'renewalDate', 'status']);
  });
});

describe('validateSubscriptionForm: price errors sit on the price field (R1.3)', () => {
  for (const bad of ['', 'abc', '0', '0.00', '-5', '1.234']) {
    it(`refuses "${bad}"`, () => {
      const errors = errorsOf(form({ price: bad }));
      expect(errors.price).toBeDefined();
      expect(Object.keys(errors)).toEqual(['price']);
    });
  }

  it('checks decimals against the chosen currency', () => {
    expect(validateSubscriptionForm(form({ currency: 'JPY', price: '1500' }), OPTIONS).ok).toBe(true);
    expect(errorsOf(form({ currency: 'JPY', price: '1500.5' })).price).toBeDefined();
  });

  it('refuses an unknown currency and says so', () => {
    const errors = errorsOf(form({ currency: 'XYZ' }));
    expect(errors.currency).toBeDefined();
  });
});

describe('validateSubscriptionForm: dates (R1.4)', () => {
  it('refuses an empty renewal date', () => {
    expect(errorsOf(form({ renewalDate: '' })).renewalDate).toBeDefined();
  });

  it('refuses a date that does not exist, such as 2027-02-30', () => {
    const errors = errorsOf(form({ renewalDate: '2027-02-30' }));
    expect(errors.renewalDate).toBeDefined();
    expect(Object.keys(errors)).toEqual(['renewalDate']);
  });

  it('refuses a wrongly formatted date', () => {
    expect(errorsOf(form({ renewalDate: '16/12/2026' })).renewalDate).toBeDefined();
  });

  it('accepts a renewal date in the past, since it rolls forward (R2.4)', () => {
    expect(validateSubscriptionForm(form({ renewalDate: '2020-01-31' }), OPTIONS).ok).toBe(true);
  });
});

describe('validateSubscriptionForm: cancelled status (R6.7)', () => {
  it('defaults the cancellation date to today', () => {
    const result = validateSubscriptionForm(form({ status: 'cancelled', cancelledOn: '' }), OPTIONS);
    expect(result.ok && result.value.cancelledOn).toBe('2026-12-05');
  });

  it('keeps a cancellation date the user typed', () => {
    const result = validateSubscriptionForm(form({ status: 'cancelled', cancelledOn: '2026-11-20' }), OPTIONS);
    expect(result.ok && result.value.cancelledOn).toBe('2026-11-20');
  });

  it('refuses an invalid cancellation date', () => {
    expect(errorsOf(form({ status: 'cancelled', cancelledOn: '2026-02-30' })).cancelledOn).toBeDefined();
  });
});

describe('validateSubscriptionForm: length limits', () => {
  it('reports each overlong field on its own field', () => {
    const errors = errorsOf(form({ name: 'n'.repeat(101), account: 'a'.repeat(201), notes: 'x'.repeat(2001) }));
    expect(Object.keys(errors).sort()).toEqual(['account', 'name', 'notes']);
  });
});

describe('validateSubscriptionForm: reports every problem at once', () => {
  it('returns all errors together so the user can fix them in one go', () => {
    const errors = errorsOf(form({ name: '', price: 'x', renewalDate: '2027-02-30' }));
    expect(Object.keys(errors).sort()).toEqual(['name', 'price', 'renewalDate']);
  });
});
