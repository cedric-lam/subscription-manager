// Backup: save everything to a file, and restore from one [R10].
//
// Export: one button, with a warning that the file holds personal account details [R10.8].
// Import: choose a file, the WHOLE file is checked, then either the problems are listed (and nothing changes) or a
// summary is shown and the user must confirm that it REPLACES all current data [R10.3 to R10.6]. Nothing is merged.
// Everything happens in the browser. Nothing is sent anywhere [R10.7].

import { useId, useState } from 'react';
import type { ChangeEvent } from 'react';
import { parseBackup } from '../domain/backup.ts';
import type { BackupSummary } from '../domain/backup.ts';
import type { AppData } from '../domain/types.ts';
import { describeSummary } from '../ui/format.ts';
import { Modal } from './Modal.tsx';

interface BackupDialogProps {
  /** Build and download the backup file. */
  onExport: () => void;
  /** Replace all data with the checked backup. Called only after the user confirms. */
  onImport: (data: AppData, summary: BackupSummary) => void;
  onClose: () => void;
}

type ImportState =
  | { step: 'choose' }
  | { step: 'problems'; fileName: string; errors: string[] }
  | { step: 'confirm'; fileName: string; data: AppData; summary: BackupSummary };

export function BackupDialog({ onExport, onImport, onClose }: BackupDialogProps) {
  const [state, setState] = useState<ImportState>({ step: 'choose' });
  const [reading, setReading] = useState(false);
  const fileId = useId();

  const chooseFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    setReading(true);
    try {
      const text = await file.text();
      const result = parseBackup(text);
      setState(
        result.ok
          ? { step: 'confirm', fileName: file.name, data: result.data, summary: result.summary }
          : { step: 'problems', fileName: file.name, errors: result.errors },
      );
    } catch {
      setState({ step: 'problems', fileName: file.name, errors: ['This file could not be read.'] });
    } finally {
      setReading(false);
      // Clear the chooser, so choosing the same file again (after fixing it) still triggers a change.
      input.value = '';
    }
  };

  return (
    <Modal title="Backup" onClose={onClose}>
      <section className="form" aria-labelledby="export-title">
        <h3 id="export-title">Save a backup</h3>
        <p>Downloads one file with all your subscriptions, categories and exchange rates.</p>
        <p className="banner" role="note">
          <span>
            <strong>This file contains personal details</strong>, such as your account names and email addresses. Keep it
            somewhere private, and do not share it or put it in a public place.
          </span>
        </p>
        <div className="form-actions">
          <button type="button" className="btn btn-primary" onClick={onExport}>
            Download backup
          </button>
        </div>
      </section>

      <hr />

      <section className="form" aria-labelledby="import-title">
        <h3 id="import-title">Restore from a backup</h3>
        <p>
          Choose a backup file made by this app. The whole file is checked first. <strong>Restoring replaces everything
          you have now</strong>, it does not add to it.
        </p>

        <div className="field">
          <label htmlFor={fileId}>Backup file</label>
          <input id={fileId} type="file" accept=".json,application/json" onChange={chooseFile} disabled={reading} />
        </div>

        {state.step === 'problems' ? (
          <div role="alert" className="import-problems">
            <p className="field-error">
              {state.fileName} cannot be used. Nothing was changed.
            </p>
            <ul className="error-details">
              {state.errors.slice(0, 20).map((error) => (
                <li key={error}>{error}</li>
              ))}
            </ul>
            {state.errors.length > 20 ? <p className="muted small">…and {state.errors.length - 20} more.</p> : null}
          </div>
        ) : null}

        {state.step === 'confirm' ? (
          <div className="import-confirm">
            <p>
              <strong>{state.fileName}</strong> is a valid backup.
            </p>
            <ul>
              {describeSummary(state.summary).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <p className="banner" role="alert">
              <span>
                <strong>This replaces ALL your current data</strong> (every subscription, category and exchange rate).
                It cannot be undone, so download a backup of what you have now first if you want to keep it.
              </span>
            </p>
            <div className="form-actions">
              <button type="button" className="btn" onClick={() => setState({ step: 'choose' })}>
                Cancel
              </button>
              <button type="button" className="btn btn-danger" onClick={() => onImport(state.data, state.summary)}>
                Replace my data
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </Modal>
  );
}
