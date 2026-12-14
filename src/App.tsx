// The app shell: header, view switch, reminders, totals, category subtotals, the filtered list, and the dialogs.
//
// The totals, subtotals and reminders always receive the FULL subscription list. Only the list rows are filtered,
// so a category filter can never change a total [R9.18].

import { useMemo, useState } from 'react';
import { BackupDialog } from './components/BackupDialog.tsx';
import { CategoryFilter } from './components/CategoryFilter.tsx';
import { CategoryManager } from './components/CategoryManager.tsx';
import { CategoryTotals } from './components/CategoryTotals.tsx';
import { ConfirmDialog } from './components/ConfirmDialog.tsx';
import { ErrorScreen } from './components/ErrorScreen.tsx';
import { ModeSwitch } from './components/ModeSwitch.tsx';
import { NaughtyList } from './components/NaughtyList.tsx';
import { RatesDialog } from './components/RatesDialog.tsx';
import { RemindersPanel } from './components/RemindersPanel.tsx';
import { SubscriptionForm } from './components/SubscriptionForm.tsx';
import { SubscriptionList } from './components/SubscriptionList.tsx';
import { TotalsCard } from './components/TotalsCard.tsx';
import { filterByCategory, resolveCategoryId } from './domain/categories.ts';
import type { CategoryFilter as Filter } from './domain/categories.ts';
import { buildBackup } from './domain/backup.ts';
import { buildActiveRows, buildCancelled } from './domain/listing.ts';
import { getReminders } from './domain/reminders.ts';
import { computeCancelledTotals, computeTotals, presentTotals, totalsByCategory } from './domain/totals.ts';
import type { AppData } from './domain/types.ts';
import { countOf } from './ui/format.ts';
import { emptyFormValues, formValuesFromSubscription } from './ui/formValues.ts';
import { downloadTextFile } from './ui/download.ts';
import { FOCUS_TARGETS, focusById } from './ui/focus.ts';
import { deleted, exported, imported, movedToNaughty, restored } from './ui/messages.ts';
import { useSubscriptions } from './state/useSubscriptions.ts';
import type { Store } from './state/store.ts';
import type { MusicPlayer } from './audio/musicPlayer.ts';
import type { ColorModeStore } from './state/colorMode.ts';

type View = 'active' | 'naughty';

/** Which dialog is open. Only one at a time. */
type Dialog =
  | { kind: 'none' }
  | { kind: 'add' }
  | { kind: 'edit'; id: string }
  | { kind: 'delete'; id: string }
  | { kind: 'cancel'; id: string }
  | { kind: 'restore'; id: string }
  | { kind: 'categories' }
  | { kind: 'rates' }
  | { kind: 'backup' }
  | { kind: 'reset' };

interface AppProps {
  /** Tests pass their own store. The real app uses the shared one. */
  store?: Store;
  /** Which view to start on. Used by tests, and would allow a link straight to the Naughty List. */
  initialView?: View;
  /** Tests pass a fake music player. The real app makes its own when the music button is first created. */
  musicPlayer?: MusicPlayer;
  /** Tests pass their own bright/dark mode store. The real app uses the shared one. */
  colorModeStore?: ColorModeStore;
}

export default function App({ store, initialView = 'active', musicPlayer, colorModeStore }: AppProps) {
  const { state, store: activeStore } = useSubscriptions(store);
  const [view, setView] = useState<View>(initialView);
  const [dialog, setDialog] = useState<Dialog>({ kind: 'none' });
  const [filter, setFilter] = useState<Filter>('all');
  const [noticeDismissed, setNoticeDismissed] = useState(false);

  const closeDialog = () => setDialog({ kind: 'none' });

  if (state.phase === 'error') {
    return (
      <ErrorScreen
        error={state.error}
        today={activeStore.today()}
        onDownload={downloadTextFile}
        onReset={() => {
          activeStore.resetFromError();
          closeDialog();
        }}
      />
    );
  }

  const { data, persistence, uncategorizedFixed } = state;
  const today = activeStore.today();

  return (
    <ReadyApp
      data={data}
      today={today}
      view={view}
      setView={setView}
      dialog={dialog}
      setDialog={setDialog}
      closeDialog={closeDialog}
      filter={filter}
      setFilter={setFilter}
      persistence={persistence}
      notice={noticeDismissed ? 0 : uncategorizedFixed}
      dismissNotice={() => setNoticeDismissed(true)}
      store={activeStore}
      {...(musicPlayer ? { musicPlayer } : {})}
      {...(colorModeStore ? { colorModeStore } : {})}
    />
  );
}

interface ReadyAppProps {
  data: AppData;
  today: string;
  view: View;
  setView: (view: View) => void;
  dialog: Dialog;
  setDialog: (dialog: Dialog) => void;
  closeDialog: () => void;
  filter: Filter;
  setFilter: (filter: Filter) => void;
  persistence: Extract<ReturnType<Store['getState']>, { phase: 'ready' }>['persistence'];
  notice: number;
  dismissNotice: () => void;
  store: Store;
  musicPlayer?: MusicPlayer;
  colorModeStore?: ColorModeStore;
}

function ReadyApp({
  data, today, view, setView, dialog, setDialog, closeDialog, filter, setFilter, persistence, notice, dismissNotice, store, musicPlayer, colorModeStore,
}: ReadyAppProps) {
  const { subscriptions, categories, rates } = data;
  const [message, setMessage] = useState<string | null>(null);

  // Opening a dialog or switching view clears the last confirmation, so a stale message never lingers.
  const openDialog = (next: Dialog) => {
    setMessage(null);
    setDialog(next);
  };
  const switchView = (next: View) => {
    setMessage(null);
    setView(next);
  };

  // Everything below is worked out from the full data, except the list rows, which the filter narrows.
  const rows = useMemo(() => buildActiveRows(subscriptions, categories, today), [subscriptions, categories, today]);
  const reminders = useMemo(() => getReminders(subscriptions, today), [subscriptions, today]);
  const totals = useMemo(() => presentTotals(computeTotals(subscriptions, rates)), [subscriptions, rates]);
  const byCategory = useMemo(() => totalsByCategory(subscriptions, categories, rates), [subscriptions, categories, rates]);
  const cancelled = useMemo(() => buildCancelled(subscriptions), [subscriptions]);
  const noLongerSpent = useMemo(() => presentTotals(computeCancelledTotals(subscriptions, rates)), [subscriptions, rates]);

  const hasUncategorized = rows.some((r) => resolveCategoryId(r.subscription, categories) === null);

  // A filter pointing at a category that was just deleted falls back to "All".
  const filterIsValid =
    filter === 'all' ||
    filter === 'uncategorized' ||
    categories.some((c) => c.id === filter.categoryId);
  const activeFilter: Filter = filterIsValid ? filter : 'all';
  const visibleSubs = filterByCategory(rows.map((r) => r.subscription), categories, activeFilter);
  const visibleIds = new Set(visibleSubs.map((s) => s.id));
  const visibleRows = rows.filter((r) => visibleIds.has(r.subscription.id));

  const emptyMessage =
    rows.length === 0
      ? 'No active subscriptions yet. Choose "Add subscription" to start.'
      : 'No active subscriptions in this category.';

  // Where keyboard focus goes when an action removes the element the user was on [R8.9].
  const viewHeadingId = view === 'naughty' ? FOCUS_TARGETS.naughtyList : FOCUS_TARGETS.activeList;

  const editing = dialog.kind === 'edit' ? subscriptions.find((s) => s.id === dialog.id) : undefined;
  const deleting = dialog.kind === 'delete' ? subscriptions.find((s) => s.id === dialog.id) : undefined;
  const cancelling = dialog.kind === 'cancel' ? subscriptions.find((s) => s.id === dialog.id) : undefined;
  const restoring = dialog.kind === 'restore' ? subscriptions.find((s) => s.id === dialog.id) : undefined;

  return (
    <div className="theme-root" data-theme={view === 'naughty' ? 'christmas' : 'main'}>
      <a className="skip-link" href="#main">
        Skip to the subscriptions
      </a>
      <div className="app">
        <header className="app-header">
          <div className="app-title">
            <div className="app-title-text">
              <h1 id={FOCUS_TARGETS.appTitle} tabIndex={-1}>
                Subscription Manager
              </h1>
              <p className="app-tagline">Your subscriptions, stored only in this browser.</p>
            </div>
            <ModeSwitch {...(colorModeStore ? { store: colorModeStore } : {})} />
          </div>

          <div className="toolbar">
            <button type="button" className="btn btn-primary" onClick={() => openDialog({ kind: 'add' })}>
              Add subscription
            </button>
            <button type="button" className="btn" onClick={() => openDialog({ kind: 'categories' })}>
              Categories
            </button>
            <button type="button" className="btn" onClick={() => openDialog({ kind: 'rates' })}>
              Rates
            </button>
            <button type="button" className="btn" onClick={() => openDialog({ kind: 'backup' })}>
              Backup
            </button>
          </div>

          <nav className="view-switch" aria-label="View">
            <button type="button" aria-current={view === 'active' ? 'page' : undefined} onClick={() => switchView('active')}>
              Active ({rows.length})
            </button>
            <button type="button" aria-current={view === 'naughty' ? 'page' : undefined} onClick={() => switchView('naughty')}>
              Naughty List ({cancelled.length})
            </button>
          </nav>
        </header>

        {persistence.kind !== 'saved' ? (
          <div className="banner" role="alert">
            <p>
              <strong>{persistence.kind === 'failed' ? 'Your latest changes are not saved.' : 'Changes will not be kept.'}</strong>{' '}
              {persistence.message}
            </p>
          </div>
        ) : null}

        {notice > 0 ? (
          <div className="banner banner-ok" role="status">
            <p>
              {countOf(notice, 'subscription')} used a category that no longer exists, so {notice === 1 ? 'it was' : 'they were'} moved to
              Uncategorized.
            </p>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                focusById(viewHeadingId);
                dismissNotice();
              }}
            >
              Dismiss
            </button>
          </div>
        ) : null}

        {/* Always on the page, so screen readers announce the text when it appears. */}
        <div role="status" aria-live="polite">
          {message ? (
            <div className="banner banner-ok">
              <p>{message}</p>
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  // The button is about to be removed with its banner, so move focus first [R8.9].
                  focusById(viewHeadingId);
                  setMessage(null);
                }}
              >
                Dismiss
              </button>
            </div>
          ) : null}
        </div>

        <main id="main" tabIndex={-1} className="main">
          {view === 'active' ? (
            <>
              <div className="summary">
                <RemindersPanel reminders={reminders} />
                <TotalsCard totals={totals} ratesUpdatedOn={rates.updatedOn} onEditRates={() => openDialog({ kind: 'rates' })} />
              </div>

              <CategoryTotals rows={byCategory.rows} />

              <section aria-labelledby="list-title" className="list-section">
                <div className="section-title">
                  <h2 id={FOCUS_TARGETS.activeList} tabIndex={-1}>
                    Subscriptions
                  </h2>
                  <span className="muted small">Soonest renewal first</span>
                </div>
                {rows.length > 0 ? (
                  <CategoryFilter categories={categories} hasUncategorized={hasUncategorized} value={activeFilter} onChange={setFilter} />
                ) : null}
                <SubscriptionList
                  rows={visibleRows}
                  emptyMessage={emptyMessage}
                  onEdit={(id) => openDialog({ kind: 'edit', id })}
                  onCancel={(id) => openDialog({ kind: 'cancel', id })}
                  onDelete={(id) => openDialog({ kind: 'delete', id })}
                />
              </section>
            </>
          ) : (
            <NaughtyList
              cancelled={cancelled}
              categories={categories}
              noLongerSpent={noLongerSpent}
              ratesUpdatedOn={rates.updatedOn}
              {...(musicPlayer ? { musicPlayer } : {})}
              onRestore={(id) => openDialog({ kind: 'restore', id })}
              onDelete={(id) => openDialog({ kind: 'delete', id })}
            />
          )}
        </main>

        <footer className="app-footer">
          <span className="muted small">Data stays on this device. Nothing is sent to a server.</span>
          <button type="button" className="btn btn-link" onClick={() => openDialog({ kind: 'reset' })}>
            Reset to demo data
          </button>
        </footer>
      </div>

      {dialog.kind === 'add' ? (
        <SubscriptionForm
          title="Add subscription"
          initial={emptyFormValues()}
          categories={categories}
          onSubmit={(values) => {
            const result = store.addSubscription(values);
            if (result.ok) {
              closeDialog();
              return null;
            }
            return result.errors;
          }}
          onClose={closeDialog}
        />
      ) : null}

      {editing ? (
        <SubscriptionForm
          title="Edit subscription"
          initial={formValuesFromSubscription(editing)}
          categories={categories}
          fallbackFocusId={viewHeadingId}
          onSubmit={(values) => {
            const result = store.updateSubscription(editing.id, values);
            if (result.ok) {
              closeDialog();
              return null;
            }
            return result.errors;
          }}
          onClose={closeDialog}
        />
      ) : null}

      {deleting ? (
        <ConfirmDialog
          title={`Delete ${deleting.name}?`}
          message="This permanently removes the subscription. It cannot be undone."
          detail={
            deleting.status === 'cancelled'
              ? 'It will no longer be remembered in the Naughty List.'
              : 'If you only want to stop counting it, use Mark cancelled instead.'
          }
          confirmLabel={deleting.status === 'cancelled' ? 'Delete forever' : 'Delete permanently'}
          fallbackFocusId={viewHeadingId}
          danger
          onConfirm={() => {
            const result = store.deleteSubscription(deleting.id);
            if (result.ok) {
              closeDialog();
              setMessage(deleted(deleting.name));
            }
            return result.ok ? null : result.error;
          }}
          onCancel={closeDialog}
        />
      ) : null}

      {cancelling ? (
        <ConfirmDialog
          title={`Mark ${cancelling.name} as cancelled?`}
          message="It moves to the Naughty List and stops counting in the totals, reminders and category subtotals."
          detail="You can bring it back later from the Naughty List."
          confirmLabel="Mark cancelled"
          dismissLabel="Keep it active"
          fallbackFocusId={viewHeadingId}
          onConfirm={() => {
            const result = store.cancelSubscription(cancelling.id);
            if (result.ok) {
              closeDialog();
              setMessage(movedToNaughty(cancelling.name));
            }
            return result.ok ? null : result.error;
          }}
          onCancel={closeDialog}
        />
      ) : null}

      {restoring ? (
        <ConfirmDialog
          title={`Restore ${restoring.name}?`}
          message="Choose when it renews next. The old date is out of date, so it is not reused."
          detail="It returns to the Active list in the same category, and counts in the totals again."
          confirmLabel="Restore"
          fallbackFocusId={viewHeadingId}
          dateField={{ label: 'New next renewal date', hint: 'Pick the date of its next charge.' }}
          onConfirm={(date) => {
            const result = store.restoreSubscription(restoring.id, date);
            if (result.ok) {
              closeDialog();
              setMessage(restored(restoring.name));
            }
            return result.ok ? null : result.error;
          }}
          onCancel={closeDialog}
        />
      ) : null}

      {dialog.kind === 'categories' ? (
        <CategoryManager
          categories={categories}
          subscriptions={subscriptions}
          onAdd={(name) => {
            const result = store.addCategory(name);
            return result.ok ? null : result.error;
          }}
          onRename={(id, name) => {
            const result = store.renameCategory(id, name);
            return result.ok ? null : result.error;
          }}
          onDelete={(id) => {
            const result = store.deleteCategory(id);
            return result.ok ? null : result.error;
          }}
          onClose={closeDialog}
        />
      ) : null}

      {dialog.kind === 'backup' ? (
        <BackupDialog
          onExport={() => {
            const backup = buildBackup(data, today);
            downloadTextFile(backup.filename, backup.json);
            closeDialog();
            setMessage(exported(backup.filename));
          }}
          onImport={(imported_, summary) => {
            const result = store.importBackup(imported_);
            if (result.ok) {
              closeDialog();
              setMessage(imported(summary.subscriptions, summary.categories, summary.exportedOn));
            }
          }}
          onClose={closeDialog}
        />
      ) : null}

      {dialog.kind === 'rates' ? (
        <RatesDialog
          rates={rates}
          onSave={(input) => {
            const result = store.updateRates(input);
            if (result.ok) {
              closeDialog();
              return null;
            }
            return result.errors;
          }}
          onClose={closeDialog}
        />
      ) : null}

      {dialog.kind === 'reset' ? (
        <ConfirmDialog
          title="Reset to demo data?"
          message="This replaces ALL your subscriptions, categories and exchange rates with the demo data."
          detail="Anything you added or changed will be lost. This cannot be undone."
          confirmLabel="Reset everything"
          danger
          onConfirm={() => {
            store.resetToSeed();
            closeDialog();
            return null;
          }}
          onCancel={closeDialog}
        />
      ) : null}
    </div>
  );
}
