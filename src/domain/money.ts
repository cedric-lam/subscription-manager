// Money helpers. Prices are whole numbers of minor units (21999 = 219.99) [R1.7, R4.7].
//
// Parsing works on the text of the number, never on floating-point decimals, so 219.99
// can never turn into 219.98999999.

import type { Currency } from './types.ts';

/** Prices above this many major units (for example 10,000,000 dollars) are refused. It keeps yearly sums safe. */
export const MAX_PRICE_MAJOR = 10_000_000;

/**
 * Symbols shown in front of amounts. Intl cannot give both "HK$" and "₺" in one mode
 * (narrow symbols turn HKD into a bare "$", normal symbols turn TRY into "TRY"), so the
 * app uses its own table.
 */
export const CURRENCY_SYMBOLS: Record<Currency, string> = {
  HKD: 'HK$',
  TRY: '₺',
  USD: 'US$',
  EUR: '€',
  GBP: '£',
  CNY: 'CN¥',
  JPY: 'JP¥',
};

const decimalsCache = new Map<Currency, number>();

/** Number of decimal places the currency uses (2 for most, 0 for JPY) [R5.1]. */
export function decimalsFor(currency: Currency): number {
  let digits = decimalsCache.get(currency);
  if (digits === undefined) {
    digits = new Intl.NumberFormat('en-HK', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits;
    if (digits === undefined) throw new Error(`No decimal information for ${currency}`);
    decimalsCache.set(currency, digits);
  }
  return digits;
}

/** 10 to the power of the currency's decimals, for example 100 for HKD and 1 for JPY. */
export function minorPerMajor(currency: Currency): number {
  return 10 ** decimalsFor(currency);
}

/** The amount in major units as a plain number (for example 21999 -> 219.99). Use it only for approximate maths. */
export function minorToMajor(minor: number, currency: Currency): number {
  return minor / minorPerMajor(currency);
}

/**
 * Round to a whole number, with halves going up (2.5 -> 3). A tiny epsilon is added first
 * so that values such as 1.005 * 100 (which the computer stores as 100.49999999999999)
 * round the way people expect. Halves round away from zero for negative numbers.
 */
export function roundHalfUp(value: number): number {
  const EPSILON = 1e-9;
  const rounded = Math.floor(Math.abs(value) + 0.5 + EPSILON);
  return value < 0 ? -rounded : rounded;
}

export type PriceParseResult = { ok: true; minor: number } | { ok: false; error: string };

// Plain digits ("1588", "1588.5") or digits with correct thousands commas ("1,588", "1,588.50").
const PRICE_PATTERN = /^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d+))?$/;

/**
 * Turn text typed by the user into minor units [R1.3].
 * Accepts 219.99, 1,588, 1588.5. Rejects empty, non-numbers, zero, negatives,
 * more decimals than the currency has, and absurdly large values.
 */
export function parsePrice(input: string, currency: Currency): PriceParseResult {
  const text = input.trim();
  if (text === '') return { ok: false, error: 'Enter a price.' };
  if (text.startsWith('-')) return { ok: false, error: 'The price must be more than zero.' };

  const match = PRICE_PATTERN.exec(text);
  if (!match) return { ok: false, error: 'Enter a number such as 219.99 or 1,588.' };

  const decimals = decimalsFor(currency);
  const whole = (match[1] ?? '').replaceAll(',', '');
  const fraction = match[2] ?? '';

  if (fraction.length > decimals) {
    return {
      ok: false,
      error:
        decimals === 0
          ? `${currency} has no decimals. Enter a whole number.`
          : `${currency} allows at most ${decimals} decimal places.`,
    };
  }

  // Strip leading zeros so "0001588" is not read as something odd, then check the size on the text.
  const wholeDigits = whole.replace(/^0+(?=\d)/, '');
  if (wholeDigits.length > String(MAX_PRICE_MAJOR).length || Number(wholeDigits) > MAX_PRICE_MAJOR) {
    return { ok: false, error: `The price is too large (maximum ${MAX_PRICE_MAJOR.toLocaleString('en-HK')}).` };
  }

  const minor = Number(wholeDigits) * 10 ** decimals + Number(fraction.padEnd(decimals, '0') || '0');
  if (minor <= 0) return { ok: false, error: 'The price must be more than zero.' };
  return { ok: true, minor };
}

/**
 * Minor units as plain text for a form field: 21999 TRY -> "219.99", 158800 HKD -> "1588.00", 1500 JPY -> "1500".
 * Done with whole numbers only, so there is no floating-point error. No symbol and no thousands commas,
 * which parsePrice accepts back unchanged.
 */
export function minorToInputString(minor: number, currency: Currency): string {
  const decimals = decimalsFor(currency);
  if (decimals === 0) return String(minor);
  const perMajor = 10 ** decimals;
  const whole = Math.floor(minor / perMajor);
  const fraction = String(minor % perMajor).padStart(decimals, '0');
  return `${whole}.${fraction}`;
}

/** Format minor units with the currency symbol, for example 21999 TRY -> "₺219.99" and 158800 HKD -> "HK$1,588.00". */
export function formatMoney(minor: number, currency: Currency): string {
  const decimals = decimalsFor(currency);
  const absolute = Math.abs(minor) / 10 ** decimals;
  const number = new Intl.NumberFormat('en-HK', {
    style: 'decimal',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(absolute);
  return `${minor < 0 ? '-' : ''}${CURRENCY_SYMBOLS[currency]}${number}`;
}
