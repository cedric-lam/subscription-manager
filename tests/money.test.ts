import { describe, expect, it } from 'vitest';
import {
  decimalsFor,
  formatMoney,
  MAX_PRICE_MAJOR,
  minorToMajor,
  parsePrice,
  roundHalfUp,
} from '../src/domain/money.ts';

function minorOf(input: string, currency: 'HKD' | 'TRY' | 'JPY' | 'USD' = 'HKD'): number {
  const result = parsePrice(input, currency);
  if (!result.ok) throw new Error(`expected "${input}" to parse, got: ${result.error}`);
  return result.minor;
}

describe('decimalsFor', () => {
  it('uses 2 decimals for most currencies and 0 for JPY (R5.1)', () => {
    expect(decimalsFor('HKD')).toBe(2);
    expect(decimalsFor('TRY')).toBe(2);
    expect(decimalsFor('USD')).toBe(2);
    expect(decimalsFor('JPY')).toBe(0);
  });
});

describe('parsePrice: accepted input (R1.3)', () => {
  it('parses the seed prices exactly', () => {
    expect(minorOf('219.99', 'TRY')).toBe(21999);
    expect(minorOf('1,588', 'HKD')).toBe(158800);
    expect(minorOf('1588.5', 'HKD')).toBe(158850);
    expect(minorOf('540', 'HKD')).toBe(54000);
    expect(minorOf('240.00', 'HKD')).toBe(24000);
  });

  it('is exact where floating-point decimals are not', () => {
    // 0.1 + 0.2 style traps: these must be exact integers
    expect(minorOf('1.15')).toBe(115);
    expect(minorOf('4.35')).toBe(435);
    expect(minorOf('19.99')).toBe(1999);
    expect(minorOf('0.07')).toBe(7);
  });

  it('ignores spaces around the number and accepts thousands commas', () => {
    expect(minorOf('  12.5  ')).toBe(1250);
    expect(minorOf('1,234,567.89')).toBe(123456789);
  });

  it('handles JPY with no decimals', () => {
    expect(minorOf('1500', 'JPY')).toBe(1500);
    expect(minorOf('1,500', 'JPY')).toBe(1500);
  });

  it('accepts a leading zero and the maximum', () => {
    expect(minorOf('0.99')).toBe(99);
    expect(minorOf('0001588')).toBe(158800);
    expect(minorOf(String(MAX_PRICE_MAJOR))).toBe(MAX_PRICE_MAJOR * 100);
  });
});

describe('parsePrice: refused input (R1.3)', () => {
  const bad: Array<[string, string]> = [
    ['', 'empty'],
    ['   ', 'only spaces'],
    ['abc', 'not a number'],
    ['12abc', 'letters after digits'],
    ['0', 'zero'],
    ['0.00', 'zero with decimals'],
    ['-5', 'negative'],
    ['-0.01', 'negative decimal'],
    ['1.234', 'too many decimals'],
    ['1,23', 'misplaced thousands comma'],
    ['1,5000', 'misplaced thousands comma, long'],
    ['12.', 'trailing dot'],
    ['.5', 'no leading digit'],
    ['1e5', 'exponent notation'],
    ['+5', 'plus sign'],
    ['₺219.99', 'currency symbol'],
    ['1 588', 'space inside'],
    ['NaN', 'NaN'],
    ['Infinity', 'Infinity'],
  ];
  for (const [input, why] of bad) {
    it(`refuses "${input}" (${why})`, () => {
      const result = parsePrice(input, 'HKD');
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.length).toBeGreaterThan(0);
    });
  }

  it('refuses decimals for JPY', () => {
    const result = parsePrice('1500.5', 'JPY');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('no decimals');
  });

  it('refuses prices above the maximum', () => {
    expect(parsePrice(String(MAX_PRICE_MAJOR + 1), 'HKD').ok).toBe(false);
    expect(parsePrice('99999999999999999999', 'HKD').ok).toBe(false);
  });
});

describe('formatMoney', () => {
  it('shows the symbols the requirements use', () => {
    expect(formatMoney(21999, 'TRY')).toBe('₺219.99');
    expect(formatMoney(158800, 'HKD')).toBe('HK$1,588.00');
    expect(formatMoney(54000, 'HKD')).toBe('HK$540.00');
    expect(formatMoney(24000, 'HKD')).toBe('HK$240.00');
  });

  it('shows the acceptance test totals', () => {
    expect(formatMoney(263988, 'TRY')).toBe('₺2,639.88');
    expect(formatMoney(500800, 'HKD')).toBe('HK$5,008.00');
    expect(formatMoney(553598, 'HKD')).toBe('HK$5,535.98');
  });

  it('keeps currencies distinguishable', () => {
    expect(formatMoney(1000, 'USD')).toBe('US$10.00');
    expect(formatMoney(1000, 'EUR')).toBe('€10.00');
    expect(formatMoney(1000, 'GBP')).toBe('£10.00');
    expect(formatMoney(1000, 'CNY')).toBe('CN¥10.00');
  });

  it('formats JPY without decimals', () => {
    expect(formatMoney(1589, 'JPY')).toBe('JP¥1,589');
  });

  it('formats zero, small and negative amounts', () => {
    expect(formatMoney(0, 'HKD')).toBe('HK$0.00');
    expect(formatMoney(5, 'HKD')).toBe('HK$0.05');
    expect(formatMoney(-12345, 'TRY')).toBe('-₺123.45');
  });

  it('round-trips with parsePrice', () => {
    for (const text of ['219.99', '1588.00', '0.05', '9999999.99']) {
      expect(formatMoney(minorOf(text), 'HKD').replace(/[^0-9.]/g, '')).toBe(text);
    }
  });
});

describe('roundHalfUp', () => {
  it('rounds halves up', () => {
    expect(roundHalfUp(2.5)).toBe(3);
    expect(roundHalfUp(0.5)).toBe(1);
    expect(roundHalfUp(2.4999)).toBe(2);
    expect(roundHalfUp(2.6)).toBe(3);
    expect(roundHalfUp(0)).toBe(0);
  });

  it('is not fooled by floating-point error (1.005 is really 1.00499999...)', () => {
    expect(1.005 * 100).not.toBe(100.5); // proves the trap exists
    expect(roundHalfUp(1.005 * 100)).toBe(101);
    expect(roundHalfUp(1.15 * 100)).toBe(115);
  });

  it('rounds the acceptance test figures', () => {
    expect(roundHalfUp(553597.6)).toBe(553598); // 5,535.976 HKD in minor units
    expect(roundHalfUp(46133.1333)).toBe(46133); // 461.331 HKD per month
  });

  it('rounds negative halves away from zero', () => {
    expect(roundHalfUp(-2.5)).toBe(-3);
    expect(roundHalfUp(-2.4)).toBe(-2);
  });
});

describe('minorToMajor', () => {
  it('converts using the currency decimals', () => {
    expect(minorToMajor(21999, 'TRY')).toBe(219.99);
    expect(minorToMajor(1500, 'JPY')).toBe(1500);
  });
});
