# Implementation Plan: Subscription Manager (v1)

Work through these in order. Each task is small enough to review on its own. `_Requirements:_` lines show which requirements the task covers.

**Ground rules**
- Explain each step before doing it.
- Stop at the **2.9 checkpoint** and show the test results before any UI work.
- Commit and push after each completed phase, only after the scrub check below passes.
- **Scrub check (before every commit):** search all tracked files and the new commits for the real account strings (typed in the terminal only, never saved in a file), and confirm `src/data/seed.local.ts` and backup files are not staged. The check must find nothing.

## Phase 0: Decisions (done)

- [x] 0.1 Open questions answered: the two Google AI Pro plans count once each, monthly total uses yearly / 12, privacy Option A (example seed + git-ignored local seed), TRY placeholder 0.157 accepted, JSON backup included, automatic rate fetch excluded.
  - _Requirements: R4.4, R4.5, R7.8–R7.10, R10_
- [x] 0.2 Spec scrubbed of real accounts. Categories (Requirement 9) and backup (Requirement 10) added.
  - _Requirements: R7.10, R9, R10_
- [x] 0.3 User approves this updated spec.

## Phase 1: Project setup

- [x] 1.1 Create a Vite + React + TypeScript project in the repo root. Add Vitest. Add scripts: `dev`, `build`, `test`.
  - _Requirements: none (tooling)_
- [x] 1.2 Add `.gitignore` with `node_modules`, `dist`, `src/data/seed.local.ts` and `subscription-manager-backup-*.json`. Replace the one-line `README.md` with run and test instructions (no real accounts). Run the scrub check, then commit and push Phase 0 and Phase 1 together.
  - _Requirements: R7.10, R10.8_
- [x] 1.3 Create the folder structure from `design.md` section 2 with empty placeholder files.
  - _Requirements: none (structure)_

## Phase 2: Domain logic (no UI), each with tests

- [x] 2.1 `types.ts`: `Subscription` (with `categoryId`), `Category`, `Rates`, `AppData`, `SeedData`, `Currency`, `Cycle`, `Status`.
  - _Requirements: R1.1, R1.7, R7.7, R9.1_
- [x] 2.2 `dates.ts`: validate `YYYY-MM-DD`, add months with end-of-month clamping, `daysBetween`.
  - Tests: leap years, Jan 31 + 1 month, year boundaries, invalid dates like 2027-02-30.
  - _Requirements: R1.4, R2.5_
- [x] 2.3 `money.ts`: parse a price string to minor units, format with `Intl.NumberFormat`, round half up, per-currency decimals.
  - Tests: `219.99`, `1,588`, `0`, `-5`, `abc`, JPY with no decimals; confirm `₺` and `HK$` render.
  - _Requirements: R1.3, R1.7, R4.7, R5.1_
- [x] 2.4 `renewal.ts`: effective next renewal from a stored anchor and an injected `today`.
  - Tests: future date unchanged, past date rolls forward, renews today = 0 days, anchor on the 31st, yearly plans.
  - _Requirements: R2.4, R2.5, R2.6, R2.7_
- [x] 2.5 `reminders.ts`: 7-day tier for all plans, 30-day tier for yearly plans only, one tier per subscription, cancelled excluded.
  - Tests: boundaries at 0, 7, 8, 30, 31 days for monthly and for yearly plans.
  - _Requirements: R3.1, R3.2, R3.3, R3.6_
- [x] 2.6 `totals.ts`: `computeTotals` (exact values, per currency, HKD approx, missing-rate flag), `presentTotals` (single rounding step), and `totalsByCategory` (one row per category plus Uncategorized, independent grand total).
  - Tests: single currency, mixed currencies, missing rate, rounding once, cancelled excluded, same-name subscriptions not merged, each active subscription in exactly one row, rows add up to the grand total (exact integers, approx within 1e-9), empty category is zero and not incomplete, missing rate marks only rows with that currency, unknown `categoryId` goes to Uncategorized.
  - _Requirements: R4.1–R4.9, R6.1, R9.9–R9.16_
- [x] 2.7 `validation.ts` and `categories.ts`: subscription form validation with field-level errors, and category name validation, add, rename, delete (with affected count) and list filter.
  - Tests: name rules (empty, 41 characters, duplicate in another case, "Uncategorized"), rename keeps subscriptions, delete moves subscriptions to Uncategorized and deletes none, filter never affects totals input.
  - _Requirements: R1.2–R1.4, R9.1–R9.8, R9.18_
- [x] 2.8 Seed data: `seed.example.ts` (exact values and ids from `requirements.md`, fake accounts, five categories, default rates with TRY about 0.157 labelled placeholder), `seed.ts` (chooses the local seed if present, else the example, using `import.meta.glob`), and an optional `seed.local.ts` on the user's machine only, with the real accounts (not committed).
  - Tests: the example seed matches the requirements table; if a local seed exists, it equals the example except for the `account` fields.
  - _Requirements: R5.6, R7.3, R7.5, R7.8–R7.10, R9.6_
- [x] 2.9 **Checkpoint: `tests/acceptance.test.ts`**. Encode sections A–G of the acceptance test using `exampleSeed` (never the local seed), `today = 2026-12-05` and `TRY = 0.2`. Run `npm test` and show you the results before any UI work begins. Also run the test with the local seed present to confirm the figures are identical.
  - _Requirements: Acceptance test A–G (R2, R3, R4, R6, R9)_
- [x] 2.10 After your approval of the checkpoint: run the scrub check, then commit and push Phase 2.
  - _Requirements: R7.10_

## Phase 3: Storage and state

- [x] 3.1 `storage.ts`: load, save, first-run seeding (including categories), schema version, corrupt-data error, reset to seed, unknown category ids treated as Uncategorized, `localStorage` failure handling.
  - Tests: first run seeds once, deleting everything does not re-seed, corrupt JSON returns an error and leaves the stored value untouched, reset restores subscriptions, categories and rates with no duplicates.
  - _Requirements: R7.1–R7.7, R9.8_
- [x] 3.2 `useSubscriptions` hook: add, update, delete, cancel, resurrect, add/rename/delete category, update rates, reset. Saves after each change.
  - Built as pure `actions.ts` + a `store.ts` that saves after each change, with `useSubscriptions` as a thin React hook over the store.
  - _Requirements: R1.5, R1.6, R5.3, R6.2, R6.4, R9.2–R9.5_
- [x] 3.3 Run the scrub check, then commit and push Phase 3.
  - _Requirements: R7.10_

## Phase 4: Main interface

- [x] 4.1 App shell and base styles: header, Active/Graveyard switch, CSS variables for the main theme, responsive layout.
  - The Graveyard tab is a holding message until Phase 5. Main-theme colour contrast was computed for every pair.
  - _Requirements: R8.1, R8.3, R8.6_
- [x] 4.2 Subscription list and row: sorted by effective renewal, category label, price with cycle, days remaining, "then …" text.
  - _Requirements: R2.1, R2.2, R2.3, R2.6, R2.8, R9.17_
- [x] 4.3 Reminders panel and row badges: text and icon, not colour only, with an empty state.
  - _Requirements: R3.3, R3.4, R3.5, R8.7_
- [x] 4.4 Totals card: monthly and yearly, per-currency lines, HKD approx with "≈", rates date, and an "incomplete" warning.
  - _Requirements: R4.1, R4.2, R4.8, R4.9_
- [x] 4.5 Add/Edit form dialog: all fields including the category dropdown (default Uncategorized), inline errors, cancel discards changes.
  - _Requirements: R1.1–R1.5, R1.8, R9.7_
- [x] 4.6 Confirm dialog for delete, reset and resurrect-date entry.
  - _Requirements: R1.6, R6.4, R6.5, R7.5_
- [x] 4.7 Rates dialog: editable rates, HKD fixed at 1, rates date, placeholder note for TRY.
  - _Requirements: R5.2, R5.3, R5.4, R5.6_
- [x] 4.8 Error screen for corrupt data, with "Reset" and "Download raw data".
  - _Requirements: R7.6_
- [x] 4.9 "By category" subtotals: one card per category and Uncategorized (when it has active subscriptions), monthly and yearly per currency, HKD approx, "No active subscriptions" state, "incomplete" note.
  - _Requirements: R9.9–R9.16_
- [x] 4.10 "Manage categories" dialog: add, rename, delete with a confirmation that states how many subscriptions become Uncategorized, and inline name errors.
  - _Requirements: R9.2–R9.5_
- [x] 4.11 (Nice to have, only if it stays simple) category filter chips above the list: All, each category, Uncategorized. The filter changes only the list rows, never reminders or totals. Skip it if it needs more than a small amount of code.
  - _Requirements: R9.18_
- [x] 4.12 Run the scrub check, then commit and push Phase 4.
  - _Requirements: R7.10_

## Phase 5: The Naughty List (first built as an eerie Graveyard, then re-themed for Christmas)

- [x] 5.1 Naughty List view: grid of gift tags with name, account, category, last price, cancellation date, notes, most recently cancelled first, plus an empty state saying "Nothing on the naughty list".
  - _Requirements: R6.1, R6.3, R6.6_
- [x] 5.2 Restore (asks for a new renewal date that starts empty, keeps the category) and permanent delete ("Delete forever", asks first).
  - _Requirements: R6.4, R6.5_
- [x] 5.3 "Money no longer spent" summary, kept visually separate from active totals.
  - _Requirements: R6.8_
- [x] 5.4 First theme: an eerie Halloween look in `graveyard.css`. **Replaced by 5.6.**
  - _Requirements: R8.2, R8.5, R8.8_
- [x] 5.5 Run the scrub check, then commit and push Phase 5.
  - _Requirements: R7.10_
- [x] 5.6 **Change of mind: replace the Halloween theme with a Christmas theme.** Rename Graveyard to **Naughty List** and Resurrect to **Restore**. Remove "Rest in peace", the ghost, the tombstone shapes and the fog. New `christmas.css` for the Naughty List view only: deep pine green, warm red and gold on cream; gift-tag cards with rounded corners and a red and green ribbon strip; a tree and reindeer inline SVG (no emoji) in the header and the empty state; gentle snow behind the content, drawn only when reduced motion is not requested. Contrast tests cover the Christmas theme, including text over the darkest snow colour, and that nothing animates (and no snow is drawn) outside the reduced-motion block.
  - _Requirements: R6, R8.2, R8.3, R8.5, R8.8_
- [x] 5.7 **Christmas music (new Requirement 11).** A music toggle on the Naughty List view, off by default, never autoplays. "Jingle Bells" is synthesized with WebAudio (no audio file, fully offline, low volume), loops, stops when toggled off and when leaving the view. Tested with a fake audio context and, for the clicking, a simulated browser (jsdom, development only).
  - _Requirements: R11_
- [x] 5.8 Run the scrub check, then commit and push the Christmas change.
  - _Requirements: R7.10_

## Phase 6: Polish and final checks

- [x] 6.1 Accessibility pass: keyboard-only walkthrough, focus rings, labels, contrast check of both themes.
  - Already done and kept in tests: contrast of BOTH themes, computed from the stylesheets (tests/theme.test.ts), labels linked to inputs, badges with words, no motion outside the reduced-motion block, and the music button off by default and stopping when the view is left (clicked in a simulated browser). Still needed: a real-browser keyboard walkthrough (tab order, focus ring visible, dialogs open with focus inside and return focus to the opener, Escape closes), and a screen-reader spot check of the confirmation messages.
  - User check on a Surface (Windows, Brave, Node v26.14.0), app date 2026-12-06. Keyboard use (Tab and Enter on Mark cancelled) **found a bug: focus was lost after the card was removed**, so no focus ring showed anywhere. Fixed (see the focus design in design.md section 5.1a, Requirement 8.9, and tests/focus.test.tsx, 26 tests that failed before the fix and pass after).
  - **Not reported by the user, so not verified:** a screen-reader spot check of the confirmation messages, the full tab order, and Escape closing each dialog. The focus fix itself is verified by tests in a simulated browser only, so it is re-checked in task 6.7.
  - _Requirements: R8.3, R8.4, R8.7, R8.9_
- [x] 6.2 Check at 375px and desktop width, including the category cards and the Manage categories dialog.
  - Needs a real browser. Phases 4 and 5 could only check rendered markup, because this environment does not allow a dev server. The user will run the app locally for this. Things worth looking at: the gift tags (ribbon strip, rounded corners, the punched hole not touching long names) at 375px and on desktop, the tree and reindeer picture (does it read as a tree and a reindeer, at header size and in the empty state), that the snow is gentle, sits behind the cards and never over text, and that with the system setting "reduce motion" turned on there is no snow at all; the dialogs on a small screen, and the view switch wrapping on a phone.
  - User check on a Surface (Windows, Brave, Node v26.14.0), app date 2026-12-06. **Passed:** the gift-tag cards look right on desktop and at phone width (ribbon and gold hole, the name not obscured), the tree and reindeer read clearly in the header and the empty state, and the snow falls behind the cards and does not cover text.
  - **Not reported by the user, so not verified:** that there is no snow at all with the system "reduce motion" setting on, and the dialogs, category cards and view switch at phone width. Listed in task 6.7.
  - _Requirements: R8.5, R8.6_
- [x] 6.3 Manual end-to-end check of the seed data in the running app. Because the real date will not be 2026-12-05, check the app against the expected values for the real day and confirm the acceptance test with the injected date passes. Walk through the category rename, delete and cancel scenarios (section G4, G5).
  - User check on a Surface (Windows, Brave, Node v26.14.0), app date 2026-12-06. **Passed:** totals and per-category subtotals (yearly HK$5,008 plus TRY 2,639.88, approx HK$5,422.46 at the 0.157 rate), sort order, reminders (nothing due soon on that date), Mark cancelled and Restore with the category kept and the totals updated.
  - **Not reported by the user:** category rename and delete in the running app (sections G5). They are covered by tests only.
  - _Requirements: Acceptance test A–G_
- [x] 6.4 Run `npm run build` and `npm test`. Fix anything that fails. Update `README.md`.
  - Done: typecheck, lint, 739 tests and the production build pass with and without the local seed. README refreshed (what the app does, Node versions, backup).
  - _Requirements: none (quality)_
- [x] 6.5 Run the scrub check, then commit and push Phase 6.
  - _Requirements: R7.10_
- [x] 6.6 **Listen to the Christmas music on a real device** (the user does this). Check that it sounds like "Jingle Bells", that the volume is low and comfortable at a normal system volume, that it only starts when the button is pressed, that it stops when pressed again and when switching to the Active view, and that a second browser tab or a phone behaves the same.
  - User check on a Surface (Windows, Brave, Node v26.14.0), app date 2026-12-06. **Passed:** the music plays "Jingle Bells" at a low volume.
  - **Not reported by the user:** that it stops when toggled off and when switching to the Active view, and the behaviour in a second tab or on a phone. Those are covered by tests that click, and are in task 6.7 for a real check.
  - _Requirements: R11_
- [x] 6.7 **Re-check in a real browser (the user does this):** *Result (user, real browser on a Surface, Dec 2026, feat/dark-mode at 6aa074b): PASSED, with one waiver. Earlier (after 62cdf31): focus after Mark cancelled lands on the "Subscriptions" heading with a visible ring. Now: focus after Restore lands on the "Naughty List" heading with a visible ring; focus after Delete forever lands on the same heading; the music stops when toggled off and when switching views; there is no snow with reduce-motion on; phone-width dialogs fit (390px, checked together with 8.6). **Waived, not passed:** the screen-reader check (e). The user decided it is not important for this app, so it was not done. **Not separately reported:** focus after Delete on the Active view, after Dismiss on the confirmation message, and after deleting a category. These are covered by the simulated-browser tests only.* Original list: (a) the focus fix: with the keyboard, do Mark cancelled, Delete, Restore and Delete forever, and Dismiss on the confirmation message, and confirm focus lands on the view heading with a **visible focus ring** (if no ring shows, switch the heading rule in base.css from :focus-visible to :focus); also delete a category in Manage categories; (b) with the system "reduce motion" setting on, confirm there is no snow; (c) the music stops when toggled off and when switching to the Active view; (d) the dialogs, category cards and view switch at phone width; (e) optionally, a screen-reader check that the confirmation message is announced.
  - _Requirements: R8.4, R8.5, R8.6, R8.9, R11_

## Phase 7: Backup (JSON export and import)

- [x] 7.1 `backup.ts`: `buildBackup` and `parseBackup` with whole-file validation, reusing the subscription and category validators.
  - Tests: export then import gives equal data, invalid JSON, wrong format or version, bad price or date, duplicate ids, unknown category becomes Uncategorized and is counted, current data untouched on every error.
  - _Requirements: R10.1, R10.3, R10.4, R10.6_
- [x] 7.2 Backup dialog: "Export backup" (download, privacy warning) and "Import backup" (choose file, summary, confirm replace, error messages). Wire it to the state hook so import replaces all data and sets `seeded: true`.
  - _Requirements: R10.1, R10.2, R10.5, R10.7, R10.8_
- [x] 7.3 **Manual check in a real browser (the user does this):** export a backup, clear the site data, import it, and confirm everything is restored. Also try a damaged file (for example a backup with one character deleted) and confirm the app refuses it and keeps your data. Confirm the downloaded file opens as readable text, and that `.gitignore` covers backup files (it does: `subscription-manager-backup-*.json`).
  - _Requirements: R10_
- [x] 7.4 Run the scrub check, then commit and push Phase 7.
  - _Requirements: R7.10_

## Phase 8: Bright and dark mode (Requirement 12)

Built on the branch feat/dark-mode, started from main after PR #1 was merged.

- [x] 8.1 Choose the dark palette and compute the contrast of every pair before writing CSS (deep pine green page, cream text, gold and warm red accents, cards slightly lighter, focus ring at least 7:1).
  - _Requirements: R12.5, R12.6_
- [x] 8.2 Make `christmas.css` themeable with the bright look unchanged: the page glow, snow flakes and the reindeer picture become variables, a `--heading` variable is added, and the bright Christmas block moves to `:root:not([data-mode='dark']) [data-theme='christmas']`. Theme tests updated first, all still green.
  - _Requirements: R12.5, R12.7_
- [x] 8.3 `dark.css`: one block that overrides every colour variable. Tests: contrast of every pair including snow, glow and focus ring, the palette is what was asked for, every colour overridden, no motion, no literal colours.
  - _Requirements: R12.5, R12.6, R12.7, R12.9_
- [x] 8.4 `state/colorMode.ts` (store), `useColorMode` (hook): follows the system until the user chooses, then remembers the choice, safe when storage or matchMedia is missing. 39 tests.
  - _Requirements: R12.2, R12.3, R12.8_
- [x] 8.5 `ModeSwitch` in the header (a real switch button, Bright and Dark labels), the inline no-flash script in `index.html`, and wiring. Tests that click in a simulated browser, and a test that runs the real page script against the store's logic.
  - _Requirements: R12.1, R12.2, R12.3, R12.4, R12.7_
- [x] 8.6 **Check dark mode in a real browser (the user does this):** *Result (user, Surface, feat/dark-mode at 6aa074b with the deeper page #08170f): PASSED. First load in a private window follows the Windows setting with no bright flash; the switch works and the manual choice survives a reload in both directions; dialogs and the date picker follow dark mode; the snow looks fine, not too faint; the palette looks right; the gold focus ring is clearly visible tabbing through the page and the dialogs; at 390px the header wraps well with the switch and the dialogs fit. **Not separately reported:** the music button and music being unaffected by the switch (covered by tests only), and scrollbars. The reduce-motion result (no snow) was reported once, under 6.7, and not repeated for dark mode.* Original list: the switch (keyboard and mouse, bright and dark labels, state is clear); that a dark system setting gives dark mode on first load with **no bright flash**; that your choice is remembered after a reload, and wins over the system setting; the look on both views and in a dialog (pine green page, cream text, gold and red accents, cards slightly lighter, gift tags, the tree and reindeer picture readable); the **gold focus ring** clearly visible on buttons, the switch, a card heading after Mark cancelled, and inside dialogs; the snow (dim by design) and that it is absent with the system "reduce motion" setting on; the music button and music unaffected; the date picker and scrollbars dark; phone width.
  - _Requirements: R12_
- [x] 8.7 Run the scrub check, then commit, push the branch and open a pull request. Do not merge.
  - _Requirements: R7.10_

## Out of scope

- Automatic exchange-rate fetching (v1 stays fully offline).
