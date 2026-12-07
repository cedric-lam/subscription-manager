import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  daysBetween,
  daysInMonth,
  isLeapYear,
  isValidDate,
  parseDate,
  todayString,
} from '../src/domain/dates.ts';

describe('isValidDate', () => {
  it('accepts real calendar dates', () => {
    expect(isValidDate('2026-12-05')).toBe(true);
    expect(isValidDate('2028-02-29')).toBe(true); // leap year
    expect(isValidDate('2027-12-31')).toBe(true);
  });

  it('rejects dates that do not exist', () => {
    expect(isValidDate('2027-02-30')).toBe(false); // the example from R1.4
    expect(isValidDate('2027-02-29')).toBe(false); // not a leap year
    expect(isValidDate('2027-04-31')).toBe(false);
    expect(isValidDate('2027-13-01')).toBe(false);
    expect(isValidDate('2027-00-10')).toBe(false);
    expect(isValidDate('2027-01-00')).toBe(false);
  });

  it('rejects wrongly formatted values', () => {
    expect(isValidDate('')).toBe(false);
    expect(isValidDate('2027-2-3')).toBe(false);
    expect(isValidDate('27-02-03')).toBe(false);
    expect(isValidDate('2027/02/03')).toBe(false);
    expect(isValidDate(' 2027-02-03')).toBe(false);
    expect(isValidDate('2027-02-03T00:00:00Z')).toBe(false);
    expect(isValidDate('0999-01-01')).toBe(false);
  });
});

describe('parseDate', () => {
  it('splits a valid date', () => {
    expect(parseDate('2026-12-16')).toEqual({ year: 2026, month: 12, day: 16 });
  });
  it('returns null for an invalid date', () => {
    expect(parseDate('2027-02-30')).toBeNull();
  });
});

describe('leap years and month lengths', () => {
  it('knows leap years', () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2027)).toBe(false);
    expect(isLeapYear(1900)).toBe(false); // divisible by 100 but not 400
    expect(isLeapYear(2000)).toBe(true);
  });
  it('knows month lengths', () => {
    expect(daysInMonth(2027, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2027, 4)).toBe(30);
    expect(daysInMonth(2027, 12)).toBe(31);
  });
});

describe('daysBetween', () => {
  it('is 0 for the same day (renews today, R2.6)', () => {
    expect(daysBetween('2026-12-05', '2026-12-05')).toBe(0);
  });

  it('matches the acceptance test day counts from 2026-12-05', () => {
    expect(daysBetween('2026-12-05', '2026-12-16')).toBe(11);
    expect(daysBetween('2026-12-05', '2027-02-02')).toBe(59);
    expect(daysBetween('2026-12-05', '2027-08-24')).toBe(262);
    expect(daysBetween('2026-12-05', '2027-11-29')).toBe(359);
  });

  it('works across a year boundary and a leap day', () => {
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2); // 29 Feb exists
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
    expect(daysBetween('2027-01-01', '2028-01-01')).toBe(365);
    expect(daysBetween('2028-01-01', '2029-01-01')).toBe(366);
  });

  it('is negative when the second date is earlier', () => {
    expect(daysBetween('2026-12-16', '2026-12-05')).toBe(-11);
  });

  it('throws on an invalid date instead of returning nonsense', () => {
    expect(() => daysBetween('2026-12-05', '2027-02-30')).toThrow();
  });
});

describe('addDays', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-16', 1)).toBe('2026-12-17');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });
  it('subtracts days', () => {
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2026-12-05', 0)).toBe('2026-12-05');
  });
});

describe('todayString', () => {
  it('uses the local calendar date, not UTC', () => {
    // new Date(y, m, d, h, min) builds a LOCAL time. 23:30 local on 5 December is still 5 December,
    // even in time zones where the same moment is already 6 December in UTC.
    expect(todayString(new Date(2026, 11, 5, 23, 30))).toBe('2026-12-05');
    // 00:30 local on 6 December is 6 December, even where UTC is still the 5th.
    expect(todayString(new Date(2026, 11, 6, 0, 30))).toBe('2026-12-06');
  });

  it('pads single-digit months and days, and handles a leap day and year ends', () => {
    expect(todayString(new Date(2027, 0, 3, 12))).toBe('2027-01-03');
    expect(todayString(new Date(2028, 1, 29, 12))).toBe('2028-02-29');
    expect(todayString(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31');
  });

  it('returns a valid date for the real clock', () => {
    expect(isValidDate(todayString())).toBe(true);
  });
});

describe('addMonths', () => {
  it('adds a month to an ordinary date', () => {
    expect(addMonths('2026-12-16', 1)).toBe('2027-01-16'); // the Turkey plan's second charge
    expect(addMonths('2026-12-16', 0)).toBe('2026-12-16');
  });

  it('clamps to the last day of a shorter month (R2.5)', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29'); // leap year
    expect(addMonths('2027-03-31', 1)).toBe('2027-04-30');
  });

  it('returns to the anchor day when the month is long enough (no drift)', () => {
    expect(addMonths('2027-01-31', 2)).toBe('2027-03-31'); // not Mar 28
    expect(addMonths('2027-01-31', 3)).toBe('2027-04-30');
    expect(addMonths('2027-01-31', 12)).toBe('2028-01-31');
  });

  it('crosses year boundaries', () => {
    expect(addMonths('2026-11-29', 12)).toBe('2027-11-29'); // a yearly plan
    expect(addMonths('2026-12-15', 2)).toBe('2027-02-15');
    expect(addMonths('2026-12-15', 25)).toBe('2029-01-15');
  });

  it('handles negative months', () => {
    expect(addMonths('2027-01-16', -1)).toBe('2026-12-16');
    expect(addMonths('2027-03-31', -1)).toBe('2027-02-28');
    expect(addMonths('2027-01-15', -13)).toBe('2025-12-15');
  });

  it('throws on an invalid anchor', () => {
    expect(() => addMonths('2027-02-30', 1)).toThrow();
  });
});
