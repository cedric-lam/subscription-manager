// Backup: export everything to a JSON file, and read one back [R10].
//
// Importing is held to exactly the same rules as saved data, because it uses the same checker (parseAppData).
// The WHOLE file is checked before anything is changed. A file that fails changes nothing [R10.3, R10.4].
//
// Pure functions: no browser, no clock, no storage. The screen passes in "today" and the file's text.

import { isValidDate } from './dates.ts';
import { parseAppData, SCHEMA_VERSION } from './appData.ts';
import type { AppData, DateString } from './types.ts';

/** The name written inside every backup file, so a random JSON file is not mistaken for one. */
export const BACKUP_FORMAT = 'subscription-manager-backup';

/** A real backup is a few kilobytes. Anything this big is not one, and reading it could freeze the page. */
export const MAX_BACKUP_CHARACTERS = 5_000_000;

export interface Backup {
  /** `subscription-manager-backup-YYYY-MM-DD.json` [R10.1]. */
  filename: string;
  /** The file's text. Indented, so a person can open it in a text editor. */
  json: string;
}

/** Build the file for download [R10.1]: the schema version, all subscriptions (active and cancelled), all categories, the rates, and the export date. */
export function buildBackup(data: AppData, today: DateString): Backup {
  const document = {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedOn: today,
    categories: data.categories,
    subscriptions: data.subscriptions,
    rates: data.rates,
  };
  return { filename: `subscription-manager-backup-${today}.json`, json: `${JSON.stringify(document, null, 2)}\n` };
}

/** What the confirmation screen shows before anything is replaced [R10.5, R10.6]. */
export interface BackupSummary {
  exportedOn: DateString;
  subscriptions: number;
  active: number;
  cancelled: number;
  categories: number;
  /** Subscriptions that pointed at a category not in the file. They become Uncategorized [R10.6]. */
  uncategorizedFixed: number;
}

export type ParseBackupResult =
  | { ok: true; data: AppData; summary: BackupSummary }
  | { ok: false; errors: string[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Check a backup file's text. On success the data is ready to REPLACE the current data (it is marked as
 * seeded, so the demo data never comes back on its own). On failure nothing is returned except the problems,
 * each in plain words.
 */
export function parseBackup(text: string): ParseBackupResult {
  if (text.length > MAX_BACKUP_CHARACTERS) {
    return { ok: false, errors: ['This file is far too large to be a backup of this app.'] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['This file is not valid JSON, so it is not a backup of this app.'] };
  }

  if (!isRecord(parsed)) {
    return { ok: false, errors: ['This file does not contain a backup: the top level is not an object.'] };
  }
  if (parsed.format !== BACKUP_FORMAT) {
    return { ok: false, errors: ['This is not a backup made by this app (it does not say "' + BACKUP_FORMAT + '").'] };
  }
  if (parsed.schemaVersion !== SCHEMA_VERSION) {
    return {
      ok: false,
      errors: [`This backup is from a different version of the app (version ${JSON.stringify(parsed.schemaVersion) ?? 'missing'}), so it cannot be read.`],
    };
  }
  const exportedOn = parsed.exportedOn;
  if (typeof exportedOn !== 'string' || !isValidDate(exportedOn)) {
    return { ok: false, errors: ['The export date in this backup is missing or not a real date.'] };
  }

  // Everything else is held to the same rules as saved data. Unknown extra fields are dropped.
  const checked = parseAppData({
    schemaVersion: parsed.schemaVersion,
    seeded: true, // an imported backup must never be followed by the demo data coming back [R7.4]
    categories: parsed.categories,
    subscriptions: parsed.subscriptions,
    rates: parsed.rates,
  });
  if (!checked.ok) return { ok: false, errors: checked.errors };

  const active = checked.data.subscriptions.filter((s) => s.status === 'active').length;
  return {
    ok: true,
    data: checked.data,
    summary: {
      exportedOn,
      subscriptions: checked.data.subscriptions.length,
      active,
      cancelled: checked.data.subscriptions.length - active,
      categories: checked.data.categories.length,
      uncategorizedFixed: checked.uncategorizedFixed,
    },
  };
}
