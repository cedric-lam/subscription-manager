// A question the user must answer before something happens: delete [R1.6], cancel, reset [R7.5],
// delete a category [R9.5], or pick a new renewal date when restoring [R6.4].

import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Modal } from './Modal.tsx';

interface ConfirmDialogProps {
  title: string;
  /** What will happen, in plain words. Shown above the buttons. */
  message: string;
  /** Extra detail, for example a count or a warning. */
  detail?: string;
  confirmLabel: string;
  /** Where focus goes if the action removes the button that opened this dialog. See Modal. */
  fallbackFocusId?: string;
  /** The label of the button that closes the dialog without doing anything. Default "Cancel". */
  dismissLabel?: string;
  /** Style the confirm button as dangerous (red). Focus then starts on Cancel, so a stray Enter does nothing harmful. */
  danger?: boolean;
  /** When set, the dialog also asks for a date and passes it to onConfirm [R6.4]. */
  dateField?: { label: string; hint?: string };
  /**
   * Return an error message to keep the dialog open and show it, or null/undefined to close it.
   * `date` is only filled in when dateField is set.
   */
  onConfirm: (date: string) => string | null | undefined;
  onCancel: () => void;
}

export function ConfirmDialog({
  title,
  message,
  detail,
  confirmLabel,
  dismissLabel = 'Cancel',
  fallbackFocusId,
  danger = false,
  dateField,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [date, setDate] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dateId = useId();
  const errorId = useId();
  const cancelId = useId();
  const confirmId = useId();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const problem = onConfirm(date);
    if (problem) setError(problem);
  };

  return (
    <Modal
      title={title}
      onClose={onCancel}
      initialFocusId={dateField ? dateId : danger ? cancelId : confirmId}
      {...(fallbackFocusId ? { fallbackFocusId } : {})}
    >
      <form className="form" onSubmit={submit} noValidate>
        <p>{message}</p>
        {detail ? <p className="muted">{detail}</p> : null}

        {dateField ? (
          <div className="field">
            <label htmlFor={dateId}>{dateField.label}</label>
            <input
              id={dateId}
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setError(null);
              }}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
            />
            {dateField.hint ? <span className="field-hint">{dateField.hint}</span> : null}
            {error ? (
              <span id={errorId} className="field-error" role="alert">
                {error}
              </span>
            ) : null}
          </div>
        ) : null}

        <div className="form-actions">
          <button id={cancelId} type="button" className="btn" onClick={onCancel}>
            {dismissLabel}
          </button>
          <button id={confirmId} type="submit" className={danger ? 'btn btn-danger' : 'btn btn-primary'}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
