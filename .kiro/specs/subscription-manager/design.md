# Design: Subscription Manager (v1)

Implements `requirements.md`. Requirement numbers in brackets (like [R4.4]) point back to it.

## 1. Technology choices

| Area | Choice | Why |
|---|---|---|
| Build tool | **Vite** | Fast, minimal setup, runs on the installed Node 22. |
| UI | **React 19 + TypeScript** | Most common beginner stack, with plenty of help online. TypeScript catches mistakes such as mixing up a price and a date. Installed versions at setup: React 19.3, Vite 8, TypeScript 7, Vitest 5. |
| Storage | **Browser `localStorage`**, behind a small `storage` module | The data is tiny (tens of rows) and single-user. It is synchronous and easy to understand [R7.1]. Because it sits behind one module, it can be swapped for IndexedDB later without touching the UI. |
| Styling | **Plain CSS with CSS variables** (two themes) | No extra library to learn. Theme colours live in one place. |
| Tests | **Vitest**, for the pure logic only | The acceptance test needs it. UI tests are left out of v1. |
| Dates | Plain `YYYY-MM-DD` strings and my own small helpers | A subscription renews on a calendar date, with no time zone. This avoids the classic bug where `new Date("2026-12-16")` shifts by a day depending on time zone. |
| Money | Integers in minor units + `Intl.NumberFormat` for display | No floating-point errors [R4.7]. |
| Backup | Browser `Blob` download and `File.text()` upload | No library and no server [R10.7]. |

**Alternative considered:** plain HTML/CSS/JS with no build step. It is simpler to start, but it makes the logic harder to test and the UI harder to grow. React + Vite is a modest step up, and a good first real project.

## 2. Architecture

Three layers. Dependencies only point downward, so the logic never knows about the screen.

```
UI (React components)
   │ calls
App state (one hook: useSubscriptions)
   │ calls
Domain logic (pure functions: dates, money, reminders, totals, categories, backup)   Storage (localStorage)
```

- **Domain logic** takes plain data in and returns plain data. It never reads the clock or storage on its own. "Today" and the exchange rates are passed in [R2, R3, R4]. This is what makes the acceptance test repeatable.
- **Storage** loads and saves one JSON document and handles versioning and errors [R7].
- **UI** only displays results and sends user actions.

### Folder layout

```
subscription-manager/
├─ .kiro/specs/subscription-manager/   requirements.md, design.md, tasks.md
├─ .gitignore                          includes src/data/seed.local.ts
├─ index.html
├─ package.json, tsconfig.json, vite.config.ts
├─ src/
│  ├─ main.tsx, App.tsx
│  ├─ domain/
│  │  ├─ types.ts          Subscription, Category, Rates, AppData, SeedData
│  │  ├─ dates.ts          parse/validate/add months/daysBetween
│  │  ├─ money.ts          parse price, format, rounding
│  │  ├─ renewal.ts        effective next renewal date
│  │  ├─ reminders.ts      7-day / 30-day tiers
│  │  ├─ totals.ts         computeTotals, totalsByCategory, presentTotals
│  │  ├─ categories.ts     name validation, add/rename/delete, filter
│  │  ├─ validation.ts     subscription form validation (shared with import)
│  │  ├─ appData.ts        strict checker for a whole stored document (shared with import)
│  │  └─ backup.ts         build export file, validate and parse import file
│  ├─ data/
│  │  ├─ seed.example.ts   committed seed: fake accounts, real prices/dates/ids
│  │  ├─ seed.local.ts     NOT committed (git-ignored): real accounts, optional
│  │  ├─ seed.ts           picks local seed if present, else example seed
│  │  └─ storage.ts        load/save/reset, with the browser store passed in
│  ├─ state/
│  │  ├─ actions.ts        pure state changes: add/update/delete/cancel/resurrect, categories, rates
│  │  ├─ store.ts          holds the state, saves after each change, no React in it
│  │  └─ useSubscriptions.ts   thin React hook over the store (useSyncExternalStore)
│  ├─ components/          SubscriptionList, SubscriptionRow, SubscriptionForm,
│  │                       RemindersPanel, TotalsCard, CategoryTotals,
│  │                       CategoryManager, CategoryFilter, RatesDialog,
│  │                       BackupDialog, Graveyard, TombstoneCard, ConfirmDialog
│  └─ styles/              base.css, graveyard.css
└─ tests/                  domain tests, incl. acceptance.test.ts
```

## 3. Data model

```ts
type Currency = 'HKD' | 'TRY' | 'USD' | 'EUR' | 'GBP' | 'CNY' | 'JPY';
type Cycle = 'monthly' | 'yearly';
type Status = 'active' | 'cancelled';
type DateString = string; // 'YYYY-MM-DD', a calendar date with no time zone

interface Category {
  id: string;                 // seed ids are fixed (e.g. 'seed-cat-ai'); new ones use crypto.randomUUID()
  name: string;               // trimmed, 1–40 chars, unique ignoring case [R9.3]
}

interface Subscription {
  id: string;                 // stable; seed rows use fixed ids [R7.5]
  name: string;
  account: string;            // email or handle, may be ''
  priceMinor: number;         // integer, e.g. 21999 = 219.99
  currency: Currency;
  cycle: Cycle;
  renewalDate: DateString;    // the stored "anchor" date [R2.4, R2.7]
  status: Status;
  cancelledOn?: DateString;   // set when status becomes 'cancelled' [R6.2]
  categoryId: string | null;  // null = Uncategorized [R9.1]
  notes: string;
}

interface Rates {             // 1 unit of currency = N HKD [R5.2]
  perUnitHKD: Partial<Record<Currency, number>>;  // HKD is always 1; a missing key = no rate [R4.8]
  updatedOn: DateString;                          // [R5.4]
}

interface AppData {
  schemaVersion: 1;           // [R7.7]
  seeded: boolean;            // [R7.3, R7.4]
  categories: Category[];     // order = display order [R9.9]
  subscriptions: Subscription[];
  rates: Rates;
}

type SeedData = Omit<AppData, 'schemaVersion' | 'seeded'>;
```

Stored under one `localStorage` key: `subscription-manager:v1`. Because nothing has shipped yet, categories are part of schema version 1. No migration is needed.

"Uncategorized" is **not** a stored category. It is what the UI shows when `categoryId` is `null` or points to a category that does not exist [R9.1, R9.8]. This is why it cannot be renamed or deleted.

Exchange rates are floating-point numbers (for example 0.157), which is acceptable because the result is already labelled approximate. All real prices stay in integers.

## 4. Core rules

### 4.1 Effective next renewal [R2.4–2.7]

```
effectiveRenewal(sub, today):
  n = 0
  loop:
    candidate = anchor + n × (1 or 12 months)    // always counted from the stored anchor
    if candidate >= today: return candidate
    n++
```

- The candidate is always calculated **from the anchor**, not from the previous candidate. A monthly plan anchored on Jan 31 gives Feb 28, then Mar 31 (not Mar 28). Adding months one by one would drift.
- Clamping: if the target month has fewer days than the anchor day, use that month's last day.
- Stored data is never rewritten, so the user's original entry stays visible in the edit form.
- The "then …" text is just `effectiveRenewal(sub, effectiveRenewal + 1 day)`, calculated for display only [R2.8].

### 4.2 Reminder tiers [R3]

```
days = daysBetween(today, effectiveRenewal)      // whole calendar days
if days < 0:            none
if days <= 7:           'urgent'                  // monthly and yearly plans
if days <= 30 and cycle === 'yearly':  'soon'     // yearly plans only [R3.2]
otherwise:              none                      // monthly plans never get the 30-day tier
```

Only `active` subscriptions are considered. Badge text is "Due today", "Due tomorrow", "Due in N days" [R3.4, R8.7]. The tier function takes the billing cycle as well as the day count. The reason for the yearly-only 30-day tier: a monthly plan is never more than about 31 days from its next charge, so a 30-day tier would flag it nearly every day and the reminders panel would stop meaning anything.

### 4.3 Totals [R4]

One function does all the money maths, so the overall total and every category subtotal use identical rules [R9.10]:

```
computeTotals(subs, rates) -> Totals
  active = subs where status === 'active'
  annualMinor(sub)   = sub.cycle === 'monthly' ? price × 12 : price
  yearlyMinor[c]     = Σ annualMinor over active subs in currency c       // exact integers
  yearlyApproxHKD    = Σ over c ( yearlyMinor[c] / 10^decimals(c) × rate[c] )   // exact, not yet rounded
  missingRates       = currencies present in yearlyMinor with no rate      // [R4.8]
  incomplete         = missingRates is not empty
```

`Totals` keeps the **exact** values. A separate `presentTotals(totals)` function does the single rounding step for display:

```
yearlyMinor[c]         shown as is (already an integer)
monthlyMinor[c]        = roundHalfUp(yearlyMinor[c] / 12)
yearlyApproxHKD        = roundHalfUp(yearlyApproxHKD to 2 decimals)
monthlyApproxHKD       = roundHalfUp(yearlyApproxHKD / 12 to 2 decimals)
```

Why this avoids double counting [R4.4, R4.5]:
- Each subscription is **one row** in the data, so it is summed once. There is no per-charge-date table to sum.
- The totals code **never groups by name**. It groups only by currency (overall) or by category id (subtotals).
- Monthly is derived from the exact yearly value, so rounding happens in one place.
- `roundHalfUp` adds a tiny epsilon before rounding so float artefacts (for example 1.005) do not round the wrong way.

### 4.4 Category subtotals [R9.9–9.16]

```
totalsByCategory(subs, categories, rates) -> { rows, grand }
  resolve(sub) = sub.categoryId if it exists in categories, else null
  rows  = for each category (in order): computeTotals(active subs where resolve(sub) === category.id, rates)
          + one row for Uncategorized (null), shown only if it has active subs
  grand = computeTotals(all subs, rates)           // the same function as the Requirement 4 totals
```

- Each active subscription falls into exactly one row because `resolve` returns exactly one value [R9.13].
- The grand total is **not** computed by adding up rows. It is computed independently from all subscriptions, so it is by definition the Requirement 4 total [R9.15].
- A test then checks that rows add up to the grand total: the integer yearly amounts match **exactly**, and the unrounded HKD approx values match within 1e-9 [R9.15, R9.16].
- Rounded display values can differ by 1 minor unit in unusual cases (for example three categories that each round up). The requirements allow this [R9.16]. For the seed data the displayed figures match (acceptance section G3).
- A category with no active subscriptions returns zero amounts and `incomplete: false` [R9.12]. A missing rate only marks rows that contain that currency [R9.14].

### 4.5 Category management [R9.1–9.8]

All are pure functions in `categories.ts`, each returning new data:

- `validateCategoryName(name, categories, selfId?)`: trims, checks 1–40 characters, rejects "Uncategorized" and case-insensitive duplicates (ignoring the category being renamed).
- `addCategory`: appends to the end.
- `renameCategory`: changes only `name`. Subscriptions refer to the **id**, so they follow automatically [R9.4].
- `countAffected(data, id)`: number of subscriptions (active and cancelled) using the category, for the confirmation text [R9.5].
- `deleteCategory`: removes the category and sets `categoryId = null` on every subscription that used it. No subscription is deleted [R9.5].
- `filterByCategory(list, filter)`: `'all'`, a category id, or `'uncategorized'`. Used only for the list. Totals never receive a filtered list [R9.18].

### 4.6 Money input and display [R1.3, R4.7]

- Parsing: accept `219.99`, `1,588`, `1588.5`. Reject empty, non-numeric, zero, negative, or more decimals than the currency allows. The result is an integer in minor units.
- The number of decimals per currency comes from `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`. JPY has 0.
- Display uses `Intl.NumberFormat('en-HK', { style: 'decimal', ... })` for the number (grouping and decimals) and the app's own symbol table in front: `HK$`, `₺`, `US$`, `€`, `£`, `CN¥`, `JP¥`. This gives `₺219.99` and `HK$1,588.00`. Checked during implementation: `Intl`'s currency styles cannot do this alone, because narrow symbols turn HKD into a bare `$`, and normal symbols turn TRY into `TRY`.

### 4.7 Cancel and resurrect [R6]

- **Cancel:** `status = 'cancelled'`, `cancelledOn = today`. The row leaves every active view and every total because they filter by status. `categoryId` is kept [R6.3].
- **Resurrect:** the user must pick a new renewal date. Then `status = 'active'`, `cancelledOn` is removed, the new date becomes the anchor, and the category stays as it was [R6.4].

### 4.8 Storage and seed behaviour [R7]

1. `load()` reads the key.
   - **Missing key:** return the active seed (section 7) as a full `AppData` with `seeded: true` and save it.
   - **Valid JSON, known version:** use it. Any `categoryId` that points to a missing category is treated as Uncategorized in memory [R9.8].
   - **Invalid JSON or unknown version:** return an error object. The UI shows an error screen with "Reset" and "Download raw data". The original data is **not** overwritten until the user chooses.
2. Every change calls `save()`.
3. "Reset to seed data" shows a confirmation, then replaces the whole document (subscriptions, categories and rates) using the fixed seed ids [R7.5].
4. Deleting all subscriptions leaves `seeded: true`, so the seed data does not come back.

The `storage` module catches `localStorage` errors (private mode, full quota) and shows a message instead of failing silently. There are three outcomes besides success:

- **Save failed** (storage full or blocked): the change stays in memory, the state says `persistence: failed`, and the screen warns that it is not stored. The next successful save stores everything.
- **Store cannot be read** (`unavailable`): the app runs on the seed **in memory only and never writes**. A later successful write could otherwise replace real data that was just unreachable for a moment. The screen says changes will not be kept.
- **Corrupt or unknown-version data**: the app shows the error screen with the stored text kept as `raw`. Nothing is reset or deleted until the user chooses "Reset" (after "Download raw data").

The state layer is split so that almost all of it is testable without a browser: `actions.ts` has pure functions that return new data or an error (a failed action returns the data unchanged), `store.ts` connects them to storage and notifies listeners, and `useSubscriptions.ts` is a thin hook that reads the store with `useSyncExternalStore`. The store receives the browser store, the seed, a `today()` function and an id generator, so tests control all four. It reads "today" at the time of each action, so a tab left open overnight stays correct.

### 4.9 Backup: export and import [R10]

`backup.ts` has two pure functions, so they are easy to test:

```
buildBackup(data, today) -> { filename, json }
  filename = `subscription-manager-backup-${today}.json`
  json     = { format: 'subscription-manager-backup', schemaVersion: 1, exportedOn: today,
               categories, subscriptions, rates }

parseBackup(text) -> { ok: true, data: AppData, summary } | { ok: false, errors: string[] }
```

`parseBackup` checks the **whole** file before the app changes anything [R10.3]:
1. Valid JSON, `format` matches, `schemaVersion` is known.
2. Every subscription passes the same `validateSubscription` used by the form (price, currency, cycle, dates, status, cancelled date).
3. Every category passes `validateCategoryName`. All ids are unique.
4. A `categoryId` that points nowhere becomes `null`, and the number of such rows goes into the summary [R10.6].
5. Unknown extra fields are dropped. Missing required fields are errors.

Only if all checks pass does the UI show the summary and a confirmation that the data will be **replaced** [R10.5]. The result sets `seeded: true`, so the seed does not reappear. On any error the stored data is untouched [R10.4]. The export dialog states that the file contains account details [R10.8].

## 5. Screens

**Main screen**
1. **Header**: app name, "Add subscription", "Categories", "Rates", "Backup" (Export / Import) and a switch between Active and Graveyard.
2. **Summary row**: Reminders panel (7-day tier first, then 30-day) and Totals card (monthly and yearly, per-currency lines plus HKD approx with "≈" and rates date).
3. **By category**: one compact card per category (and Uncategorized when needed). Each shows the yearly and monthly amounts per currency, the HKD approx, and "No active subscriptions" or an "incomplete" note where relevant. It sits under the Totals card, and on a phone it stacks into a single column.
4. **Subscription list**: sorted by effective renewal date, one row per active subscription with a category label and a reminder badge where relevant, plus Edit, Cancel, Delete. Above the list there is an optional row of filter chips (All, each category, Uncategorized) [R9.18].

**Add/Edit form (dialog):** fields as in [R1.1]. Errors appear next to the field. Currency, cycle and category are dropdowns (category default "Uncategorized"), the date is a date input, the status switch shows the cancellation date if cancelled.

**Manage categories (dialog):** a list with a rename field and a delete button per row, and an "add category" field. Delete opens a confirmation such as "3 subscriptions will become Uncategorized. None will be deleted."

**Rates dialog:** one number input per non-HKD currency, a "rates last updated" date, and a note that TRY is a placeholder estimate.

**Backup dialog:** "Export backup" with the privacy warning, and "Import backup" (choose file, summary, confirm replace) [R10].

**Graveyard view:** a grid of tombstone cards (showing category too), with a "Resurrect" button and a "Delete forever" button on each, and an empty state.

### 5.1 How the screens are built (Phase 4)

- **Dialogs** use the browser's native `<dialog>` element through one `Modal` component. The browser traps focus and handles Escape. `Modal` moves focus into the dialog when it opens and gives it back to the opening button when it closes. A dialog is only on the page while open [R8.4].
- **The row action** that moves a subscription to the Graveyard is labelled **Mark cancelled** (it asks first), so it cannot be confused with the Cancel button that closes a dialog.
- **Totals, reminders and subtotals always get the full subscription list.** Only the list rows are filtered by the category chips [R9.18].
- **Today** is read once per render from the store (`store.today()`), so the whole screen agrees on the date.
- **The Graveyard tab** shows a holding message in Phase 4 (how many are stored, and that they are not counted). The full view, with Resurrect, arrives in Phase 5.
- **Logic behind the screens is in plain functions** (`domain/listing.ts`, `ui/format.ts`, `ui/formValues.ts`, `ui/ratesForm.ts`), so it is tested exactly. Components only display and call back.
- **Rates input:** a currency with an empty field has no rate. Totals then say which currency is left out [R4.8]. HKD has no field because it is always 1 [R5.2].

### 5.2 The Graveyard (Phase 5)

- **One theme switch.** A `theme-root` wrapper around the whole app, dialogs included, carries `data-theme="main"` or `"graveyard"` depending on the current view. All colours are CSS variables, so one attribute re-colours everything, including open dialogs.
- **Every colour is overridden.** `graveyard.css` defines the full set of colour variables. A test fails if a colour exists for the main theme but not for the Graveyard, so no light colour can leak into the dark view.
- **Tombstones.** Each cancelled subscription is a `TombstoneCard`: "Rest in peace", the name in a serif face, the cancellation date, last price and cycle, category, account, notes, and two buttons (Resurrect, Delete forever) each named for the subscription. The arched top, glow and centred text are layout only, and everything inside is plain text.
- **Money no longer spent.** `computeCancelledTotals` reuses `computeTotals` on the cancelled subscriptions only, so it follows the same rules (whole minor units, one rounding step, missing-rate flag). The summary appears only in the Graveyard and is never added to the active totals, which never appear there [R6.8].
- **Resurrect** opens the confirmation dialog with a date field that starts **empty**. The old renewal date is never filled in, and an empty or invalid date is refused with a message in the dialog [R6.4]. The subscription returns to the Active list with its category unchanged.
- **Delete forever** asks first, with wording that fits a cancelled subscription [R6.5].
- **Confirmations.** After marking cancelled, resurrecting or deleting, a short message appears in an always-present live region (`role="status"`), so a card that disappears is never silent for screen-reader users. It clears when the view changes or another dialog opens.
- **Fog and glow.** The fog is a blurred layer behind the content (`z-index: 0`, content above it, `pointer-events: none`), so it can never cover text [R8.8]. No page background is lighter than `--fog-limit` (`#2a2340`), and text is checked against that limit as well as against the plain background.
- **Motion** (the fog drift and the ghost float) exists only inside `@media (prefers-reduced-motion: no-preference)`. A test fails if any animation, transition or keyframes appear outside it, in either stylesheet [R8.5].

**Graveyard palette** (contrast computed from the stylesheet by `tests/theme.test.ts`; text needs 4.5:1, borders and focus rings 3:1):

| Use | Colour | Notes |
|---|---|---|
| Page | `#14101f` midnight | with soft glow, never lighter than `#2a2340` |
| Card | `#1f1830` | body text `#ece6ff` is 14.1:1 |
| Muted text | `#b9aedb` | 8.2:1 on a card, 7.2:1 on the lightest fog |
| Names, tabs | `#cbb8ff` ghost lavender | 9.6:1 on a card |
| Actions, links, focus ring | `#f28c28` pumpkin orange | 6.9:1 on a card |
| Button text on orange | `#14101f` | 7.6:1 |

### 5.3 How the screens are tested

Without a browser, the tests render the real components to HTML (`react-dom/server`) with a fake browser store and a fixed date, and read the text. They check the acceptance numbers as they appear on the page (list order, reminders, totals, category cards, cancel, missing rate, empty states, warnings, the error screen, the form labels, the rates dialog, the category manager, the Graveyard). A separate test reads both stylesheets as text and checks contrast for every colour pair in both themes, that the dark theme overrides every colour, and that nothing moves unless the user allows motion. None of this can show clicks, focus, or what the page actually looks like, so a real-browser pass is still needed in Phase 6 (see tasks 6.1 to 6.3).

## 6. Visual design [R8]

Two themes, selected by a `data-theme` attribute and CSS variables. No heavy images.

| | Main app | Graveyard |
|---|---|---|
| Background | Soft off-white `#f7f7fb` | Midnight `#14101f` with a soft purple gradient |
| Surface | White cards, light border, small radius | Dark purple cards with a rounded top (tombstone shape) |
| Accent | Indigo `#4338ca` (a little deeper than the first idea `#4f46e5`, for contrast margin) | Pumpkin orange `#f28c28` for actions, ghost lavender `#cbb8ff` for text |
| Text | Near-black `#1f1d2b` | Soft off-white `#ece6ff` |
| Type | System UI font | A gentle serif such as Georgia for names (a heavy horror font would hurt readability), with a self-hosted font as an option later |
| Extras | None | CSS-only fog (blurred gradient layer), slow ghost float on the empty state, "R.I.P." and the cancel date on each card |

Reminder badges: "Due in N days" with an icon, amber for 30-day and red for 7-day. Text and an icon carry the meaning, not just the colour [R8.7]. The category appears as a plain text label (a small pill with the name), so it also does not rely on colour [R9.17].

All palette pairs must pass a 4.5:1 contrast check during implementation [R8.3]. For the main theme this was computed in Phase 4 with the WCAG formula for every text/background pair in `base.css` (all between 6.5:1 and 16.6:1; control borders and focus rings are at least 3.88:1 against 3:1 needed). The Graveyard theme still needs the same check in Phase 5. All animations sit behind `@media (prefers-reduced-motion: no-preference)` [R8.5]. The layout uses CSS grid/flex with a single breakpoint near 640px [R8.6].

## 7. Privacy: the public repo (decided: Option A)

The GitHub repo is **public**, and the real seed data has real emails and X handles. Decision: real accounts never enter git [R7.8–7.10].

**How it works**
- `src/data/seed.example.ts` is committed. It has the exact prices, currencies, cycles, dates, statuses, notes, categories and IDs from the requirements, but fake accounts (`demo.tr@example.com`, `demo.hk@example.com`, `@demo_legacy`, `@demo_user`).
- `src/data/seed.local.ts` is listed in `.gitignore`. It exports the same `SeedData` shape with the real accounts. It is optional.
- `src/data/seed.ts` chooses between them. The `import.meta.glob` call below is a Vite feature that returns an empty result when the file does not exist, so a fresh clone builds without it and without errors:

```ts
const local = import.meta.glob('./seed.local.ts', { eager: true }) as
  Record<string, { localSeed: SeedData }>;
export const activeSeed: SeedData = Object.values(local)[0]?.localSeed ?? exampleSeed;
```

- Tests import `exampleSeed` **directly**, never `activeSeed`. The acceptance test therefore passes on a fresh clone [R7.9].
- A consistency test runs only if the local seed exists. It checks that the local seed equals the example seed in everything except the `account` fields. This protects the acceptance numbers if the user edits the local file [R7.9].

**Keeping real data out of git**
- The spec files already use only the fake accounts.
- Before every commit and push, run a scrub check over tracked files and over the git history of the branch, looking for the real account strings. The check command is typed in the terminal only, so the strings are not stored in any file. It must find nothing.
- No real account strings go into commit messages, PR text, README or test names.
- `git status` is checked for `seed.local.ts` before committing, and it must not be listed.

**Backup files** hold real accounts too. They are downloaded to the user's device and must not be committed. `.gitignore` also lists `subscription-manager-backup-*.json` [R10.8].

## 8. Testing strategy

Vitest tests for the domain layer only, using an injected `today = 2026-12-05` and a fixture rate `TRY = 0.2` (not the placeholder default):
- `dates`: month-end clamping, leap years, `daysBetween` across year boundaries.
- `renewal`: roll-forward, anchor kept for month-end dates, renewal today.
- `reminders`: boundaries at 0, 7, 8, 30 and 31 days, for monthly plans (7-day tier only) and yearly plans (7-day and 30-day tiers).
- `totals`: single and mixed currencies, missing rate, cancelled excluded, rounding once, same-name subscriptions not merged.
- `totalsByCategory`: each active subscription in exactly one row, grand total equals `computeTotals` of everything, integer yearly amounts of rows add up exactly, unrounded approx values add up within 1e-9, empty category is zero and not incomplete, a missing rate marks only rows that contain that currency, unknown `categoryId` goes to Uncategorized.
- `categories`: name validation (empty, 41 characters, duplicate in another case, "uncategorized"), rename keeps subscriptions, delete moves subscriptions to Uncategorized and deletes none.
- `backup`: export then import gives equal data, invalid JSON, wrong version, bad subscription, duplicate ids and unknown category all handled, and nothing changes on error.
- `storage`: first-run seeding once, no re-seed after deleting everything, corrupt data not overwritten, reset leaves no duplicates.
- `seed`: example seed matches the requirements table (ids, prices, dates, categories). If a local seed exists, it equals the example except for accounts.
- `acceptance.test.ts`: sections A–G of the requirements, using `exampleSeed`.
- `validation` and `money`: bad prices and dates.

## 9. Risks and decisions

| Item | Note |
|---|---|
| Browser data loss | `localStorage` is erased when the user clears site data. Mitigation: JSON export and import in v1 [R10]. The user still has to remember to export. |
| Local seed in a build | `npm run build` bundles `seed.local.ts` into `dist/` if the file exists. `dist/` is git-ignored, but the user must not deploy or share that build. A build made on a fresh clone contains only the example seed. |
| Rounding differences | Displayed subtotals can differ from the displayed grand total by 1 minor unit in rare cases [R9.16]. The underlying values are equal. |
| Default TRY rate | About 0.157 is a placeholder from a quick search, with no confirmed date. The user edits it in the app. |
| Same-device only | Data lives in one browser on one device. There is no sync in v1. |
| Two tabs open at once | Each tab holds its own copy and saves the whole document, so the tab that saves last wins and can overwrite the other tab's changes. v1 does not listen for changes from other tabs. Use one tab at a time. A later version could listen to the browser's `storage` event and reload. |
| Time zones | Dates are plain calendar dates. "Today" uses the browser's local date. A charge made by a Turkish billing system late at night may land a day apart from your local date. |
