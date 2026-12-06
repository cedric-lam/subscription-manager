import { describe, expect, it } from 'vitest';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildInitialData } from '../src/data/storage.ts';
import { BACKUP_FORMAT, buildBackup, MAX_BACKUP_CHARACTERS, parseBackup } from '../src/domain/backup.ts';
import type { AppData } from '../src/domain/types.ts';

const TODAY = '2026-12-05';
const seedData = (): AppData => buildInitialData(exampleSeed);

/** A good backup file as a plain object, to break in one way at a time. */
const goodFile = (): Record<string, any> => JSON.parse(buildBackup(seedData(), TODAY).json) as Record<string, any>;
const asText = (file: unknown) => JSON.stringify(file);

function errorsOf(text: string): string[] {
  const result = parseBackup(text);
  if (result.ok) throw new Error('expected the backup to be refused');
  return result.errors;
}

describe('buildBackup (R10.1)', () => {
  it('names the file with the export date', () => {
    expect(buildBackup(seedData(), TODAY).filename).toBe('subscription-manager-backup-2026-12-05.json');
    expect(buildBackup(seedData(), '2027-01-09').filename).toBe('subscription-manager-backup-2027-01-09.json');
  });

  it('contains the format, schema version, export date, every subscription, every category and the rates', () => {
    const file = goodFile();
    expect(file.format).toBe(BACKUP_FORMAT);
    expect(file.schemaVersion).toBe(1);
    expect(file.exportedOn).toBe(TODAY);
    expect(file.categories).toHaveLength(5);
    expect(file.subscriptions).toHaveLength(4);
    expect(file.rates.perUnitHKD.TRY).toBe(0.157);
    expect(file.rates.updatedOn).toBe('2026-12-05');
  });

  it('includes cancelled subscriptions as well as active ones', () => {
    const data = seedData();
    data.subscriptions = data.subscriptions.map((s) => (s.id === 'seed-x-premium' ? { ...s, status: 'cancelled' as const, cancelledOn: TODAY } : s));
    const file = JSON.parse(buildBackup(data, TODAY).json) as { subscriptions: Array<{ id: string; status: string }> };
    expect(file.subscriptions).toHaveLength(4);
    expect(file.subscriptions.find((s) => s.id === 'seed-x-premium')?.status).toBe('cancelled');
  });

  it('keeps prices as whole numbers of minor units, never decimals', () => {
    const file = goodFile();
    expect(file.subscriptions[0].priceMinor).toBe(21999);
    expect(Number.isInteger(file.subscriptions[0].priceMinor)).toBe(true);
  });

  it('does not write the app\'s internal "seeded" flag into the file', () => {
    expect(goodFile()).not.toHaveProperty('seeded');
  });

  it('is indented text a person can read, and ends with a newline', () => {
    const { json } = buildBackup(seedData(), TODAY);
    expect(json).toContain('\n  "subscriptions": [');
    expect(json.endsWith('\n')).toBe(true);
  });

  it('does not change the data it is given', () => {
    const data = seedData();
    const snapshot = JSON.stringify(data);
    buildBackup(data, TODAY);
    expect(JSON.stringify(data)).toBe(snapshot);
  });
});

describe('export then import gives the same data (R10)', () => {
  it('for the seed data', () => {
    const result = parseBackup(buildBackup(seedData(), TODAY).json);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toEqual(seedData());
  });

  it('for a messy state: cancelled items, a new category, no category, edited rates', () => {
    const data = seedData();
    data.categories = [...data.categories, { id: 'c-new', name: 'Hobbies' }];
    data.subscriptions = [
      ...data.subscriptions.map((s) =>
        s.id === 'seed-x-premium' ? { ...s, status: 'cancelled' as const, cancelledOn: '2026-12-05', categoryId: 'c-new' } : s,
      ),
      { id: 'mine', name: 'Netflix', account: '', priceMinor: 7800, currency: 'HKD' as const, cycle: 'monthly' as const, renewalDate: '2026-12-20', status: 'active' as const, categoryId: null, notes: '' },
    ];
    data.rates = { perUnitHKD: { TRY: 0.31, USD: 7.8, JPY: 0.052 }, updatedOn: '2026-12-06' };

    const result = parseBackup(buildBackup(data, TODAY).json);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toEqual(data);
  });

  it('for an empty app (everything deleted)', () => {
    const data: AppData = { ...seedData(), subscriptions: [], categories: [] };
    const result = parseBackup(buildBackup(data, TODAY).json);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.subscriptions).toEqual([]);
      expect(result.summary.subscriptions).toBe(0);
    }
  });

  it('marks the imported data as seeded, so the demo data never comes back on its own (R7.4)', () => {
    const result = parseBackup(buildBackup(seedData(), TODAY).json);
    expect(result.ok && result.data.seeded).toBe(true);
    expect(result.ok && result.data.schemaVersion).toBe(1);
  });

  it('is exact for every currency and for amounts that floating-point numbers get wrong', () => {
    const data = seedData();
    data.subscriptions = [
      { ...data.subscriptions[0]!, id: 'a', priceMinor: 115 },
      { ...data.subscriptions[0]!, id: 'b', priceMinor: 99999999 },
      { ...data.subscriptions[0]!, id: 'c', currency: 'JPY' as const, priceMinor: 1500 },
    ];
    const result = parseBackup(buildBackup(data, TODAY).json);
    expect(result.ok && result.data.subscriptions.map((s) => s.priceMinor)).toEqual([115, 99999999, 1500]);
  });
});

describe('the summary shown before anything is replaced (R10.5)', () => {
  it('has the export date and the counts', () => {
    const result = parseBackup(buildBackup(seedData(), '2026-11-30').json);
    expect(result.ok && result.summary).toEqual({
      exportedOn: '2026-11-30',
      subscriptions: 4,
      active: 4,
      cancelled: 0,
      categories: 5,
      uncategorizedFixed: 0,
    });
  });

  it('counts active and cancelled separately', () => {
    const data = seedData();
    data.subscriptions = data.subscriptions.map((s, i) => (i < 2 ? { ...s, status: 'cancelled' as const, cancelledOn: TODAY } : s));
    const result = parseBackup(buildBackup(data, TODAY).json);
    expect(result.ok && result.summary.active).toBe(2);
    expect(result.ok && result.summary.cancelled).toBe(2);
    expect(result.ok && result.summary.subscriptions).toBe(4);
  });
});

describe('a category that is not in the file (R10.6, R9.8)', () => {
  it('becomes Uncategorized and is counted in the summary', () => {
    const file = goodFile();
    file.subscriptions[0].categoryId = 'not-in-this-file';
    file.subscriptions[1].categoryId = 'also-missing';
    const result = parseBackup(asText(file));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.subscriptions[0]?.categoryId).toBeNull();
      expect(result.data.subscriptions[1]?.categoryId).toBeNull();
      expect(result.summary.uncategorizedFixed).toBe(2);
    }
  });
});

describe('files that are refused, with the data left alone (R10.3, R10.4)', () => {
  it('not JSON at all', () => {
    expect(errorsOf('{this is not json')[0]).toContain('not valid JSON');
    expect(errorsOf('')[0]).toContain('not valid JSON');
    expect(errorsOf('hello world')[0]).toContain('not valid JSON');
  });

  it('JSON of the wrong shape', () => {
    for (const text of ['null', '42', '"text"', '[]', '[1,2,3]', 'true']) {
      expect(errorsOf(text)[0]).toContain('not an object');
    }
  });

  it('JSON that is not a backup of this app: wrong or missing format name', () => {
    expect(errorsOf('{}')[0]).toContain('not a backup made by this app');
    const file = goodFile();
    file.format = 'something-else';
    expect(errorsOf(asText(file))[0]).toContain('not a backup made by this app');
    delete file.format;
    expect(errorsOf(asText(file))[0]).toContain('not a backup made by this app');
  });

  it('a different or missing schema version', () => {
    for (const version of [2, 0, '1', null]) {
      const file = goodFile();
      file.schemaVersion = version;
      expect(errorsOf(asText(file))[0]).toContain('different version');
    }
    const file = goodFile();
    delete file.schemaVersion;
    expect(errorsOf(asText(file))[0]).toContain('different version');
  });

  it('a missing, wrongly formatted or impossible export date', () => {
    for (const date of [undefined, '', 'yesterday', '2026-02-30', 20261205]) {
      const file = goodFile();
      if (date === undefined) delete file.exportedOn;
      else file.exportedOn = date;
      expect(errorsOf(asText(file))[0], String(date)).toContain('export date');
    }
  });

  it('a subscription with a bad price, currency, cycle, status or date, naming the problem', () => {
    const cases: Array<[string, (s: Record<string, any>) => void, string]> = [
      ['price zero', (s) => (s.priceMinor = 0), 'price'],
      ['price negative', (s) => (s.priceMinor = -100), 'price'],
      ['price a decimal', (s) => (s.priceMinor = 219.99), 'price'],
      ['price text', (s) => (s.priceMinor = '21999'), 'price'],
      ['unknown currency', (s) => (s.currency = 'XYZ'), 'currency'],
      ['unknown cycle', (s) => (s.cycle = 'weekly'), 'cycle'],
      ['unknown status', (s) => (s.status = 'paused'), 'status'],
      ['impossible date', (s) => (s.renewalDate = '2027-02-30'), 'renewal date'],
      ['empty name', (s) => (s.name = '  '), 'name'],
      ['bad cancellation date', (s) => (s.cancelledOn = 'sometime'), 'cancellation date'],
    ];
    for (const [label, change, word] of cases) {
      const file = goodFile();
      change(file.subscriptions[0]);
      const errors = errorsOf(asText(file));
      expect(errors.join(' '), label).toContain(word);
      expect(errors.join(' '), label).toContain('subscriptions[0]');
    }
  });

  it('repeated subscription ids and repeated category ids', () => {
    const file = goodFile();
    file.subscriptions[1].id = file.subscriptions[0].id;
    expect(errorsOf(asText(file)).join(' ')).toContain('repeats the id');
    const file2 = goodFile();
    file2.categories[1].id = file2.categories[0].id;
    expect(errorsOf(asText(file2)).join(' ')).toContain('repeats the id');
  });

  it('a bad category name: empty, reserved, duplicate in another case, too long', () => {
    for (const name of ['', 'Uncategorized', 'ai', 'x'.repeat(41)]) {
      const file = goodFile();
      file.categories[1].name = name;
      expect(parseBackup(asText(file)).ok, name).toBe(false);
    }
  });

  it('bad exchange rates: zero, negative, text, and a bad rates date', () => {
    for (const rate of [0, -1, '0.2']) {
      const file = goodFile();
      file.rates.perUnitHKD.TRY = rate;
      expect(errorsOf(asText(file)).join(' ')).toContain('TRY');
    }
    const file = goodFile();
    file.rates.updatedOn = '2026-13-01';
    expect(errorsOf(asText(file)).join(' ')).toContain('updatedOn');
  });

  it('missing parts: no subscriptions list, no categories list, no rates', () => {
    for (const part of ['subscriptions', 'categories', 'rates']) {
      const file = goodFile();
      delete file[part];
      expect(parseBackup(asText(file)).ok, part).toBe(false);
    }
  });

  it('reports every problem at once, so the user can fix the file in one go', () => {
    const file = goodFile();
    file.subscriptions[0].priceMinor = -1;
    file.subscriptions[2].renewalDate = 'soon';
    file.rates.perUnitHKD.TRY = 0;
    expect(errorsOf(asText(file)).length).toBeGreaterThanOrEqual(3);
  });

  it('a file that is far too large is refused without being read', () => {
    const huge = ' '.repeat(MAX_BACKUP_CHARACTERS + 1);
    expect(errorsOf(huge)[0]).toContain('far too large');
  });

  it('an app saved-data document (not a backup) is refused, so the two are never confused', () => {
    expect(errorsOf(JSON.stringify(seedData()))[0]).toContain('not a backup made by this app');
  });
});

describe('what an import is allowed to change', () => {
  it('drops unknown extra fields instead of keeping them', () => {
    const file = goodFile();
    file.surprise = 'x';
    file.subscriptions[0].extra = 123;
    file.categories[0].colour = 'red';
    file.rates.note = 'hi';
    const result = parseBackup(asText(file));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data).not.toHaveProperty('surprise');
      expect(result.data.subscriptions[0]).not.toHaveProperty('extra');
      expect(result.data.categories[0]).not.toHaveProperty('colour');
      expect(result.data.rates).not.toHaveProperty('note');
    }
  });

  it('cannot switch the demo data on or off: a "seeded" field in the file is ignored', () => {
    const file = goodFile();
    file.seeded = false;
    const result = parseBackup(asText(file));
    expect(result.ok && result.data.seeded).toBe(true);
  });

  it('ignores a stored HKD rate: HKD is always 1', () => {
    const file = goodFile();
    file.rates.perUnitHKD.HKD = 9;
    const result = parseBackup(asText(file));
    expect(result.ok && 'HKD' in result.data.rates.perUnitHKD).toBe(false);
  });

  it('does not read anything it was not asked to: a prototype-pollution style file is just refused or ignored', () => {
    const text = '{"format":"subscription-manager-backup","schemaVersion":1,"exportedOn":"2026-12-05","__proto__":{"polluted":true},"categories":[],"subscriptions":[],"rates":{"perUnitHKD":{},"updatedOn":"2026-12-05"}}';
    const result = parseBackup(text);
    expect(result.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
