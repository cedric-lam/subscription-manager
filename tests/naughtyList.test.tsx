// The Naughty List view [R6, R8.2, R11], rendered to HTML. Clicks and real layout need a browser (Phase 6).

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createMusicPlayer } from '../src/audio/musicPlayer.ts';
import type { AudioContextLike } from '../src/audio/musicPlayer.ts';
import { ChristmasArt } from '../src/components/ChristmasArt.tsx';
import { GiftTagCard } from '../src/components/GiftTagCard.tsx';
import { NaughtyList } from '../src/components/NaughtyList.tsx';
import { exampleSeed } from '../src/data/seed.example.ts';
import { buildInitialData, STORAGE_KEY } from '../src/data/storage.ts';
import { computeCancelledTotals, presentTotals } from '../src/domain/totals.ts';
import { deleted, movedToNaughty, restored } from '../src/ui/messages.ts';
import { FakeStore } from './helpers.ts';
import { giftTag, html, makeStore, text } from './screenHelpers.tsx';

const TODAY = '2026-12-05';

describe('after cancelling X Premium (acceptance F), the Naughty List view', () => {
  const { store } = makeStore(TODAY, { acceptanceRate: true });
  store.cancelSubscription('seed-x-premium');
  const markup = html(store, 'naughty');
  const card = text(giftTag(markup, 'seed-x-premium'));

  it('uses the Christmas theme, and the Active view keeps the main theme', () => {
    expect(markup).toContain('data-theme="christmas"');
    expect(html(store, 'active')).toContain('data-theme="main"');
    expect(html(store, 'active')).not.toContain('data-theme="christmas"');
  });

  it('shows the Naughty List tab as the current page, with the count', () => {
    const page = text(markup);
    expect(page).toContain('Naughty List (1)');
    expect(page).toContain('Active (3)');
    expect(markup).toMatch(/aria-current="page"[^>]*>Naughty List \(/);
  });

  it('has the heading "The Naughty List"', () => {
    expect(text(markup)).toContain('The Naughty List');
  });

  it('shows the gift tag with everything Requirement 6.3 lists', () => {
    expect(card).toContain('X Premium'); // name
    expect(card).toContain('@demo_user'); // account
    expect(card).toContain('AI'); // category
    expect(card).toContain('Last price: HK$240.00 / month'); // last price and cycle
    expect(card).toContain('Cancelled on 2026-12-05'); // cancellation date
    expect(card).toContain('Paid until 2027-02-02, then HK$240/month'); // notes
  });

  it('has the two actions, Restore and Delete forever, each named for the subscription', () => {
    expect(card).toContain('Restore');
    expect(card).toContain('Delete forever');
    const raw = giftTag(markup, 'seed-x-premium');
    expect(raw).toContain('aria-label="Restore X Premium"');
    expect(raw).toContain('aria-label="Delete X Premium forever"');
  });

  it('draws the tag with a ribbon strip that screen readers skip', () => {
    expect(giftTag(markup, 'seed-x-premium')).toMatch(/<span class="gift-tag-ribbon" aria-hidden="true">/);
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
    const active = html(store, 'active');
    expect(text(active)).not.toContain('No longer spent');
    expect(text(active.slice(active.indexOf('id="list-title"')))).not.toContain('X Premium');
  });

  it('has no empty-state text', () => {
    expect(text(markup)).not.toContain('Nothing on the naughty list');
  });
});

describe('the Halloween theme is gone', () => {
  const { store } = makeStore(TODAY, { acceptanceRate: true });
  store.cancelSubscription('seed-x-premium');
  const everything = [html(store, 'naughty'), html(makeStore().store, 'naughty'), html(store, 'active')].join('\n');

  it('has none of the old wording, shapes or pictures', () => {
    for (const old of ['Rest in peace', 'R.I.P', 'Graveyard', 'Resurrect', 'tombstone', 'ghost', 'fog', 'Halloween', 'buried']) {
      expect(everything.toLowerCase(), old).not.toContain(old.toLowerCase());
    }
  });
});

describe('an empty Naughty List (R6.6)', () => {
  const markup = html(makeStore().store, 'naughty');

  it('says "Nothing on the naughty list"', () => {
    expect(text(markup)).toContain('Nothing on the naughty list');
  });

  it('shows the tree and reindeer picture in the empty state as well as in the header', () => {
    expect((markup.match(/class="christmas-art christmas-art-header"/g) ?? []).length).toBe(1);
    expect((markup.match(/class="christmas-art christmas-art-empty"/g) ?? []).length).toBe(1);
  });

  it('has no summary and no gift tags', () => {
    expect(text(markup)).not.toContain('No longer spent');
    expect(markup).not.toContain('class="gift-tag"');
    expect(text(markup)).toContain('Naughty List (0)');
  });

  it('has the picture in the header when there are gift tags too, but not in a second empty state', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium');
    const withTags = html(store, 'naughty');
    expect((withTags.match(/class="christmas-art /g) ?? []).length).toBe(1);
  });
});

describe('the Christmas picture: inline SVG, no emoji, decorative', () => {
  const art = renderToStaticMarkup(<ChristmasArt />);

  it('is an inline SVG that screen readers skip', () => {
    expect(art).toMatch(/^<svg /);
    expect(art).toContain('aria-hidden="true"');
    expect(art).toContain('focusable="false"');
  });

  it('draws a tree with a star and ornaments, and a reindeer with antlers and a red nose', () => {
    for (const part of ['art-tree', 'art-star', 'art-ornament-red', 'art-ornament-gold', 'art-reindeer', 'art-antler', 'art-nose']) {
      expect(art, part).toContain(part);
    }
  });

  it('loads nothing from anywhere: no image, link or script', () => {
    expect(art).not.toMatch(/<image|<img|href=|src=|<script|url\(/i);
  });

  it('comes in two sizes', () => {
    expect(renderToStaticMarkup(<ChristmasArt size="empty" />)).toContain('christmas-art-empty');
    expect(renderToStaticMarkup(<ChristmasArt size="header" />)).toContain('christmas-art-header');
  });
});

describe('no emoji anywhere in the Naughty List view', () => {
  // Extended_Pictographic covers emoji and pictographs. The picture is SVG, not emoji.
  const emoji = /\p{Extended_Pictographic}/u;
  const { store } = makeStore(TODAY, { acceptanceRate: true });
  store.cancelSubscription('seed-x-premium');

  it('is clean with gift tags', () => {
    expect(emoji.test(html(store, 'naughty'))).toBe(false);
  });

  it('is clean when empty', () => {
    expect(emoji.test(html(makeStore().store, 'naughty'))).toBe(false);
  });
});

describe('several cancelled subscriptions', () => {
  it('lists the most recently cancelled first (R6.3)', () => {
    const later = makeStore('2026-12-05', { acceptanceRate: true });
    later.store.cancelSubscription('seed-x-legacy-premium'); // 5 Dec
    later.clock.today = '2026-12-09';
    later.store.cancelSubscription('seed-google-ai-pro-tr'); // 9 Dec
    later.clock.today = '2026-12-07';
    later.store.cancelSubscription('seed-x-premium'); // 7 Dec

    const markup = html(later.store, 'naughty');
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
    const summary = text(html(both.store, 'naughty'));
    expect(summary).toContain('2 cancelled subscriptions');
    expect(summary).toContain('₺2,639.88'); // per year, original currency
    expect(summary).toContain('HK$2,880.00');
    expect(summary).toContain('≈ HK$3,407.98'); // 2,880.00 + 2,639.88 x 0.2
    expect(summary).toContain('₺219.99'); // per month
  });

  it('keeps the active view counting only the active ones', () => {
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

describe('a missing exchange rate on the Naughty List (R4.8)', () => {
  it('names the currency that is left out of the HKD figure', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-google-ai-pro-tr');
    store.updateRates({ perUnitHKD: { TRY: null }, updatedOn: TODAY });
    const page = text(html(store, 'naughty'));
    expect(page).toContain('₺2,639.88');
    expect(page).toContain('No exchange rate for TRY, so the HKD figure leaves it out.');
  });

  it('is not flagged when only an ACTIVE subscription uses the missing currency', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium'); // HKD only
    store.updateRates({ perUnitHKD: { TRY: null }, updatedOn: TODAY }); // the Turkey plan is still active
    expect(text(html(store, 'naughty'))).not.toContain('No exchange rate');
  });
});

describe('GiftTagCard on its own', () => {
  const sub = { ...exampleSeed.subscriptions[3]!, status: 'cancelled' as const, cancelledOn: '2026-12-05' };
  const render = (overrides: Partial<typeof sub> = {}, categoryName = 'AI') =>
    text(
      renderToStaticMarkup(
        <ul>
          <GiftTagCard subscription={{ ...sub, ...overrides }} categoryName={categoryName} onRestore={() => undefined} onDelete={() => undefined} />
        </ul>,
      ),
    );

  it('says Uncategorized for a subscription with no category', () => {
    expect(render({ categoryId: null }, 'Uncategorized')).toContain('Uncategorized');
  });

  it('says the date is unknown instead of failing when there is no cancellation date', () => {
    const noDate = { ...exampleSeed.subscriptions[3]!, status: 'cancelled' as const };
    expect(noDate).not.toHaveProperty('cancelledOn');
    const page = text(
      renderToStaticMarkup(
        <ul>
          <GiftTagCard subscription={noDate} categoryName="AI" onRestore={() => undefined} onDelete={() => undefined} />
        </ul>,
      ),
    );
    expect(page).toContain('Cancelled (date unknown)');
  });

  it('leaves out the account and notes when they are empty', () => {
    const page = render({ account: '', notes: '' });
    expect(page).not.toContain('@demo_user');
    expect(page).not.toContain('Paid until');
    expect(page).toContain('Last price: HK$240.00 / month');
  });

  it('shows the price in the original currency', () => {
    expect(render({ ...exampleSeed.subscriptions[0]!, status: 'cancelled' as const })).toContain('Last price: ₺219.99 / month');
  });
});

describe('NaughtyList on its own', () => {
  it('renders from the pieces it is given', () => {
    const subs = exampleSeed.subscriptions.map((s) => (s.id === 'seed-x-premium' ? { ...s, status: 'cancelled' as const, cancelledOn: TODAY } : s));
    const totals = presentTotals(computeCancelledTotals(subs, { perUnitHKD: { TRY: 0.2 }, updatedOn: TODAY }));
    const page = text(
      renderToStaticMarkup(
        <NaughtyList
          cancelled={subs.filter((s) => s.status === 'cancelled')}
          categories={exampleSeed.categories}
          noLongerSpent={totals}
          ratesUpdatedOn={TODAY}
          onRestore={() => undefined}
          onDelete={() => undefined}
        />,
      ),
    );
    expect(page).toContain('The Naughty List');
    expect(page).toContain('Cancelled subscriptions go here. They are not counted in any total on the Active view.');
    expect(page).toContain('Rates as of 2026-12-05');
  });
});

describe('the music button on the Naughty List (R11.1)', () => {
  it('is there, and starts OFF', () => {
    const markup = html(makeStore().store, 'naughty');
    expect(text(markup)).toContain('Christmas music: Off');
    expect(markup).toMatch(/aria-pressed="false"[^>]*>Christmas music: Off/);
  });

  it('is on the Naughty List only, not on the Active view', () => {
    expect(text(html(makeStore().store, 'active'))).not.toContain('Christmas music');
  });

  it('is there when there are gift tags too', () => {
    const { store } = makeStore();
    store.cancelSubscription('seed-x-premium');
    expect(text(html(store, 'naughty'))).toContain('Christmas music: Off');
  });

  it('rendering the view never creates an audio context: nothing can play by itself', () => {
    let contexts = 0;
    const player = createMusicPlayer({
      createContext: () => {
        contexts += 1;
        return null as unknown as AudioContextLike;
      },
    });
    const { store } = makeStore();
    renderToStaticMarkup(<NaughtyList cancelled={[]} categories={[]} noLongerSpent={presentTotals(computeCancelledTotals([], exampleSeed.rates))} ratesUpdatedOn={TODAY} onRestore={() => undefined} onDelete={() => undefined} musicPlayer={player} />);
    expect(html(store, 'naughty')).toContain('Christmas music: Off');
    expect(contexts).toBe(0);
    expect(player.isPlaying()).toBe(false);
  });
});

describe('confirmation messages', () => {
  it('say what happened to the named subscription', () => {
    expect(movedToNaughty('X Premium')).toBe('X Premium moved to the Naughty List. It no longer counts in the totals.');
    expect(restored('X Premium')).toBe('X Premium is back in the Active list.');
    expect(deleted('X Premium')).toBe('X Premium was deleted.');
  });
});

describe('the Naughty List with data that came from storage', () => {
  it('shows a cancelled subscription that was saved earlier, on the list and not in the Active list', () => {
    const doc = buildInitialData(exampleSeed);
    doc.subscriptions = doc.subscriptions.map((s) =>
      s.id === 'seed-x-legacy-premium' ? { ...s, status: 'cancelled' as const, cancelledOn: '2026-11-20' } : s,
    );
    const { store } = makeStore(TODAY, { storage: new FakeStore({ [STORAGE_KEY]: JSON.stringify(doc) }) });
    const naughty = text(html(store, 'naughty'));
    expect(naughty).toContain('X Legacy Premium');
    expect(naughty).toContain('Cancelled on 2026-11-20');
    expect(naughty).toContain('Entertainment');
    const active = html(store, 'active');
    expect(text(active.slice(active.indexOf('id="list-title"')))).not.toContain('X Legacy Premium');
  });
});
