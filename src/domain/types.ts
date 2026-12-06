// Data model for the app. See .kiro/specs/subscription-manager/design.md section 3.
//
// Rules that every other module relies on:
// - Money is a whole number of minor units (21999 means 219.99). Never a decimal.
// - Dates are plain calendar dates as 'YYYY-MM-DD' strings, with no time zone.
// - "Today" is never read from the clock in here. It is always passed in.

/** Supported currencies [R5.1]. */
export const CURRENCIES = ['HKD', 'TRY', 'USD', 'EUR', 'GBP', 'CNY', 'JPY'] as const;
export type Currency = (typeof CURRENCIES)[number];

export type Cycle = 'monthly' | 'yearly';
export type Status = 'active' | 'cancelled';

/** A calendar date written as 'YYYY-MM-DD'. */
export type DateString = string;

export interface Category {
  /** Seed categories have fixed ids (for example 'seed-cat-ai'). New ones get a random id. */
  id: string;
  /** Trimmed, 1 to 40 characters, unique ignoring upper/lower case [R9.3]. */
  name: string;
}

export interface Subscription {
  /** Stable id. Seed subscriptions have fixed ids [R7.5]. */
  id: string;
  name: string;
  /** Email or handle. May be an empty string. */
  account: string;
  /** Price in minor units, for example 21999 for 219.99 [R1.7]. */
  priceMinor: number;
  currency: Currency;
  cycle: Cycle;
  /** The stored "anchor" renewal date. The effective next date is calculated from it [R2.4]. */
  renewalDate: DateString;
  status: Status;
  /** Set when the status becomes 'cancelled' [R6.2]. */
  cancelledOn?: DateString;
  /** null means Uncategorized [R9.1]. */
  categoryId: string | null;
  notes: string;
}

/** Exchange rates: 1 unit of the currency equals N HKD [R5.2]. */
export interface Rates {
  /** HKD is always 1. A missing key means "no rate known" [R4.8]. */
  perUnitHKD: Partial<Record<Currency, number>>;
  /** The date the user last checked the rates [R5.4]. */
  updatedOn: DateString;
}

export interface AppData {
  schemaVersion: 1;
  /** True once the seed data has been loaded, so it is never loaded twice [R7.3, R7.4]. */
  seeded: boolean;
  /** The order of this list is the display order [R9.9]. */
  categories: Category[];
  subscriptions: Subscription[];
  rates: Rates;
}

/** What a seed file provides. The app adds schemaVersion and seeded when it loads it. */
export type SeedData = Omit<AppData, 'schemaVersion' | 'seeded'>;

export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value);
}
