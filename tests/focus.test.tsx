// @vitest-environment jsdom
// Keyboard focus [R8.4, R8.9]: when an action removes the element the user was on, focus must land somewhere sensible,
// never on the page body (which shows no focus ring and makes a keyboard user start again from the top).
//
// These tests mount the REAL app in a simulated browser and press buttons the way a keyboard user does: focus the
// button, then activate it. They check document.activeElement afterwards.

import { act } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../src/App.tsx';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildInitialData, STORAGE_KEY } from '../src/data/storage.ts';
import { FOCUS_TARGETS } from '../src/ui/focus.ts';
import { click, installDialogPolyfill, mount, setField } from './domHelpers.tsx';
import type { Mounted } from './domHelpers.tsx';
import { FakeStore } from './helpers.ts';
import { html, makeStore } from './screenHelpers.tsx';

installDialogPolyfill();

let mounted: Mounted | null = null;
afterEach(() => {
  mounted?.unmount();
  mounted = null;
  document.body.innerHTML = '';
});

/** The topmost open dialog. */
const topDialog = (): HTMLElement => {
  const open = [...document.querySelectorAll<HTMLElement>('dialog[open]')];
  const top = open.at(-1);
  if (!top) throw new Error('no dialog is open');
  return top;
};
const noDialog = () => document.querySelector('dialog[open]') === null;

/** A button whose visible text, or accessible label, is exactly `label`. Exact, so "Restore" never matches "Close Restore X?". */
function button(root: ParentNode, label: string): HTMLButtonElement {
  const found = [...root.querySelectorAll('button')].find(
    (b) => (b.textContent ?? '').trim() === label || b.getAttribute('aria-label') === label,
  );
  if (!found) throw new Error(`no button named exactly "${label}"`);
  return found;
}

/** Activate a button like a keyboard user: it has focus first, then Enter or Space presses it. */
function press(el: HTMLElement) {
  el.focus();
  click(el);
}

const active = () => document.activeElement as HTMLElement | null;
const activeId = () => active()?.id ?? '';
const body = () => document.body;
const rowExists = (container: HTMLElement, id: string) => container.querySelector(`[data-subscription-id="${id}"]`) !== null;

describe('the focus targets exist and can take focus', () => {
  it('the three headings have ids and tabindex -1, so scripts can focus them but Tab skips them', () => {
    const { store } = makeStore();
    const active_ = html(store, 'active');
    const naughty = html(store, 'naughty');
    expect(active_).toMatch(/<h1 id="app-title" tabindex="-1"/);
    expect(active_).toMatch(/<h2 id="list-title" tabindex="-1"/);
    expect(naughty).toMatch(/<h2 id="naughty-list-title" tabindex="-1"/);
  });

  it('the ids come from one place', () => {
    expect(FOCUS_TARGETS).toEqual({ appTitle: 'app-title', activeList: 'list-title', naughtyList: 'naughty-list-title' });
  });
});

describe('Active view: a card is removed (R8.9)', () => {
  it('Mark cancelled, by keyboard: focus lands on the Subscriptions heading, not the page body', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    press(button(mounted.container, 'Mark X Premium as cancelled'));
    expect(noDialog()).toBe(false);
    click(button(topDialog(), 'Mark cancelled'));

    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(false); // the card really is gone
    expect(noDialog()).toBe(true);
    expect(active()).not.toBe(body());
    expect(activeId()).toBe(FOCUS_TARGETS.activeList);
  });

  it('Delete, by keyboard: focus lands on the Subscriptions heading', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    press(button(mounted.container, 'Delete X Premium'));
    click(button(topDialog(), 'Delete permanently'));
    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(false);
    expect(activeId()).toBe(FOCUS_TARGETS.activeList);
  });

  it('works with a mouse-style click too, where the button never had focus (as in Safari)', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    expect(active()).toBe(body());
    click(button(mounted.container, 'Mark X Premium as cancelled')); // no focus() first
    click(button(topDialog(), 'Mark cancelled'));
    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(false);
    expect(activeId()).toBe(FOCUS_TARGETS.activeList);
  });

  it('works for the first, a middle and the last card in the list', () => {
    for (const name of ['Google AI Pro (Turkey)', 'Google AI Pro (Hong Kong)', 'X Legacy Premium']) {
      const { store } = makeStore();
      const m = mount(<App store={store} />);
      press(button(m.container, `Mark ${name} as cancelled`));
      click(button(topDialog(), 'Mark cancelled'));
      expect(activeId(), name).toBe(FOCUS_TARGETS.activeList);
      m.unmount();
    }
  });

  it('removing the ONLY card leaves focus on the heading, which is still there', () => {
    const { store } = makeStore();
    for (const sub of exampleSeed.subscriptions.slice(1)) store.deleteSubscription(sub.id);
    mounted = mount(<App store={store} />);
    press(button(mounted.container, 'Delete Google AI Pro (Turkey)'));
    click(button(topDialog(), 'Delete permanently'));
    expect(mounted.container.textContent).toContain('No active subscriptions yet');
    expect(activeId()).toBe(FOCUS_TARGETS.activeList);
  });
});

describe('Naughty List view: a card is removed (R8.9)', () => {
  const cancelled = () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium');
    return store;
  };

  it('Restore, by keyboard: focus lands on the Naughty List heading', () => {
    mounted = mount(<App store={cancelled()} initialView="naughty" />);
    press(button(mounted.container, 'Restore X Premium'));
    setField(topDialog().querySelector<HTMLInputElement>('input[type="date"]')!, '2027-03-02');
    click(button(topDialog(), 'Restore'));

    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(false); // restored, so no longer a gift tag
    expect(noDialog()).toBe(true);
    expect(active()).not.toBe(body());
    expect(activeId()).toBe(FOCUS_TARGETS.naughtyList);
  });

  it('Delete forever, by keyboard: focus lands on the Naughty List heading', () => {
    mounted = mount(<App store={cancelled()} initialView="naughty" />);
    press(button(mounted.container, 'Delete X Premium forever'));
    click(button(topDialog(), 'Delete forever'));
    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(false);
    expect(mounted.container.textContent).toContain('Nothing on the naughty list'); // it was the only one
    expect(activeId()).toBe(FOCUS_TARGETS.naughtyList);
  });

  it('a mouse-style click works here too', () => {
    mounted = mount(<App store={cancelled()} initialView="naughty" />);
    click(button(mounted.container, 'Delete X Premium forever'));
    click(button(topDialog(), 'Delete forever'));
    expect(activeId()).toBe(FOCUS_TARGETS.naughtyList);
  });

  it('with several gift tags, removing one still lands on the heading', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium');
    store.cancelSubscription('seed-x-legacy-premium');
    mounted = mount(<App store={store} initialView="naughty" />);
    press(button(mounted.container, 'Delete X Legacy Premium forever'));
    click(button(topDialog(), 'Delete forever'));
    expect(rowExists(mounted.container, 'seed-x-legacy-premium')).toBe(false);
    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(true);
    expect(activeId()).toBe(FOCUS_TARGETS.naughtyList);
  });

  it('a Restore that is refused (no date) keeps focus INSIDE the dialog, which stays open', () => {
    mounted = mount(<App store={cancelled()} initialView="naughty" />);
    press(button(mounted.container, 'Restore X Premium'));
    click(button(topDialog(), 'Restore')); // no date chosen
    expect(noDialog()).toBe(false);
    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(true);
    expect(active()?.closest('dialog')).toBe(topDialog());
    expect(topDialog().textContent).toContain('Enter the next renewal date');
  });
});

describe('Edit that moves a row away', () => {
  it('saving an Edit that marks the subscription cancelled lands on the Subscriptions heading', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    press(button(mounted.container, 'Edit X Premium'));
    setField(topDialog().querySelector<HTMLSelectElement>('[data-field="status"]')!, 'cancelled');
    click(button(topDialog(), 'Save'));
    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(false);
    expect(activeId()).toBe(FOCUS_TARGETS.activeList);
  });

  it('saving an Edit that leaves the row in place returns focus to its Edit button (unchanged behaviour)', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    const edit = button(mounted.container, 'Edit X Premium');
    press(edit);
    click(button(topDialog(), 'Save'));
    expect(noDialog()).toBe(true);
    expect(active()).toBe(edit);
  });
});

describe('closing a dialog WITHOUT removing anything still returns focus to the opener (no regression)', () => {
  it('Keep it active', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    const opener = button(mounted.container, 'Mark X Premium as cancelled');
    press(opener);
    click(button(topDialog(), 'Keep it active'));
    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(true);
    expect(active()).toBe(opener);
  });

  it('Escape', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    const opener = button(mounted.container, 'Delete X Premium');
    press(opener);
    act(() => {
      topDialog().dispatchEvent(new Event('cancel', { cancelable: true }));
    });
    expect(noDialog()).toBe(true);
    expect(active()).toBe(opener);
  });

  it('the Close button', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    const opener = button(mounted.container, 'Rates');
    press(opener);
    click(button(topDialog(), 'Close Exchange rates'));
    expect(active()).toBe(opener);
  });

  it('Restore, Cancel', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium');
    mounted = mount(<App store={store} initialView="naughty" />);
    const opener = button(mounted.container, 'Restore X Premium');
    press(opener);
    click(button(topDialog(), 'Cancel'));
    expect(rowExists(mounted.container, 'seed-x-premium')).toBe(true);
    expect(active()).toBe(opener);
  });
});

describe('Manage categories: deleting a category (R8.9)', () => {
  it('lands on the "New category" field of the dialog that is still open, not on the page body', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    press(button(mounted.container, 'Categories'));
    const manager = topDialog();
    press(button(manager, 'Delete category Software'));
    expect(document.querySelectorAll('dialog[open]')).toHaveLength(2); // the manager and the confirmation
    click(button(topDialog(), 'Delete category'));

    expect(document.querySelectorAll('dialog[open]')).toHaveLength(1); // only the manager is left
    expect(manager.textContent).not.toContain('Delete category Software');
    expect(active()).not.toBe(body());
    expect(active()?.tagName).toBe('INPUT');
    expect(active()?.closest('dialog')).toBe(manager);
    const label = manager.querySelector(`label[for="${active()!.id}"]`);
    expect(label?.textContent).toBe('New category');
  });

  it('Cancel on that confirmation returns focus to the Delete button it came from', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    press(button(mounted.container, 'Categories'));
    const manager = topDialog();
    const opener = button(manager, 'Delete category Software');
    press(opener);
    click(button(topDialog(), 'Cancel'));
    expect(active()).toBe(opener);
  });
});

describe('Dismiss buttons (R8.9)', () => {
  it('the confirmation message: pressing Dismiss moves focus to the heading before the banner is removed', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    press(button(mounted.container, 'Mark X Premium as cancelled'));
    click(button(topDialog(), 'Mark cancelled'));
    expect(mounted.container.textContent).toContain('moved to the Naughty List');

    press(button(mounted.container, 'Dismiss'));
    expect(mounted.container.textContent).not.toContain('moved to the Naughty List');
    expect(active()).not.toBe(body());
    expect(activeId()).toBe(FOCUS_TARGETS.activeList);
  });

  it('on the Naughty List view the heading is that view\'s heading', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium');
    mounted = mount(<App store={store} initialView="naughty" />);
    press(button(mounted.container, 'Delete X Premium forever'));
    click(button(topDialog(), 'Delete forever'));
    press(button(mounted.container, 'Dismiss'));
    expect(activeId()).toBe(FOCUS_TARGETS.naughtyList);
  });

  it('the "moved to Uncategorized" notice: pressing Dismiss keeps focus on the page', () => {
    const doc = buildInitialData(exampleSeed);
    doc.subscriptions[0] = { ...doc.subscriptions[0]!, categoryId: 'gone' };
    const { store } = makeStore('2026-12-05', { storage: new FakeStore({ [STORAGE_KEY]: JSON.stringify(doc) }) });
    mounted = mount(<App store={store} />);
    expect(mounted.container.textContent).toContain('no longer exists');
    press(button(mounted.container, 'Dismiss'));
    expect(mounted.container.textContent).not.toContain('no longer exists');
    expect(activeId()).toBe(FOCUS_TARGETS.activeList);
  });
});

describe('the error screen (R8.9)', () => {
  it('after Reset replaces it with the app, focus lands on the app title, not the page body', () => {
    const storage = new FakeStore({ [STORAGE_KEY]: '{broken' });
    const { store } = makeStore('2026-12-05', { storage });
    mounted = mount(<App store={store} />);
    expect(mounted.container.textContent).toContain('Your saved data could not be loaded');

    press(button(mounted.container, 'Reset to demo data'));
    click(button(topDialog(), 'Reset'));

    expect(mounted.container.textContent).toContain('Subscription Manager');
    expect(mounted.container.textContent).not.toContain('could not be loaded');
    expect(active()).not.toBe(body());
    expect(activeId()).toBe(FOCUS_TARGETS.appTitle);
  });
});

describe('other actions that keep their element', () => {
  it('Reset to demo data (footer button stays): focus returns to that button', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    const footer = button(mounted.container, 'Reset to demo data');
    press(footer);
    click(button(topDialog(), 'Reset everything'));
    expect(active()).toBe(footer);
  });

  it('Add subscription, saved: focus returns to the Add button', () => {
    const { store } = makeStore();
    mounted = mount(<App store={store} />);
    const add = button(mounted.container, 'Add subscription');
    press(add);
    const dialog = topDialog();
    setField(dialog.querySelector<HTMLInputElement>('[data-field="name"]')!, 'Netflix');
    setField(dialog.querySelector<HTMLInputElement>('[data-field="price"]')!, '78');
    setField(dialog.querySelector<HTMLInputElement>('[data-field="renewalDate"]')!, '2026-12-20');
    click(button(dialog, 'Save'));
    expect(noDialog()).toBe(true);
    expect(active()).toBe(add);
  });
});
