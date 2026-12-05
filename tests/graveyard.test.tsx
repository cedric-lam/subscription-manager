// The Graveyard view [R6, R8.2], rendered to HTML. Clicks and real layout need a browser (Phase 6).

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Graveyard } from '../src/components/Graveyard.tsx';
import { TombstoneCard } from '../src/components/TombstoneCard.tsx';
import { computeCancelledTotals, presentTotals } from '../src/domain/totals.ts';
import { exampleSeed } from '../src/data/seed.example.ts';
import { deleted, movedToGraveyard, resurrected } from '../src/ui/messages.ts';
import { FakeStore } from './helpers.ts';
import { html, makeStore, text, tombstone } from './screenHelpers.tsx';
import { buildInitialData, STORAGE_KEY } from '../src/data/storage.ts';

const TODAY = '2026-12-05';

describe('after cancelling X Premium (acceptance F), the Graveyard view', () => {
  const { store } = makeStore(TODAY, { acceptanceRate: true });
  store.cancelSubscription('seed-x-premium');
  const markup = html(store, 'graveyard');
  const card = text(tombstone(markup, 'seed-x-premium'));

  it('uses the Graveyard theme, and the Active view uses the main theme', () => {
    expect(markup).toContain('data-theme="graveyard"');
    expect(html(store, 'active')).toContain('data-theme="main"');
    expect(html(store, 'active')).not.toContain('data-theme="graveyard"');
  });

  it('shows the Graveyard tab as the current page, with the count', () => {
    const page = text(markup);
    expect(page).toContain('Graveyard (1)');
    expect(page).toContain('Active (3)');
    expect(markup).toMatch(/aria-current="page"[^>]*>Graveyard \(/);
  });

  it('shows the tombstone with everything Requirement 6.3 lists', () => {
    expect(card).toContain('X Premium'); // name
    expect(card).toContain('@demo_user'); // account
    expect(card).toContain('AI'); // category
    expect(card).toContain('Last price: HK$240.00 / month'); // last price and cycle
    expect(card).toContain('Cancelled on 2026-12-05'); // cancellation date
    expect(card).toContain('Paid until 2027-02-02, then HK$240/month'); // notes
  });

  it('has the Halloween wording and the two actions, each named for the subscription (R8.2)', () => {
    expect(card).toContain('Rest in peace');
    expect(card).toContain('Resurrect');
    expect(card).toContain('Delete forever');
    const raw = tombstone(markup, 'seed-x-premium');
    expect(raw).toContain('aria-label="Resurrect X Premium"');
    expect(raw).toContain('aria-label="Delete X Premium forever"');
  });

  it('shows the money no longer spent, apart from the active totals (R6.8)', () => {
    const summary = text(markup.slice(markup.indexOf('id="no-longer-spent-title"')));
    expect(summary).toContain('No longer spent');
    expect(summary).toContain('1 cancelled subscription');
    expect(summary).toContain('HK$240.00'); // per month
    expect(summary).toContain('HK$2,880.00'); // per year
    expect(summary).toContain('≈ HK$2,880.00');
  });

  it('does not show the active totals, reminders or list here, so the two are never mixed (R6.8)', () => {
    const page = text(markup);
    expect(page).not.toContain('Spending');
    expect(page).not.toContain('Reminders');
    expect(page).not.toContain('By category');
    expect(page).not.toContain('HK$2,128.00'); // the active yearly total after cancelling
    expect(page).not.toContain('Soonest renewal first');
  });

  it('and the Active view never shows the money no longer spent, or the cancelled subscription', () => {
    const active = text(html(store, 'active'));
    expect(active).not.toContain('No longer spent');
    expect(active).not.toContain('Rest in peace');
    expect(text(html(store, 'active').slice(html(store, 'active').indexOf('id="list-title"')))).not.toContain('X Premium');
  });

  it('has no empty-state text', () => {
    expect(text(markup)).not.toContain('Nothing buried here yet');
  });
});

describe('an empty Graveyard (R6.6)', () => {
  const markup = html(makeStore().store, 'graveyard');

  it('says "Nothing buried here yet"', () => {
    expect(text(markup)).toContain('Nothing buried here yet');
  });

  it('shows a ghost that screen readers skip, and no summary or tombstones', () => {
    expect(markup).toMatch(/class="ghost" aria-hidden="true"/);
    expect(text(markup)).not.toContain('No longer spent');
    expect(markup).not.toContain('class="tombstone"');
    expect(text(markup)).toContain('Graveyard (0)');
  });
});

describe('several cancelled subscriptions', () => {
  it('lists the most recently cancelled first (R6.3)', () => {
    const later = makeStore('2026-12-05', { acceptanceRate: true });
    later.store.cancelSubscription('seed-x-legacy-premium');
    later.clock.today = '2026-12-09';
    later.store.cancelSubscription('seed-google-ai-pro-tr');
    later.clock.today = '2026-12-07';
    later.store.cancelSubscription('seed-x-premium');

    const markup = html(later.store, 'graveyard');
    const order = ['seed-google-ai-pro-tr', 'seed-x-premium', 'seed-x-legacy-premium'].map((id) =>
      markup.indexOf(`data-subscription-id="${id}"`),
    );
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order); // 9 Dec, then 7 Dec, then 5 Dec
  });

  it('adds up each currency separately and gives one HKD approx (R6.8)', () => {
    const both = makeStore(TODAY, { acceptanceRate: true });
    both.store.cancelSubscription('seed-x-premium');
    both.store.cancelSubscription('seed-google-ai-pro-tr');
    const summary = text(html(both.store, 'graveyard'));
    expect(summary).toContain('2 cancelled subscriptions');
    expect(summary).toContain('₺2,639.88'); // per year, original currency
    expect(summary).toContain('HK$2,880.00');
    expect(summary).toContain('≈ HK$3,407.98'); // 2,880.00 + 2,639.88 x 0.2
    expect(summary).toContain('₺219.99'); // per month
  });

  it('still counts only the cancelled ones: the active view totals are unchanged by them', () => {
    const both = makeStore(TODAY, { acceptanceRate: true });
    both.store.cancelSubscription('seed-x-premium');
    both.store.cancelSubscription('seed-google-ai-pro-tr');
    const active = text(html(both.store, 'active'));
    expect(active).toContain('2 active subscriptions');
    expect(active).toContain('HK$1,588.00 / year'); // the Hong Kong plan is still active
    expect(active).toContain('HK$540.00 / year'); // and so is X Legacy Premium
    expect(active).not.toContain('₺2,639.88'); // the Turkey plan is cancelled, so its yearly total is gone from the page
    expect(active).not.toContain('HK$2,880.00'); // and so is X Premium's
  });
});

describe('a missing exchange rate in the Graveyard (R4.8)', () => {
  it('names the currency that is left out of the HKD figure', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-google-ai-pro-tr');
    store.updateRates({ perUnitHKD: { TRY: null }, updatedOn: TODAY });
    const page = text(html(store, 'graveyard'));
    expect(page).toContain('₺2,639.88');
    expect(page).toContain('No exchange rate for TRY, so the HKD figure leaves it out.');
  });

  it('is not flagged when only an ACTIVE subscription uses the missing currency', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium'); // HKD only
    store.updateRates({ perUnitHKD: { TRY: null }, updatedOn: TODAY }); // the Turkey plan is still active
    expect(text(html(store, 'graveyard'))).not.toContain('No exchange rate');
  });
});

describe('TombstoneCard on its own', () => {
  const render = (overrides: Partial<(typeof exampleSeed.subscriptions)[number]> = {}, categoryName = 'AI') =>
    text(
      renderToStaticMarkup(
        <ul>
          <TombstoneCard
            subscription={{ ...exampleSeed.subscriptions[3]!, status: 'cancelled', cancelledOn: '2026-12-05', ...overrides }}
            categoryName={categoryName}
            onResurrect={() => undefined}
            onDelete={() => undefined}
          />
        </ul>,
      ),
    );

  it('says Uncategorized for a subscription with no category', () => {
    expect(render({ categoryId: null }, 'Uncategorized')).toContain('Uncategorized');
  });

  it('says the date is unknown instead of failing when there is no cancellation date', () => {
    const { cancelledOn: _removed, ...rest } = { ...exampleSeed.subscriptions[3]!, status: 'cancelled' as const, cancelledOn: '2026-12-05' };
    const page = text(
      renderToStaticMarkup(
        <ul>
          <TombstoneCard subscription={rest} categoryName="AI" onResurrect={() => undefined} onDelete={() => undefined} />
        </ul>,
      ),
    );
    expect(page).toContain('Cancelled (date unknown)');
    expect(page).toContain('Rest in peace');
  });

  it('leaves out the account and notes when they are empty', () => {
    const page = render({ account: '', notes: '' });
    expect(page).not.toContain('@demo_user');
    expect(page).not.toContain('Paid until');
    expect(page).toContain('Last price: HK$240.00 / month');
  });

  it('shows the price in the original currency', () => {
    expect(render({ ...exampleSeed.subscriptions[0]! })).toContain('Last price: ₺219.99 / month');
  });
});

describe('Graveyard on its own', () => {
  it('renders from the pieces it is given', () => {
    const subs = exampleSeed.subscriptions.map((s) => (s.id === 'seed-x-premium' ? { ...s, status: 'cancelled' as const, cancelledOn: TODAY } : s));
    const totals = presentTotals(computeCancelledTotals(subs, { perUnitHKD: { TRY: 0.2 }, updatedOn: TODAY }));
    const page = text(
      renderToStaticMarkup(
        <Graveyard
          cancelled={subs.filter((s) => s.status === 'cancelled')}
          categories={exampleSeed.categories}
          noLongerSpent={totals}
          ratesUpdatedOn={TODAY}
          onResurrect={() => undefined}
          onDelete={() => undefined}
        />,
      ),
    );
    expect(page).toContain('The Graveyard');
    expect(page).toContain('Cancelled subscriptions rest here. They are not counted in any total on the Active view.');
    expect(page).toContain('Rates as of 2026-12-05');
  });
});

describe('confirmation messages', () => {
  it('say what happened to the named subscription', () => {
    expect(movedToGraveyard('X Premium')).toBe('X Premium moved to the Graveyard. It no longer counts in the totals.');
    expect(resurrected('X Premium')).toBe('X Premium is back in the Active list.');
    expect(deleted('X Premium')).toBe('X Premium was deleted.');
  });
});

describe('the Graveyard with data that came from storage', () => {
  it('shows a cancelled subscription that was saved earlier, in the Graveyard and not the list', () => {
    const doc = buildInitialData(exampleSeed);
    doc.subscriptions = doc.subscriptions.map((s) =>
      s.id === 'seed-x-legacy-premium' ? { ...s, status: 'cancelled' as const, cancelledOn: '2026-11-20' } : s,
    );
    const { store } = makeStore(TODAY, { storage: new FakeStore({ [STORAGE_KEY]: JSON.stringify(doc) }) });
    const graveyard = text(html(store, 'graveyard'));
    expect(graveyard).toContain('X Legacy Premium');
    expect(graveyard).toContain('Cancelled on 2026-11-20');
    expect(graveyard).toContain('Entertainment');
    expect(text(html(store, 'active').slice(html(store, 'active').indexOf('id="list-title"')))).not.toContain('X Legacy Premium');
  });
});
