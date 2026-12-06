import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildInitialData } from '../src/data/storage.ts';
import { parseAppData } from '../src/domain/appData.ts';

const good = () => JSON.parse(JSON.stringify(buildInitialData(exampleSeed))) as Record<string, any>;

function errorsOf(value: unknown): string[] {
  const result = parseAppData(value);
  if (result.ok) throw new Error('expected parseAppData to fail');
  return result.errors;
}

describe('parseAppData: a valid document', () => {
  it('accepts the seed document and returns equal data', () => {
    const doc = good();
    const result = parseAppData(doc);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).toEqual(buildInitialData(exampleSeed));
      expect(result.uncategorizedFixed).toBe(0);
    }
  });

  it('accepts an empty document (everything deleted)', () => {
    const doc = good();
    doc.subscriptions = [];
    doc.categories = [];
    const result = parseAppData(doc);
    expect(result.ok).toBe(true);
  });

  it('keeps a cancelled subscription with its cancellation date', () => {
    const doc = good();
    doc.subscriptions[3].status = 'cancelled';
    doc.subscriptions[3].cancelledOn = '2026-12-05';
    const result = parseAppData(doc);
    expect(result.ok && result.data.subscriptions[3]?.cancelledOn).toBe('2026-12-05');
  });

  it('allows a missing rate (it is flagged later, not an error) and ignores a stored HKD rate', () => {
    const doc = good();
    doc.rates.perUnitHKD = { HKD: 5 };
    const result = parseAppData(doc);
    expect(result.ok && result.data.rates.perUnitHKD).toEqual({});
  });

  it('drops unknown extra fields', () => {
    const doc = good();
    doc.surprise = 'x';
    doc.subscriptions[0].extra = 123;
    doc.categories[0].colour = 'red';
    const result = parseAppData(doc);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).not.toHaveProperty('surprise');
      expect(result.data.subscriptions[0]).not.toHaveProperty('extra');
      expect(result.data.categories[0]).not.toHaveProperty('colour');
    }
  });

  it('does not change the value it was given', () => {
    const doc = good();
    const snapshot = JSON.stringify(doc);
    parseAppData(doc);
    expect(JSON.stringify(doc)).toBe(snapshot);
  });
});

describe('parseAppData: unknown category ids become Uncategorized (R9.8)', () => {
  it('sets categoryId to null and counts how many', () => {
    const doc = good();
    doc.subscriptions[0].categoryId = 'deleted-long-ago';
    doc.subscriptions[1].categoryId = 'also-gone';
    const result = parseAppData(doc);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.subscriptions[0]?.categoryId).toBeNull();
      expect(result.data.subscriptions[1]?.categoryId).toBeNull();
      expect(result.data.subscriptions[2]?.categoryId).toBe('seed-cat-entertainment');
      expect(result.uncategorizedFixed).toBe(2);
    }
  });

  it('keeps null as null and does not count it', () => {
    const doc = good();
    doc.subscriptions[0].categoryId = null;
    const result = parseAppData(doc);
    expect(result.ok && result.uncategorizedFixed).toBe(0);
  });
});

describe('parseAppData: documents that are not usable (R7.6)', () => {
  for (const [label, value] of [
    ['null', null],
    ['a number', 42],
    ['a string', 'hello'],
    ['an array', []],
    ['an empty object', {}],
  ] as const) {
    it(`refuses ${label}`, () => {
      expect(parseAppData(value).ok).toBe(false);
    });
  }

  it('refuses an unknown or missing schema version and says so', () => {
    for (const version of [2, 0, '1', null, undefined]) {
      const doc = good();
      doc.schemaVersion = version;
      expect(errorsOf(doc)[0]).toMatch(/version/i);
    }
  });

  it('refuses a missing or non-boolean "seeded"', () => {
    const doc = good();
    doc.seeded = 'yes';
    expect(errorsOf(doc).join(' ')).toContain('seeded');
  });

  it('refuses when the lists are not lists', () => {
    const doc = good();
    doc.subscriptions = {};
    doc.categories = 'AI';
    const text = errorsOf(doc).join(' ');
    expect(text).toContain('subscriptions');
    expect(text).toContain('categories');
  });
});

describe('parseAppData: bad subscriptions (each problem is named)', () => {
  const mutate = (change: (sub: Record<string, any>) => void) => {
    const doc = good();
    change(doc.subscriptions[0]);
    return errorsOf(doc).join(' | ');
  };

  it('refuses a missing id and a repeated id', () => {
    expect(mutate((s) => delete s.id)).toContain('id');
    const doc = good();
    doc.subscriptions[1].id = doc.subscriptions[0].id;
    expect(errorsOf(doc).join(' ')).toContain('repeats the id');
  });

  it('refuses a blank name', () => {
    expect(mutate((s) => (s.name = '   '))).toContain('name');
  });

  it('refuses prices that are zero, negative, fractional, text, NaN or too large', () => {
    for (const price of [0, -5, 12.5, '100', Number.NaN, Number.POSITIVE_INFINITY, 10 ** 15]) {
      expect(mutate((s) => (s.priceMinor = price))).toMatch(/price/);
    }
  });

  it('refuses an unsupported currency, cycle or status', () => {
    expect(mutate((s) => (s.currency = 'XYZ'))).toContain('currency');
    expect(mutate((s) => (s.cycle = 'weekly'))).toContain('cycle');
    expect(mutate((s) => (s.status = 'paused'))).toContain('status');
  });

  it('refuses impossible dates', () => {
    expect(mutate((s) => (s.renewalDate = '2027-02-30'))).toContain('renewal date');
    expect(mutate((s) => (s.renewalDate = ''))).toContain('renewal date');
    expect(mutate((s) => (s.cancelledOn = '2026-13-01'))).toContain('cancellation date');
  });

  it('refuses a category id that is a number', () => {
    expect(mutate((s) => (s.categoryId = 7))).toContain('category id');
  });

  it('names the subscription and its position in the message', () => {
    expect(mutate((s) => (s.cycle = 'weekly'))).toContain('subscriptions[0] ("Google AI Pro (Turkey)")');
  });

  it('reports all problems at once, from several subscriptions', () => {
    const doc = good();
    doc.subscriptions[0].priceMinor = -1;
    doc.subscriptions[2].renewalDate = 'soon';
    const errors = errorsOf(doc);
    expect(errors).toHaveLength(2);
  });
});

describe('parseAppData: bad categories and rates', () => {
  it('refuses duplicate ids, duplicate names (any case), blank, reserved and overlong names', () => {
    const cases: Array<(cats: Array<Record<string, any>>) => void> = [
      (c) => (c[1]!.id = c[0]!.id),
      (c) => (c[1]!.name = 'ai'),
      (c) => (c[0]!.name = ''),
      (c) => (c[0]!.name = 'Uncategorized'),
      (c) => (c[0]!.name = 'x'.repeat(41)),
      (c) => (c[0]!.name = 5),
      (c) => delete c[0]!.id,
    ];
    for (const change of cases) {
      const doc = good();
      change(doc.categories);
      expect(parseAppData(doc).ok).toBe(false);
    }
  });

  it('refuses bad rates: zero, negative, text, NaN, and a bad date', () => {
    for (const rate of [0, -0.2, '0.2', Number.NaN]) {
      const doc = good();
      doc.rates.perUnitHKD.TRY = rate;
      expect(errorsOf(doc).join(' ')).toContain('TRY');
    }
    const doc = good();
    doc.rates.updatedOn = '2026-02-30';
    expect(errorsOf(doc).join(' ')).toContain('updatedOn');
  });

  it('refuses rates that are missing entirely', () => {
    const doc = good();
    delete doc.rates;
    expect(parseAppData(doc).ok).toBe(false);
  });
});
