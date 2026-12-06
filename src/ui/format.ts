// Text for the screens. Pure functions, so the wording is tested.

import { formatMoney } from '../domain/money.ts';
import type { CurrencyAmount } from '../domain/totals.ts';
import type { BackupSummary } from '../domain/backup.ts';
import type { Currency, Cycle } from '../domain/types.ts';

const CYCLE_WORD: Record<Cycle, string> = { monthly: 'month', yearly: 'year' };

/** "₺219.99 / month" [R2.3]. */
export function priceWithCycle(priceMinor: number, currency: Currency, cycle: Cycle): string {
  return `${formatMoney(priceMinor, currency)} / ${CYCLE_WORD[cycle]}`;
}

/** "today", "tomorrow", "in 11 days" [R2.6]. */
export function daysText(days: number): string {
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  return `in ${days} days`;
}

/** An approximate HKD amount, always marked with the approximately sign [R4.9]. */
export function approxHKD(minor: number): string {
  return `≈ ${formatMoney(minor, 'HKD')}`;
}

/** One line per original currency, for example ["HK$417.33", "₺219.99"] [R4.2]. */
export function amountLines(amounts: readonly CurrencyAmount[]): string[] {
  return amounts.map(({ currency, minor }) => formatMoney(minor, currency));
}

/** The same lines, each with its currency so a list can use it as a key. */
export function toLines(amounts: readonly CurrencyAmount[]): Array<{ currency: string; text: string }> {
  return amounts.map(({ currency, minor }) => ({ currency, text: formatMoney(minor, currency) }));
}

/** "TRY", or "TRY and USD", or "TRY, USD and EUR". */
export function joinCurrencies(currencies: readonly Currency[]): string {
  if (currencies.length <= 1) return currencies.join('');
  return `${currencies.slice(0, -1).join(', ')} and ${currencies[currencies.length - 1]}`;
}

/** The note shown when a currency has no exchange rate [R4.8]. */
export function incompleteNote(missing: readonly Currency[]): string {
  return `No exchange rate for ${joinCurrencies(missing)}, so the HKD figure leaves ${
    missing.length === 1 ? 'it' : 'them'
  } out.`;
}

/** A plural-aware count: "1 subscription", "3 subscriptions". */
export function countOf(n: number, singular: string, plural = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : plural}`;
}

/** What an import will do, in plain lines, for the confirmation step [R10.5, R10.6]. */
export function describeSummary(summary: BackupSummary): string[] {
  const lines = [
    `Backup made on ${summary.exportedOn}.`,
    `${countOf(summary.subscriptions, 'subscription')} (${summary.active} active, ${summary.cancelled} cancelled) and ${countOf(summary.categories, 'category', 'categories')}.`,
  ];
  if (summary.uncategorizedFixed > 0) {
    lines.push(
      `${countOf(summary.uncategorizedFixed, 'subscription')} used a category that is not in the file, so ${
        summary.uncategorizedFixed === 1 ? 'it' : 'they'
      } will become Uncategorized.`,
    );
  }
  return lines;
}
