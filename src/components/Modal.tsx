// A dialog built on the browser's native <dialog> element. The browser provides focus trapping, the Escape key
// and a backdrop. This wrapper adds two things: focus moves into the dialog when it opens, and returns to the
// button that opened it when it closes [R8.4].
//
// A Modal is only mounted while it is open, so nothing hidden is left on the page to tab into.

import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';
import { focusById } from '../ui/focus.ts';

interface ModalProps {
  title: string;
  /** Called for Escape and for the close button. The parent unmounts the Modal. */
  onClose: () => void;
  children: ReactNode;
  /** The id of the element that should get focus first. By default the dialog itself is focused. */
  initialFocusId?: string;
  /**
   * Where focus goes when the dialog closes and the button that opened it is gone, because the action removed it
   * (a card was cancelled, deleted or restored). The id of an element that can take focus, for example a heading with
   * tabindex -1. Without it, focus would fall to the page body and the focus ring would vanish [R8.9].
   */
  fallbackFocusId?: string;
}

export function Modal({ title, onClose, children, initialFocusId, fallbackFocusId }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const onCloseRef = useRef(onClose);
  const fallbackRef = useRef(fallbackFocusId);

  // Keep the newest onClose without re-running the open/close effect below (which would steal focus).
  useEffect(() => {
    onCloseRef.current = onClose;
    fallbackRef.current = fallbackFocusId;
  }, [onClose, fallbackFocusId]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return undefined;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (!dialog.open) dialog.showModal();
    const first = initialFocusId ? dialog.querySelector<HTMLElement>(`#${CSS.escape(initialFocusId)}`) : null;
    (first ?? dialog).focus();

    // Escape fires "cancel". Handle it ourselves so React state stays the single source of truth.
    const handleCancel = (event: Event) => {
      event.preventDefault();
      onCloseRef.current();
    };
    dialog.addEventListener('cancel', handleCancel);

    return () => {
      dialog.removeEventListener('cancel', handleCancel);
      // Give focus back to the button that opened the dialog. If the action removed that button (or it never had focus,
      // as with a mouse click in some browsers), use the fallback instead of letting focus fall to the page body [R8.9].
      const openerUsable = opener !== null && opener !== document.body && document.contains(opener);
      if (openerUsable) opener.focus();
      else if (fallbackRef.current) focusById(fallbackRef.current);
    };
  }, [initialFocusId]);

  return (
    <dialog ref={ref} aria-labelledby={titleId} tabIndex={-1}>
      <div className="dialog-body">
        <div className="dialog-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="btn btn-small" onClick={onClose} aria-label={`Close ${title}`}>
            Close
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
