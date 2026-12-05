// Calendar-date helpers. Dates are 'YYYY-MM-DD' strings with no time zone [R1.4, R2.5].
//
// Whole-day maths uses UTC internally. UTC has no daylight-saving changes, so a day is
// always exactly 24 hours and the results never depend on the user's time zone.

import type { DateString } from './types.ts';

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export interface YMD {
  year: number;
  /** 1 to 12 */
  month: number;
  /** 1 to 31 */
  day: number;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Number of days in a month. `month` is 1 to 12. */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Split a date string. Returns null unless it is a real calendar date (for example 2027-02-30 is null). */
export function parseDate(value: string): YMD | null {
  const match = DATE_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  // Years before 1000 are rejected so every date has exactly four digits.
  if (year < 1000 || month < 1 || month > 12) return null;
  if (day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function isValidDate(value: string): boolean {
  return parseDate(value) !== null;
}

export function formatDate({ year, month, day }: YMD): DateString {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${String(year).padStart(4, '0')}-${mm}-${dd}`;
}

function mustParse(value: string): YMD {
  const parsed = parseDate(value);
  if (!parsed) throw new Error(`Not a valid date (expected YYYY-MM-DD): "${value}"`);
  return parsed;
}

/**
 * The user's local calendar date as YYYY-MM-DD. It uses the local year, month and day, NOT the UTC ones,
 * because a person near midnight expects "today" to be the date on their own wall clock.
 * Pass a Date in tests. This is the one place the app reads the clock; everything else receives "today".
 */
export function todayString(now: Date = new Date()): DateString {
  return formatDate({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}

/** Whole days since 1970-01-01. */
function toDayNumber({ year, month, day }: YMD): number {
  return Math.round(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

/** Whole calendar days from `from` to `to`. Negative when `to` is earlier. */
export function daysBetween(from: DateString, to: DateString): number {
  return toDayNumber(mustParse(to)) - toDayNumber(mustParse(from));
}

/** Add (or subtract) whole days. */
export function addDays(date: DateString, days: number): DateString {
  const ms = (toDayNumber(mustParse(date)) + days) * MS_PER_DAY;
  const d = new Date(ms);
  return formatDate({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() });
}

/**
 * Add whole months to an anchor date, keeping the anchor's day of the month where possible.
 * When the target month is shorter, the last day of that month is used [R2.5].
 *
 * Always pass the ORIGINAL anchor and the total number of months. Do not chain calls.
 * Chaining drifts: Jan 31 -> Feb 28 -> Mar 28, but from the anchor it is Jan 31 -> Mar 31.
 */
export function addMonths(anchor: DateString, months: number): DateString {
  const { year, month, day } = mustParse(anchor);
  const zeroBased = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(zeroBased / 12);
  const targetMonth = (zeroBased % 12 + 12) % 12 + 1;
  const targetDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return formatDate({ year: targetYear, month: targetMonth, day: targetDay });
}
