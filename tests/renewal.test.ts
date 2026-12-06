import { describe, expect, it } from 'vitest';
import { daysBetween } from '../src/domain/dates.ts';
import { daysUntilRenewal, effectiveRenewal, followingRenewal } from '../src/domain/renewal.ts';
import type { RenewalInput } from '../src/domain/renewal.ts';

const TODAY = '2026-12-05';

const monthly = (renewalDate: string): RenewalInput => ({ renewalDate, cycle: 'monthly' });
const yearly = (renewalDate: string): RenewalInput => ({ renewalDate, cycle: 'yearly' });

describe('effectiveRenewal: dates that are not in the past', () => {
  it('keeps a future date unchanged (R2.4)', () => {
    expect(effectiveRenewal(monthly('2026-12-16'), TODAY)).toBe('2026-12-16');
    expect(effectiveRenewal(yearly('2027-08-24'), TODAY)).toBe('2027-08-24');
  });

  it('keeps a date that is today, which is 0 days away (R2.6)', () => {
    expect(effectiveRenewal(monthly(TODAY), TODAY)).toBe(TODAY);
    expect(daysUntilRenewal(monthly(TODAY), TODAY)).toBe(0);
  });

  it('matches the acceptance test list order and day counts (section A)', () => {
    expect(daysUntilRenewal(monthly('2026-12-16'), TODAY)).toBe(11);
    expect(daysUntilRenewal(monthly('2027-02-02'), TODAY)).toBe(59);
    expect(daysUntilRenewal(yearly('2027-08-24'), TODAY)).toBe(262);
    expect(daysUntilRenewal(yearly('2027-11-29'), TODAY)).toBe(359);
  });
});

describe('effectiveRenewal: rolling a past date forward (R2.4)', () => {
  it('rolls a monthly plan to the next month', () => {
    // The Turkey plan after its 2026-12-16 charge has passed
    expect(effectiveRenewal(monthly('2026-12-16'), '2026-12-17')).toBe('2027-01-16');
    expect(effectiveRenewal(monthly('2026-12-16'), '2027-01-16')).toBe('2027-01-16'); // renews today
    expect(effectiveRenewal(monthly('2026-12-16'), '2027-01-17')).toBe('2027-02-16');
  });

  it('rolls forward many months at once', () => {
    expect(effectiveRenewal(monthly('2026-01-10'), '2026-12-05')).toBe('2026-12-10');
    expect(effectiveRenewal(monthly('2024-03-15'), '2026-12-05')).toBe('2026-12-15');
    expect(effectiveRenewal(monthly('2024-03-15'), '2026-12-16')).toBe('2027-01-15');
  });

  it('rolls a yearly plan to the next year', () => {
    expect(effectiveRenewal(yearly('2027-08-24'), '2027-08-25')).toBe('2028-08-24');
    expect(effectiveRenewal(yearly('2024-08-24'), '2026-12-05')).toBe('2027-08-24');
    expect(effectiveRenewal(yearly('2024-12-05'), '2026-12-05')).toBe('2026-12-05'); // today
  });

  it('is fast and correct for a date entered a very long time ago', () => {
    expect(effectiveRenewal(monthly('1000-01-20'), TODAY)).toBe('2026-12-20');
    expect(effectiveRenewal(yearly('1000-06-01'), TODAY)).toBe('2027-06-01');
  });

  it('never changes the input (the stored date stays as entered)', () => {
    const sub = monthly('2026-01-10');
    const copy = { ...sub };
    effectiveRenewal(sub, TODAY);
    expect(sub).toEqual(copy);
  });

  it('always returns a date that is today or later, and less than one cycle away', () => {
    const anchors = ['2020-01-31', '2024-02-29', '2025-03-31', '2026-11-30', '2019-12-01'];
    const days = ['2026-12-05', '2027-02-28', '2028-02-29', '2028-03-01', '2030-01-31'];
    for (const anchor of anchors) {
      for (const today of days) {
        for (const cycle of ['monthly', 'yearly'] as const) {
          const date = effectiveRenewal({ renewalDate: anchor, cycle }, today);
          const gap = daysBetween(today, date);
          expect(gap).toBeGreaterThanOrEqual(0);
          expect(gap).toBeLessThanOrEqual(cycle === 'monthly' ? 31 : 366);
        }
      }
    }
  });
});

describe('effectiveRenewal: month-end anchors keep their day (R2.5)', () => {
  it('uses the last day of shorter months and returns to the 31st', () => {
    const sub = monthly('2027-01-31');
    expect(effectiveRenewal(sub, '2027-02-01')).toBe('2027-02-28');
    expect(effectiveRenewal(sub, '2027-03-01')).toBe('2027-03-31'); // not Mar 28: no drift
    expect(effectiveRenewal(sub, '2027-04-01')).toBe('2027-04-30');
    expect(effectiveRenewal(sub, '2027-05-01')).toBe('2027-05-31');
  });

  it('handles a leap year February', () => {
    expect(effectiveRenewal(monthly('2028-01-31'), '2028-02-01')).toBe('2028-02-29');
  });

  it('handles a 29 February yearly anchor', () => {
    const sub = yearly('2028-02-29');
    expect(effectiveRenewal(sub, '2028-03-01')).toBe('2029-02-28');
    expect(effectiveRenewal(sub, '2029-03-01')).toBe('2030-02-28');
    expect(effectiveRenewal(sub, '2032-02-01')).toBe('2032-02-29'); // a leap year again
  });

  it('handles an anchor on the 30th across February', () => {
    expect(effectiveRenewal(monthly('2026-11-30'), '2027-02-01')).toBe('2027-02-28');
    expect(effectiveRenewal(monthly('2026-11-30'), '2027-03-01')).toBe('2027-03-30');
  });
});

describe('followingRenewal: the "then ..." date (R2.8)', () => {
  it('gives 2027-01-16 for the Turkey plan, derived from the cycle and not stored (R2.7)', () => {
    expect(followingRenewal(monthly('2026-12-16'), TODAY)).toBe('2027-01-16');
  });

  it('follows the effective date once the anchor has passed', () => {
    expect(followingRenewal(monthly('2026-12-16'), '2026-12-17')).toBe('2027-02-16');
  });

  it('is a year later for yearly plans', () => {
    expect(followingRenewal(yearly('2027-08-24'), TODAY)).toBe('2028-08-24');
  });

  it('keeps month-end days from the anchor', () => {
    expect(followingRenewal(monthly('2027-01-31'), '2027-02-01')).toBe('2027-03-31');
  });
});

describe('invalid input', () => {
  it('throws instead of guessing', () => {
    expect(() => effectiveRenewal(monthly('2027-02-30'), TODAY)).toThrow();
    expect(() => effectiveRenewal(monthly('2026-12-16'), 'soon')).toThrow();
  });
});
