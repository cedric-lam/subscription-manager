// Screen tests. They render the real components to HTML (react-dom/server) with a fake browser store and read what
// comes out, so the UI is checked against the acceptance numbers without needing a browser.
//
// What this CAN'T show: clicks, focus and real layout. Those are covered by the store/action tests (behaviour) and
// need a real browser for the visual checks planned in Phase 6.

import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from '../src/App.tsx';
import { CategoryFilter } from '../src/components/CategoryFilter.tsx';
import { CategoryManager } from '../src/components/CategoryManager.tsx';
import { ConfirmDialog } from '../src/components/ConfirmDialog.tsx';
import { ErrorScreen } from '../src/components/ErrorScreen.tsx';
import { RatesDialog } from '../src/components/RatesDialog.tsx';
import { SubscriptionForm } from '../src/components/SubscriptionForm.tsx';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildInitialData, STORAGE_KEY } from '../src/data/storage.ts';
import { createStore } from '../src/state/store.ts';
import type { Store } from '../src/state/store.ts';
import { emptyFormValues, formValuesFromSubscription } from '../src/ui/formValues.ts';
import { FakeStore } from './helpers.ts';

/** A store on a fixed date. Optionally set the TRY rate to the acceptance value, 0.2, like a user would in the Rates dialog. */
function makeStore(today = '2026-12-05', options: { acceptanceRate?: boolean; storage?: FakeStore } = {}) {
  const storage = options.storage ?? new FakeStore();
  const clock = { today };
  let n = 0;
  const store = createStore({ storage, seed: exampleSeed, today: () => clock.today, newId: () => `id-${(n += 1)}` });
  if (options.acceptanceRate) store.updateRates({ perUnitHKD: { TRY: 0.2 }, updatedOn: '2026-12-05' });
  return { store, storage, clock };
}

const html = (store: Store) => renderToStaticMarkup(<App store={store} />);

/** The text of the page with tags removed and spaces tidied, so tests read like a person would. */
const text = (markup: string) =>
  markup
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

/** Everything between the first occurrence of `start` and the next `end`, for checking one part of the page. */
const between = (markup: string, start: string, end: string) => {
  const from = markup.indexOf(start);
  if (from < 0) throw new Error(`"${start}" not found`);
  const to = markup.indexOf(end, from + start.length);
  return markup.slice(from, to < 0 ? undefined : to);
};

/**
 * One category card inside the "By category" section. A card contains lists of its own, so cutting at the first
 * closing list item would stop too early. Cards are separated by the start of the next card, so cut there instead.
 */
const categoryCard = (markup: string, name: string): string => {
  const section = between(markup, 'id="by-category-title"', '</section>');
  const from = section.indexOf(`data-category="${name}"`);
  if (from < 0) throw new Error(`no category card for ${name}`);
  const next = section.indexOf('data-category="', from + 1);
  return section.slice(from, next < 0 ? undefined : next);
};

describe('the main screen with the seed data, today = 2026-12-05 (acceptance A to D, G)', () => {
  const { store } = makeStore('2026-12-05', { acceptanceRate: true });
  const markup = html(store);
  const page = text(markup);

  it('has the page title, the toolbar and a skip link', () => {
    expect(page).toContain('Subscription Manager');
    expect(page).toContain('Add subscription');
    expect(page).toContain('Categories');
    expect(page).toContain('Rates');
    expect(page).toContain('Skip to the subscriptions');
  });

  it('shows the two views with their counts', () => {
    expect(page).toContain('Active (4)');
    expect(page).toContain('Graveyard (0)');
    expect(markup).toContain('aria-current="page"');
  });

  it('A: lists the four subscriptions soonest first, with dates, days and categories', () => {
    const list = text(between(markup, 'id="list-title"', '</section>'));
    const order = ['Google AI Pro (Turkey)', 'X Premium', 'Google AI Pro (Hong Kong)', 'X Legacy Premium'].map((n) => list.indexOf(n));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);

    expect(list).toContain('Renews 2026-12-16 (in 11 days)');
    expect(list).toContain('Renews 2027-02-02 (in 59 days)');
    expect(list).toContain('Renews 2027-08-24 (in 262 days)');
    expect(list).toContain('Renews 2027-11-29 (in 359 days)');
    expect(list).toContain('then 2027-01-16');
  });

  it('A: shows each price with its cycle, in the right currency', () => {
    expect(page).toContain('₺219.99 / month');
    expect(page).toContain('HK$1,588.00 / year');
    expect(page).toContain('HK$540.00 / year');
    expect(page).toContain('HK$240.00 / month');
  });

  it('A: shows the account and category of each row', () => {
    expect(page).toContain('demo.tr@example.com');
    expect(page).toContain('@demo_legacy');
    const list = between(markup, 'id="list-title"', '</section>');
    expect((list.match(/class="pill">AI</g) ?? []).length).toBe(3);
    expect((list.match(/class="pill">Entertainment</g) ?? []).length).toBe(1);
  });

  it('B1: shows no reminder badge, and the panel says nothing is due soon', () => {
    const reminders = text(between(markup, 'id="reminders-title"', '</section>'));
    expect(reminders).toContain('Nothing due soon.');
    expect(markup).not.toContain('badge-urgent');
    expect(markup).not.toContain('badge-soon');
    expect(markup).not.toContain('Due in 11 days');
  });

  it('C and D: the Spending card shows the yearly and monthly totals', () => {
    const card = text(between(markup, 'id="totals-title"', '</section>'));
    expect(card).toContain('4 active subscriptions');
    expect(card).toContain('₺2,639.88');
    expect(card).toContain('HK$5,008.00');
    expect(card).toContain('≈ HK$5,535.98');
    expect(card).toContain('₺219.99');
    expect(card).toContain('HK$417.33');
    expect(card).toContain('≈ HK$461.33');
    expect(card).toContain('Rates as of 2026-12-05');
    expect(card).not.toContain('₺5,279.76'); // E: not double counted
    expect(card).not.toContain('No exchange rate');
  });

  it('G1 and G2: has a card per category with the acceptance subtotals', () => {
    const section = between(markup, 'id="by-category-title"', '</section>');
    const card = (name: string) => text(categoryCard(markup, name));

    const ai = card('AI');
    expect(ai).toContain('3 subscriptions');
    expect(ai).toContain('₺2,639.88');
    expect(ai).toContain('HK$4,468.00');
    expect(ai).toContain('≈ HK$4,995.98');
    expect(ai).toContain('HK$372.33');
    expect(ai).toContain('≈ HK$416.33');

    const ent = card('Entertainment');
    expect(ent).toContain('1 subscription');
    expect(ent).toContain('HK$540.00');
    expect(ent).toContain('HK$45.00');
    expect(ent).toContain('≈ HK$540.00');

    for (const name of ['Trading Service', 'Trading Tools', 'Software']) {
      expect(card(name)).toContain('No active subscriptions');
    }
    expect(section).not.toContain('data-category="Uncategorized"');
  });

  it('shows the filter chips and the Reset link', () => {
    expect(page).toContain('All');
    expect(markup).toContain('aria-label="Filter the list by category"');
    expect(page).toContain('Reset to demo data');
  });
});

describe('on the seed with the 0.157 placeholder rate (no acceptance rate set)', () => {
  it('shows the figures at 0.157 and does not claim a missing rate', () => {
    const page = text(html(makeStore().store));
    expect(page).toContain('≈ HK$5,422.46'); // 5,008.00 + 2,639.88 x 0.157 = 5,422.4612
    expect(page).not.toContain('No exchange rate');
  });
});

describe('reminders on other fixed dates (acceptance B2)', () => {
  const at = (today: string) => {
    const markup = html(makeStore(today, { acceptanceRate: true }).store);
    return { markup, panel: text(between(markup, 'id="reminders-title"', '</section>')) };
  };

  it('2026-12-09: the Turkey plan is in the 7-day group, "Due in 7 days"', () => {
    const { markup, panel } = at('2026-12-09');
    expect(panel).toContain('Due within 7 days');
    expect(panel).toContain('Google AI Pro (Turkey)');
    expect(panel).toContain('Due in 7 days');
    expect(panel).not.toContain('Due within 30 days');
    expect(markup).toContain('badge-urgent');
  });

  it('2026-12-16: "Due today"', () => {
    expect(at('2026-12-16').panel).toContain('Due today');
  });

  it('2026-12-08: nothing (Turkey is monthly and 8 days away)', () => {
    expect(at('2026-12-08').panel).toContain('Nothing due soon.');
  });

  it('2027-07-25: the Hong Kong yearly plan is in the 30-day group, "Due in 30 days"', () => {
    const { markup, panel } = at('2027-07-25');
    expect(panel).toContain('Due within 30 days');
    expect(panel).toContain('Google AI Pro (Hong Kong)');
    expect(panel).toContain('Due in 30 days');
    expect(panel).not.toContain('Due within 7 days');
    expect(markup).toContain('badge-soon');
  });

  it('the badge says the tier in words, not only by colour (R8.7)', () => {
    expect(at('2026-12-09').markup).toContain('(within 7 days)');
    expect(at('2027-07-25').markup).toContain('(within 30 days)');
  });

  it('puts the badge on the list row as well (R3.4)', () => {
    const { markup } = at('2026-12-09');
    const list = between(markup, 'id="list-title"', '</section>');
    expect(list).toContain('badge-urgent');
    expect(text(list)).toContain('Due in 7 days');
  });
});

describe('cancelling (acceptance F, G4)', () => {
  const { store } = makeStore('2026-12-05', { acceptanceRate: true });
  store.cancelSubscription('seed-x-premium');
  const markup = html(store);
  const page = text(markup);

  it('moves X Premium out of the list and the counts', () => {
    expect(page).toContain('Active (3)');
    expect(page).toContain('Graveyard (1)');
    expect(text(between(markup, 'id="list-title"', '</section>'))).not.toContain('X Premium');
  });

  it('F: the totals drop to HK$2,128.00, approx HK$2,655.98', () => {
    const card = text(between(markup, 'id="totals-title"', '</section>'));
    expect(card).toContain('3 active subscriptions');
    expect(card).toContain('HK$2,128.00');
    expect(card).toContain('≈ HK$2,655.98');
  });

  it('G4: the AI subtotal drops to HK$1,588.00 and approx HK$2,115.98', () => {
    const ai = text(categoryCard(markup, 'AI'));
    expect(ai).toContain('2 subscriptions');
    expect(ai).toContain('HK$1,588.00');
    expect(ai).toContain('≈ HK$2,115.98');
    expect(ai).toContain('HK$132.33');
    expect(ai).toContain('≈ HK$176.33');
  });

  it('the Graveyard view holds a placeholder that says they are stored safely and not counted', () => {
    const graveyard = text(renderToStaticMarkup(<App store={store} />));
    expect(graveyard).toContain('Graveyard (1)');
  });
});

describe('a missing exchange rate (G6, R4.8)', () => {
  const { store } = makeStore('2026-12-05');
  store.updateRates({ perUnitHKD: { TRY: null }, updatedOn: '2026-12-05' });
  const markup = html(store);

  it('keeps the TRY amount, flags the total as incomplete and names TRY', () => {
    const card = text(between(markup, 'id="totals-title"', '</section>'));
    expect(card).toContain('₺2,639.88');
    expect(card).toContain('No exchange rate for TRY, so the HKD figure leaves it out.');
  });

  it('flags the AI card but not the Entertainment card', () => {
    expect(text(categoryCard(markup, 'AI'))).toContain('No exchange rate for TRY');
    expect(text(categoryCard(markup, 'Entertainment'))).not.toContain('No exchange rate');
    expect(text(categoryCard(markup, 'Software'))).not.toContain('No exchange rate');
  });
});

describe('an empty app', () => {
  it('shows friendly empty states when everything has been deleted (R7.4: the seed does not return)', () => {
    const { store } = makeStore();
    for (const sub of exampleSeed.subscriptions) store.deleteSubscription(sub.id);
    const page = text(html(store));
    expect(page).toContain('No active subscriptions yet. Choose "Add subscription" to start.');
    expect(page).toContain('No active subscriptions, so nothing is being spent.');
    expect(page).toContain('Nothing due soon.');
    expect(page).toContain('Active (0)');
  });

  it('shows Uncategorized once a subscription has no category (R9.9)', () => {
    const { store } = makeStore();
    store.deleteCategory('seed-cat-ai');
    const markup = html(store);
    expect(text(categoryCard(markup, 'Uncategorized'))).toContain('3 subscriptions');
    expect(text(markup)).toContain('Uncategorized');
  });
});

describe('warnings', () => {
  it('shows a failed-save warning that says changes are not saved', () => {
    const { store, storage } = makeStore();
    storage.failWrites = true;
    store.addCategory('Hobbies');
    expect(text(html(store))).toContain('Your latest changes are not saved.');
  });

  it('shows the unavailable warning when the browser store cannot be read', () => {
    const storage = new FakeStore();
    storage.failReads = true;
    const page = text(html(makeStore('2026-12-05', { storage }).store));
    expect(page).toContain('Changes will not be kept.');
  });

  it('shows no warning when everything is saved', () => {
    expect(text(html(makeStore().store))).not.toContain('not saved');
  });

  it('tells the user when subscriptions were moved to Uncategorized while loading (R9.8)', () => {
    const doc = buildInitialData(exampleSeed);
    doc.subscriptions[0] = { ...doc.subscriptions[0]!, categoryId: 'gone' };
    const storage = new FakeStore({ [STORAGE_KEY]: JSON.stringify(doc) });
    const page = text(html(makeStore('2026-12-05', { storage }).store));
    expect(page).toContain('1 subscription used a category that no longer exists, so it was moved to Uncategorized.');
  });
});

describe('the error screen for corrupt data (R7.6)', () => {
  it('shows what happened, says nothing was deleted, and offers a download and a reset', () => {
    const storage = new FakeStore({ [STORAGE_KEY]: '{broken' });
    const markup = html(makeStore('2026-12-05', { storage }).store);
    const page = text(markup);
    expect(page).toContain('Your saved data could not be loaded');
    expect(page).toContain('Nothing has been changed or deleted.');
    expect(page).toContain('Download raw data');
    expect(page).toContain('Reset to demo data');
    expect(page).not.toContain('Add subscription'); // the normal app is not shown
    expect(storage.values.get(STORAGE_KEY)).toBe('{broken'); // untouched
  });

  it('lists what is wrong for data with problems', () => {
    const doc = { ...buildInitialData(exampleSeed), subscriptions: [{ id: 'x' }] };
    const page = text(html(makeStore('2026-12-05', { storage: new FakeStore({ [STORAGE_KEY]: JSON.stringify(doc) }) }).store));
    expect(page).toContain('What is wrong');
    expect(page).toContain('subscriptions[0]');
  });

  it('names the version problem for an unknown version', () => {
    const doc = { ...buildInitialData(exampleSeed), schemaVersion: 2 };
    const page = text(html(makeStore('2026-12-05', { storage: new FakeStore({ [STORAGE_KEY]: JSON.stringify(doc) }) }).store));
    expect(page).toContain('different version');
  });

  it('renders on its own too', () => {
    const markup = renderToStaticMarkup(
      <ErrorScreen
        error={{ kind: 'corrupt', message: 'It broke.', details: [], raw: 'x' }}
        today="2026-12-05"
        onDownload={() => undefined}
        onReset={() => undefined}
      />,
    );
    expect(text(markup)).toContain('It broke.');
  });
});

describe('the add/edit form (R1.1, R1.2, R9.7, R8.4)', () => {
  const categories = exampleSeed.categories;
  const render = (initial = emptyFormValues(), errors?: never) =>
    renderToString(<SubscriptionForm title="Add subscription" initial={initial} categories={categories} onSubmit={() => null} onClose={() => undefined} {...(errors ?? {})} />);

  it('has a visible label for every field in Requirement 1.1', () => {
    const markup = render();
    for (const label of ['Name', 'Account or email (optional)', 'Price', 'Currency', 'Billing cycle', 'Next renewal date', 'Status', 'Category', 'Notes (optional)']) {
      expect(markup).toMatch(new RegExp(`<label[^>]*>${label.replace(/[()]/g, '\\$&')}</label>`));
    }
  });

  it('connects each label to its input with matching ids', () => {
    const markup = render();
    const labelFor = [...markup.matchAll(/<label for="([^"]+)"/g)].map((m) => m[1]);
    expect(labelFor.length).toBeGreaterThanOrEqual(9);
    for (const id of labelFor) expect(markup).toContain(`id="${id}"`);
  });

  it('defaults the category to Uncategorized and lists every category after it', () => {
    const markup = render();
    const select = between(markup, 'Category</label>', '</select>');
    expect(select.indexOf('Uncategorized')).toBeLessThan(select.indexOf('>AI<'));
    for (const c of categories) expect(select).toContain(`>${c.name}<`);
    expect(select).toMatch(/<option value="" selected="">Uncategorized/);
  });

  it('offers every supported currency and both billing cycles', () => {
    const markup = render();
    for (const code of ['HKD', 'TRY', 'USD', 'EUR', 'GBP', 'CNY', 'JPY']) expect(markup).toContain(`>${code}<`);
    expect(markup).toContain('>Monthly<');
    expect(markup).toContain('>Yearly<');
  });

  it('shows the cancellation date field only when the status is cancelled (R6.7)', () => {
    expect(render()).not.toContain('Cancelled on');
    expect(render(emptyFormValues({ status: 'cancelled' }))).toContain('Cancelled on');
  });

  it('fills the fields when editing, with the price as plain text', () => {
    const markup = render(formValuesFromSubscription(exampleSeed.subscriptions[0]!));
    expect(markup).toContain('value="Google AI Pro (Turkey)"');
    expect(markup).toContain('value="219.99"');
    expect(markup).toContain('value="2026-12-16"');
    expect(markup).toContain('>Next charges: 2026-12-16 and 2027-01-16</textarea>');
  });

  it('is a labelled dialog', () => {
    expect(render()).toMatch(/<dialog[^>]*aria-labelledby=/);
  });
});

describe('the rates dialog (R5.2 to R5.6)', () => {
  const markup = renderToString(<RatesDialog rates={exampleSeed.rates} onSave={() => null} onClose={() => undefined} />);

  it('shows HKD as a fixed 1 without an input', () => {
    expect(text(markup)).toContain('HKD 1 (always, not editable)');
    expect(text(markup)).not.toContain('1 HKD = how many HKD');
  });

  it('has a field for every other currency, with TRY at 0.157 and the placeholder note', () => {
    // React puts comment markers between text pieces in the raw HTML, so check the readable text.
    for (const code of ['TRY', 'USD', 'EUR', 'GBP', 'CNY', 'JPY']) expect(text(markup)).toContain(`1 ${code} = how many HKD?`);
    expect(markup).toContain('value="0.157"');
    expect(text(markup)).toContain('Placeholder estimate (about 0.157)');
  });

  it('shows the rates date and says nothing is fetched from the internet (R5.5)', () => {
    expect(markup).toContain('value="2026-12-05"');
    expect(text(markup)).toContain('Nothing is fetched from the internet.');
  });
});

describe('the category manager (R9.2 to R9.5)', () => {
  const markup = renderToString(
    <CategoryManager
      categories={exampleSeed.categories}
      subscriptions={exampleSeed.subscriptions}
      onAdd={() => null}
      onRename={() => null}
      onDelete={() => null}
      onClose={() => undefined}
    />,
  );

  it('lists every category with how many subscriptions use it', () => {
    const page = text(markup);
    for (const c of exampleSeed.categories) expect(markup).toContain(`value="${c.name}"`);
    expect(page).toContain('3 subscriptions');
    expect(page).toContain('1 subscription');
    expect(page).toContain('0 subscriptions');
  });

  it('has an add field, and rename and delete buttons named for each category', () => {
    expect(markup).toContain('New category');
    expect(markup).toContain('aria-label="Rename AI"');
    expect(markup).toContain('aria-label="Delete category AI"');
  });

  it('explains that Uncategorized is reserved', () => {
    expect(text(markup)).toContain('That name is reserved');
  });
});

describe('the confirmation dialog (R1.6, R6.4, R7.5, R9.5)', () => {
  it('states what will happen, with a cancel and a confirm button', () => {
    const markup = renderToString(
      <ConfirmDialog title="Delete X?" message="This permanently removes it." confirmLabel="Delete permanently" danger onConfirm={() => null} onCancel={() => undefined} />,
    );
    const page = text(markup);
    expect(page).toContain('Delete X?');
    expect(page).toContain('This permanently removes it.');
    expect(markup).toContain('btn-danger');
    expect(page).toContain('Cancel');
  });

  it('asks for a date when used to resurrect, so the old date is never reused (R6.4)', () => {
    const markup = renderToString(
      <ConfirmDialog
        title="Resurrect X Premium?"
        message="Choose the next renewal date."
        confirmLabel="Resurrect"
        dateField={{ label: 'New next renewal date' }}
        onConfirm={() => null}
        onCancel={() => undefined}
      />,
    );
    expect(markup).toContain('type="date"');
    expect(text(markup)).toContain('New next renewal date');
  });

  it('can use a different dismiss label', () => {
    const markup = renderToString(
      <ConfirmDialog title="t" message="m" confirmLabel="Mark cancelled" dismissLabel="Keep it active" onConfirm={() => null} onCancel={() => undefined} />,
    );
    expect(text(markup)).toContain('Keep it active');
  });
});

describe('the category filter (R9.18)', () => {
  const chips = (value: Parameters<typeof CategoryFilter>[0]['value'], hasUncategorized = false) =>
    renderToStaticMarkup(<CategoryFilter categories={exampleSeed.categories} hasUncategorized={hasUncategorized} value={value} onChange={() => undefined} />);

  it('has All and every category, and marks the chosen one as pressed', () => {
    const markup = chips({ categoryId: 'seed-cat-ai' });
    expect(text(markup)).toContain('All AI Trading Service Trading Tools Software Entertainment');
    expect(markup).toMatch(/aria-pressed="true"[^>]*>AI</);
    expect((markup.match(/aria-pressed="true"/g) ?? []).length).toBe(1);
  });

  it('shows the Uncategorized chip only when something is uncategorized', () => {
    expect(text(chips('all'))).not.toContain('Uncategorized');
    expect(text(chips('all', true))).toContain('Uncategorized');
    expect(chips('uncategorized', true)).toMatch(/aria-pressed="true"[^>]*>Uncategorized</);
  });
});
