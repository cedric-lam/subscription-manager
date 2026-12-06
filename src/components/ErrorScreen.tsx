// Shown when the saved data cannot be used [R7.6]. Nothing is deleted or reset automatically. The user can
// download the unreadable text first, and only then choose to reset.

import { useState } from 'react';
import type { LoadError } from '../data/storage.ts';
import { FOCUS_TARGETS } from '../ui/focus.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

interface ErrorScreenProps {
  error: LoadError;
  /** Today's date, for the name of the downloaded file. */
  today: string;
  onDownload: (filename: string, text: string) => void;
  onReset: () => void;
}

export function ErrorScreen({ error, today, onDownload, onReset }: ErrorScreenProps) {
  const [confirming, setConfirming] = useState(false);
  return (
    <main className="error-screen" id="main">
      <h1>Your saved data could not be loaded</h1>
      <div className="banner" role="alert">
        <p>{error.message}</p>
      </div>
      <p>
        Nothing has been changed or deleted. The saved data is still in your browser. You can download a copy of it
        before you decide what to do.
      </p>

      {error.details.length > 0 ? (
        <section aria-labelledby="error-details-title">
          <h2 id="error-details-title">What is wrong</h2>
          <ul className="error-details">
            {error.details.slice(0, 20).map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
          {error.details.length > 20 ? <p className="muted small">…and {error.details.length - 20} more.</p> : null}
        </section>
      ) : null}

      <div className="toolbar">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => onDownload(`subscription-manager-raw-data-${today}.json`, error.raw)}
        >
          Download raw data
        </button>
        <button type="button" className="btn btn-danger" onClick={() => setConfirming(true)}>
          Reset to demo data
        </button>
      </div>

      {confirming ? (
        <ConfirmDialog
          title="Reset to demo data?"
          message="This replaces the unreadable saved data with the demo data."
          detail="The unreadable data will be gone. Download it first if you want to keep a copy."
          confirmLabel="Reset"
          danger
          fallbackFocusId={FOCUS_TARGETS.appTitle}
          onConfirm={() => {
            onReset();
            return null;
          }}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
    </main>
  );
}
