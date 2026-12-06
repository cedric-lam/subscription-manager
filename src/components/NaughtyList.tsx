// The Naughty List view [R6]: the cancelled subscriptions, and the money no longer being spent.
// The summary is shown apart from the active totals and is never added to them [R6.8].

import { categoryLabel } from '../domain/categories.ts';
import type { PresentedTotals } from '../domain/totals.ts';
import type { Category, Subscription } from '../domain/types.ts';
import type { MusicPlayer } from '../audio/musicPlayer.ts';
import { countOf, incompleteNote, toLines } from '../ui/format.ts';
import { FOCUS_TARGETS } from '../ui/focus.ts';
import { ChristmasArt } from './ChristmasArt.tsx';
import { GiftTagCard } from './GiftTagCard.tsx';
import { MusicToggle } from './MusicToggle.tsx';
import { TotalsBlock } from './TotalsCard.tsx';

interface NaughtyListProps {
  /** Cancelled subscriptions, most recently cancelled first. */
  cancelled: Subscription[];
  categories: readonly Category[];
  /** The money no longer being spent, already rounded for display. */
  noLongerSpent: PresentedTotals;
  ratesUpdatedOn: string;
  onRestore: (id: string) => void;
  onDelete: (id: string) => void;
  /** Tests pass a fake music player. */
  musicPlayer?: MusicPlayer;
}

export function NaughtyList({ cancelled, categories, noLongerSpent, ratesUpdatedOn, onRestore, onDelete, musicPlayer }: NaughtyListProps) {
  return (
    <section className="naughty-list" aria-labelledby="naughty-list-title">
      <div className="naughty-list-header">
        <ChristmasArt size="header" />
        <div className="naughty-list-heading">
          <h2 id={FOCUS_TARGETS.naughtyList} tabIndex={-1}>
            The Naughty List
          </h2>
          <p className="muted">Cancelled subscriptions go here. They are not counted in any total on the Active view.</p>
        </div>
        <MusicToggle {...(musicPlayer ? { player: musicPlayer } : {})} />
      </div>

      {cancelled.length === 0 ? (
        <div className="naughty-list-empty">
          <ChristmasArt size="empty" />
          <p>Nothing on the naughty list</p>
          <p className="muted">When you mark a subscription as cancelled, it will appear here.</p>
        </div>
      ) : (
        <>
          <section className="card naughty-list-summary" aria-labelledby="no-longer-spent-title">
            <div className="card-title">
              <h3 id="no-longer-spent-title">No longer spent</h3>
              <span className="muted small">{countOf(noLongerSpent.count, 'cancelled subscription')}</span>
            </div>
            <div className="totals-grid">
              <TotalsBlock label="Per month" headingLevel={4} amounts={toLines(noLongerSpent.monthly)} approxMinor={noLongerSpent.monthlyApproxHKDMinor} />
              <TotalsBlock label="Per year" headingLevel={4} amounts={toLines(noLongerSpent.yearly)} approxMinor={noLongerSpent.yearlyApproxHKDMinor} />
            </div>
            {noLongerSpent.incomplete ? <p className="note-incomplete">{incompleteNote(noLongerSpent.missingRates)}</p> : null}
            <p className="muted small">
              ≈ is approximate. Rates as of <time dateTime={ratesUpdatedOn}>{ratesUpdatedOn}</time>. Yearly plans count as one twelfth per month.
            </p>
          </section>

          <ul className="gift-tag-grid" aria-label="Cancelled subscriptions, most recently cancelled first">
            {cancelled.map((sub) => (
              <GiftTagCard
                key={sub.id}
                subscription={sub}
                categoryName={categoryLabel(sub, categories)}
                onRestore={onRestore}
                onDelete={onDelete}
              />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
