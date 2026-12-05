// Strict checker for a whole stored document [R7.6, R9.8]. Phase 7 (backup import) reuses it.
//
// It takes ANY value (for example the result of JSON.parse) and either returns clean AppData
// or a list of problems. It never throws, and it never changes its input. Unknown extra
// fields are dropped. A category id that points nowhere is not an error: the subscription
// becomes Uncategorized and is counted [R9.8].

import { validateCategoryName } from './categories.ts';
import { isValidDate } from './dates.ts';
import { MAX_PRICE_MAJOR, minorPerMajor } from './money.ts';
import { CURRENCIES, isCurrency } from './types.ts';
import type { AppData, Category, Currency, Rates, Subscription } from './types.ts';
import { MAX_ACCOUNT_LENGTH, MAX_NAME_LENGTH, MAX_NOTES_LENGTH } from './validation.ts';

export const SCHEMA_VERSION = 1 as const;

export type ParseAppDataResult =
  | {
      ok: true;
      data: AppData;
      /** How many subscriptions pointed to a category that does not exist and became Uncategorized [R9.8]. */
      uncategorizedFixed: number;
    }
  | { ok: false; errors: string[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The largest price in minor units that the form accepts, so stored data follows the same limit. */
function maxMinor(currency: Currency): number {
  return MAX_PRICE_MAJOR * minorPerMajor(currency) + (minorPerMajor(currency) - 1);
}

function parseCategories(value: unknown, errors: string[]): Category[] {
  if (!Array.isArray(value)) {
    errors.push('"categories" must be a list.');
    return [];
  }
  const result: Category[] = [];
  const seenIds = new Set<string>();
  value.forEach((raw: unknown, index) => {
    const where = `categories[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${where} must be an object.`);
      return;
    }
    const { id, name } = raw;
    if (typeof id !== 'string' || id === '') {
      errors.push(`${where} needs a text id.`);
      return;
    }
    if (seenIds.has(id)) {
      errors.push(`${where} repeats the id "${id}".`);
      return;
    }
    seenIds.add(id);
    if (typeof name !== 'string') {
      errors.push(`${where} needs a text name.`);
      return;
    }
    const checked = validateCategoryName(name, result);
    if (!checked.ok) {
      errors.push(`${where} has a bad name: ${checked.error}`);
      return;
    }
    result.push({ id, name: checked.name });
  });
  return result;
}

function parseSubscriptions(
  value: unknown,
  categoryIds: ReadonlySet<string>,
  errors: string[],
): { subscriptions: Subscription[]; uncategorizedFixed: number } {
  if (!Array.isArray(value)) {
    errors.push('"subscriptions" must be a list.');
    return { subscriptions: [], uncategorizedFixed: 0 };
  }
  const result: Subscription[] = [];
  const seenIds = new Set<string>();
  let uncategorizedFixed = 0;

  value.forEach((raw: unknown, index) => {
    const where = `subscriptions[${index}]`;
    if (!isRecord(raw)) {
      errors.push(`${where} must be an object.`);
      return;
    }
    const problems: string[] = [];

    const id = raw.id;
    if (typeof id !== 'string' || id === '') problems.push('needs a text id');
    else if (seenIds.has(id)) problems.push(`repeats the id "${id}"`);

    const name = raw.name;
    if (typeof name !== 'string' || name.trim() === '' || name.length > MAX_NAME_LENGTH) {
      problems.push(`needs a name of 1 to ${MAX_NAME_LENGTH} characters`);
    }

    const account = raw.account;
    if (typeof account !== 'string' || account.length > MAX_ACCOUNT_LENGTH) {
      problems.push(`needs an account text of at most ${MAX_ACCOUNT_LENGTH} characters (it may be empty)`);
    }

    const notes = raw.notes;
    if (typeof notes !== 'string' || notes.length > MAX_NOTES_LENGTH) {
      problems.push(`needs a notes text of at most ${MAX_NOTES_LENGTH} characters (it may be empty)`);
    }

    const currency = raw.currency;
    if (!isCurrency(currency)) problems.push(`has an unsupported currency (${CURRENCIES.join(', ')})`);

    const priceMinor = raw.priceMinor;
    if (typeof priceMinor !== 'number' || !Number.isSafeInteger(priceMinor) || priceMinor <= 0) {
      problems.push('needs a price as a whole number of minor units above zero');
    } else if (isCurrency(currency) && priceMinor > maxMinor(currency)) {
      problems.push('has a price that is too large');
    }

    const cycle = raw.cycle;
    if (cycle !== 'monthly' && cycle !== 'yearly') problems.push('needs a cycle of "monthly" or "yearly"');

    const renewalDate = raw.renewalDate;
    if (typeof renewalDate !== 'string' || !isValidDate(renewalDate)) {
      problems.push('needs a real renewal date as YYYY-MM-DD');
    }

    const status = raw.status;
    if (status !== 'active' && status !== 'cancelled') problems.push('needs a status of "active" or "cancelled"');

    const cancelledOn = raw.cancelledOn;
    if (cancelledOn !== undefined && (typeof cancelledOn !== 'string' || !isValidDate(cancelledOn))) {
      problems.push('has a cancellation date that is not a real date');
    }

    const categoryId = raw.categoryId;
    if (categoryId !== null && typeof categoryId !== 'string') {
      problems.push('needs a category id that is text or null');
    }

    if (problems.length > 0) {
      errors.push(`${where}${typeof name === 'string' ? ` ("${name.slice(0, 40)}")` : ''} ${problems.join('; ')}.`);
      return;
    }

    // Everything below is known to be well formed, so the casts only tell TypeScript what was just checked.
    const subId = id as string;
    seenIds.add(subId);

    let resolvedCategory: string | null = categoryId as string | null;
    if (resolvedCategory !== null && !categoryIds.has(resolvedCategory)) {
      resolvedCategory = null;
      uncategorizedFixed += 1;
    }

    const sub: Subscription = {
      id: subId,
      name: (name as string).trim(),
      account: account as string,
      priceMinor: priceMinor as number,
      currency: currency as Currency,
      cycle: cycle as Subscription['cycle'],
      renewalDate: renewalDate as string,
      status: status as Subscription['status'],
      categoryId: resolvedCategory,
      notes: notes as string,
    };
    if (typeof cancelledOn === 'string') sub.cancelledOn = cancelledOn;
    result.push(sub);
  });

  return { subscriptions: result, uncategorizedFixed };
}

function parseRates(value: unknown, errors: string[]): Rates {
  const empty: Rates = { perUnitHKD: {}, updatedOn: '1970-01-01' };
  if (!isRecord(value)) {
    errors.push('"rates" must be an object.');
    return empty;
  }
  const perUnitHKD: Rates['perUnitHKD'] = {};
  const table = value.perUnitHKD;
  if (!isRecord(table)) {
    errors.push('"rates.perUnitHKD" must be an object.');
  } else {
    for (const currency of CURRENCIES) {
      if (currency === 'HKD') continue; // HKD is always 1 and is never stored [R5.2]
      const rate = table[currency];
      if (rate === undefined) continue; // no rate known: allowed, and flagged in the totals [R4.8]
      if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
        errors.push(`"rates.perUnitHKD.${currency}" must be a number above zero.`);
      } else {
        perUnitHKD[currency] = rate;
      }
    }
  }
  const updatedOn = value.updatedOn;
  if (typeof updatedOn !== 'string' || !isValidDate(updatedOn)) {
    errors.push('"rates.updatedOn" must be a real date as YYYY-MM-DD.');
    return { perUnitHKD, updatedOn: empty.updatedOn };
  }
  return { perUnitHKD, updatedOn };
}

/** Check a whole document. `value` is usually the result of JSON.parse. */
export function parseAppData(value: unknown): ParseAppDataResult {
  if (!isRecord(value)) return { ok: false, errors: ['The data is not an object.'] };

  if (value.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, errors: [`Unknown data version: ${JSON.stringify(value.schemaVersion) ?? 'missing'}.`] };
  }

  const errors: string[] = [];
  if (typeof value.seeded !== 'boolean') errors.push('"seeded" must be true or false.');

  const categories = parseCategories(value.categories, errors);
  const { subscriptions, uncategorizedFixed } = parseSubscriptions(
    value.subscriptions,
    new Set(categories.map((c) => c.id)),
    errors,
  );
  const rates = parseRates(value.rates, errors);

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    uncategorizedFixed,
    data: {
      schemaVersion: SCHEMA_VERSION,
      seeded: value.seeded as boolean,
      categories,
      subscriptions,
      rates,
    },
  };
}
