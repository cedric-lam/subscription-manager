// Helpers for tests that mount the real app in a simulated browser (jsdom). Not a test file.
// Every test file that uses these starts with the line:  // @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import type { Root } from 'react-dom/client';
import type { ReactElement } from 'react';

// Tell React this is a test environment, so act() works without warnings.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * jsdom does not implement the <dialog> element's showModal() and close(). The app uses them, so give jsdom a
 * minimal version: showModal marks the dialog open, close marks it closed.
 */
export function installDialogPolyfill(): void {
  const proto = HTMLDialogElement?.prototype as unknown as {
    showModal?: () => void;
    close?: () => void;
  };
  if (!proto.showModal) {
    proto.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
  }
  if (!proto.close) {
    proto.close = function close(this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
  }
}

export interface Mounted {
  container: HTMLElement;
  root: Root;
  unmount: () => void;
}

/** Mount an element into the page and run effects. Call unmount() when the test is done. */
export function mount(element: ReactElement): Mounted {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return {
    container,
    root,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

/** Click an element the way a user would, and let React settle. */
export function click(element: Element | null): void {
  if (!element) throw new Error('nothing to click');
  act(() => {
    (element as HTMLElement).click();
  });
}

/** The first button whose visible text or accessible label contains `label`. */
export function buttonNamed(root: ParentNode, label: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find(
    (b) => (b.textContent ?? '').includes(label) || (b.getAttribute('aria-label') ?? '').includes(label),
  );
  if (!found) throw new Error(`no button named "${label}"`);
  return found;
}

/** Type into a text, date or select field the way React expects, and let it settle. */
export function setField(field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string): void {
  const proto = Object.getPrototypeOf(field) as object;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  act(() => {
    setter?.call(field, value);
    field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
  });
}
