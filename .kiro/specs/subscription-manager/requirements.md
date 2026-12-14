# Requirements: Subscription Manager (v1)

## Introduction

A personal, single-user web app to track paid subscriptions: what they cost, when they renew, which category they belong to, and which ones have been cancelled. Data stays in the user's own browser (local-first). There are no payments, no accounts, no login and no server in v1.

Cancelled subscriptions are moved to an archive called the **Naughty List**, which has a Christmas look (pine green, warm red and gold on cream, with gift tags, a tree and reindeer picture, and gentle falling snow) and an optional Christmas music button. The rest of the app stays clean and calm.

## Glossary

- **Subscription**: one recurring charge on one account. Two plans with the same product name but different accounts are two separate subscriptions.
- **Billing cycle**: `monthly` or `yearly`.
- **Renewal date**: the calendar date of the next charge (`YYYY-MM-DD`, no time of day).
- **Today**: the user's local calendar date. In tests, "today" is injected so results do not change over time.
- **Annualized cost**: what a subscription costs per year. Monthly price x 12, or the yearly price as-is.
- **Monthly equivalent**: annualized cost / 12. A yearly HK$1,588 plan counts as about HK$132.33 per month.
- **HKD approx**: an approximate Hong Kong dollar value, converted with exchange rates the user controls.
- **Minor units**: the smallest currency unit as a whole number (cents). Prices are stored as `21999` for 219.99, so money maths never uses floating-point decimals.
- **Category**: a user-managed label (for example "AI"). Each subscription has at most one.
- **Uncategorized**: the built-in name shown for a subscription that has no category. It is not a stored category and cannot be renamed or deleted.
- **Example seed / local seed**: the example seed is the committed demo data with fake accounts. The local seed is an optional, git-ignored file with the user's real accounts. See Requirement 7.

## Requirements

### Requirement 1: Add, edit and delete subscriptions

**User story:** As a user, I want to record my subscriptions and keep them up to date, so that the app reflects what I actually pay for.

#### Acceptance criteria

1. WHEN the user opens the add form THEN the system SHALL ask for: name, account/email, price, currency, billing cycle (monthly or yearly), next renewal date, status (active or cancelled), category and notes.
2. WHEN the user saves a subscription THEN the system SHALL require name, price, currency, billing cycle, next renewal date and status. Account/email, category and notes SHALL be optional.
3. IF the price is empty, not a number, zero or negative THEN the system SHALL refuse to save and show an error next to the price field.
4. IF the renewal date is empty or not a real calendar date (for example 2027-02-30) THEN the system SHALL refuse to save and show an error next to that field.
5. WHEN the user edits a subscription and saves THEN the system SHALL update it and refresh the list, reminders and totals immediately.
6. WHEN the user chooses delete THEN the system SHALL ask for confirmation, and only after confirmation SHALL it remove the subscription permanently.
7. The system SHALL store a price with its original currency and SHALL NOT convert or overwrite the original price.
8. IF the user is in the middle of a form and cancels THEN the system SHALL discard the changes and leave stored data untouched.

### Requirement 2: Renewal dates and the main list

**User story:** As a user, I want my subscriptions listed by next renewal, so that I see what is charged soonest.

#### Acceptance criteria

1. The system SHALL show all **active** subscriptions in a list sorted by effective next renewal date, earliest first.
2. IF two subscriptions have the same date THEN the system SHALL order them by name, A to Z, so the order is stable.
3. Each list row SHALL show: name, account/email, category (or "Uncategorized"), price with currency symbol and cycle (for example `₺219.99 / month`), effective next renewal date, and days remaining.
4. WHEN a stored renewal date is earlier than today THEN the system SHALL calculate the effective next renewal date by stepping forward one billing cycle at a time until it is today or later. It SHALL NOT change the stored date.
5. Stepping forward SHALL keep the original day of the month. A monthly renewal anchored on the 31st SHALL fall on the last day of shorter months (28/29/30) and return to the 31st when the month has one.
6. A subscription renewing today SHALL show "today" and count as 0 days remaining.
7. A subscription SHALL have exactly one stored renewal date. A second upcoming charge for a monthly plan (for example 2027-01-16 after 2026-12-16) SHALL be derived from the cycle and SHALL NOT be stored as a second subscription.
8. The list MAY show the following charge as secondary text ("then 2027-01-16"), but this SHALL NOT affect totals.

### Requirement 3: Renewal reminders (7 days for all plans, 30 days for yearly plans)

**User story:** As a user, I want to be warned before a renewal, so I can cancel or prepare in time.

#### Acceptance criteria

1. WHEN an active subscription's effective next renewal is 0 to 7 days away (inclusive) THEN the system SHALL flag it as a **7-day reminder** (urgent). This applies to both monthly and yearly plans.
2. WHEN an active **yearly** subscription's effective next renewal is 8 to 30 days away (inclusive) THEN the system SHALL flag it as a **30-day reminder**. **Monthly** plans SHALL NOT get a 30-day reminder: they are flagged only in the final 7 days before each charge. (A monthly plan is never more than about 31 days from its next charge, so a 30-day warning would flag it almost every day.)
3. A subscription SHALL appear in at most one reminder tier, the most urgent one that applies.
4. The system SHALL show a reminders panel above the list, grouped by tier, with the 7-day tier first. Flagged rows in the main list SHALL also carry a visible badge.
5. IF no subscription qualifies THEN the reminders panel SHALL say there is nothing due soon.
6. Cancelled subscriptions SHALL NOT produce reminders.
7. Reminders are in-app only in v1. The system SHALL NOT send emails, push notifications or system notifications.

### Requirement 4: Spend totals

**User story:** As a user, I want to see what I spend per month and per year, so I understand my total commitment.

#### Acceptance criteria

1. The system SHALL show a **monthly total** and a **yearly total**.
2. Each total SHALL be broken down by original currency (for example `₺219.99` and `HK$417.33`) and SHALL also show one **HKD approx** figure.
3. The yearly total SHALL be the sum of each active subscription's annualized cost. The monthly total SHALL be the yearly total / 12, rounded once at the end.
4. Each active subscription SHALL contribute **exactly once** to each total. The number of upcoming charge dates, the product name, the account and the category SHALL NOT change how many times it is counted.
5. Two subscriptions with the same product name (for example the two "Google AI Pro" plans) SHALL be treated as separate subscriptions and SHALL NOT be merged or deduplicated by name.
6. Cancelled subscriptions SHALL be excluded from all totals.
7. Money maths SHALL use whole minor units and a single rounding step (round half up) at display time.
8. IF an active subscription uses a currency with no exchange rate THEN the system SHALL still include it in the per-currency breakdown, mark the HKD approx as **incomplete** and name the missing currency. It SHALL NOT silently treat the rate as 1 or 0.
9. The HKD approx SHALL be visibly labelled as approximate and show the rate date.

### Requirement 5: Currencies and exchange rates

**User story:** As a user with plans in different currencies, I want an approximate HKD figure I can trust and adjust.

#### Acceptance criteria

1. The system SHALL support at least HKD, TRY, USD, EUR, GBP, CNY and JPY, and SHALL use each currency's standard number of decimals (JPY has none).
2. The system SHALL keep a table of "1 unit of currency = N HKD" rates. HKD SHALL always be 1 and not editable.
3. WHEN the user edits a rate THEN the system SHALL save it and recalculate every HKD approx figure.
4. The system SHALL store a "rates last updated" date that the user can edit.
5. The system SHALL work fully offline and SHALL NOT fetch rates from the internet in v1.
6. The default TRY rate SHALL be about 0.157 and be labelled as a placeholder estimate that the user should check.

### Requirement 6: The Naughty List (archive of cancelled subscriptions)

**User story:** As a user, I want cancelled subscriptions kept out of my way but not lost, so I can remember what I cancelled.

#### Acceptance criteria

1. WHEN a subscription's status is `cancelled` THEN the system SHALL remove it from the main list, reminders, totals and category subtotals, and show it on the Naughty List.
2. WHEN the user marks an active subscription as cancelled THEN the system SHALL record the cancellation date (today) and move it to the Naughty List without a page reload.
3. The Naughty List SHALL show for each entry, as a gift tag: name, account/email, category (or "Uncategorized"), last price and cycle, cancellation date, and notes. Entries SHALL be listed with the most recently cancelled first.
4. The Naughty List SHALL have a "Restore" action. WHEN used THEN the system SHALL ask for a new next renewal date, set the status to active and return the subscription to the main list with its category unchanged. It SHALL NOT reuse the old date.
5. The Naughty List SHALL allow permanent delete ("Delete forever"), with the same confirmation as in Requirement 1.6.
6. IF the Naughty List is empty THEN the system SHALL show a friendly empty state with the message "Nothing on the naughty list".
7. IF the user adds or edits a subscription with status `cancelled` THEN the cancellation date SHALL default to today and be editable.
8. The Naughty List SHALL show a count and the total of money no longer being spent ("No longer spent"), clearly separate from the active totals (optional "saved per year" figure, in HKD approx).

### Requirement 7: Local-first storage and seed data

**User story:** As a user, I want my data to stay on my device and be ready to use on first launch, without publishing my real accounts.

#### Acceptance criteria

1. The system SHALL persist all data (subscriptions, categories and exchange rates) in the browser's local storage on the user's device. It SHALL NOT send data to any server.
2. WHEN the app loads THEN the system SHALL restore the previous data, so a page reload does not lose anything.
3. WHEN the app starts for the first time (no stored data and no "seeded" marker) THEN the system SHALL load the seed data below, including the seed categories, and set the marker.
4. IF the user later deletes all subscriptions THEN the system SHALL NOT re-add the seed data on its own.
5. The seed data SHALL use fixed IDs, so a manual "Reset to seed data" action replaces all data (subscriptions, categories, rates) and cannot create duplicates. This action SHALL require confirmation and warn that it overwrites current data.
6. IF stored data is corrupt or from an unknown version THEN the system SHALL NOT crash or silently erase it. It SHALL show an error with a way to reset.
7. Stored data SHALL carry a schema version number for future changes.
8. The repository SHALL contain an **example seed** with the exact data below. The user MAY add a **local seed**, a git-ignored file that has the same IDs, names, prices, currencies, cycles, dates, statuses, notes and categories but real account strings. WHEN the local seed exists THEN the app SHALL use it, and otherwise the example seed.
9. All automated tests, including the acceptance test, SHALL use the example seed only, so they pass on a fresh clone. A consistency test SHALL check that, if a local seed exists, it differs from the example seed only in the account strings.
10. Real emails and handles SHALL NOT appear in any committed file (specs, source code, tests, README, commit messages).

#### Seed categories

| ID | Name |
|---|---|
| `seed-cat-ai` | AI |
| `seed-cat-trading-service` | Trading Service |
| `seed-cat-trading-tools` | Trading Tools |
| `seed-cat-software` | Software |
| `seed-cat-entertainment` | Entertainment |

#### Seed subscriptions (example seed: use exactly this)

| ID | Name | Account (example seed) | Price | Cycle | Stored renewal date | Status | Category | Notes |
|---|---|---|---|---|---|---|---|---|
| `seed-google-ai-pro-tr` | Google AI Pro (Turkey) | demo.tr@example.com | ₺219.99 (TRY, `21999`) | monthly | 2026-12-16 | active | AI | Next charges: 2026-12-16 and 2027-01-16 |
| `seed-google-ai-pro-hk` | Google AI Pro (Hong Kong) | demo.hk@example.com | HK$1,588.00 (HKD, `158800`) | yearly | 2027-08-24 | active | AI | Next payment 2027-08-24 |
| `seed-x-legacy-premium` | X Legacy Premium | @demo_legacy | HK$540.00 (HKD, `54000`) | yearly | 2027-11-29 | active | Entertainment | Renews 2027-11-29 |
| `seed-x-premium` | X Premium | @demo_user | HK$240.00 (HKD, `24000`) | monthly | 2027-02-02 | active | AI | Paid until 2027-02-02, then HK$240/month |

Notes on the seed data:
- The Turkey plan is **one** subscription. The date 2027-01-16 comes from its monthly cycle and is not a second record (Requirement 2.7).
- X Premium is entered as monthly HK$240 with its first charge on 2027-02-02, the date its prepaid period ends.
- The account column is the only part that differs between the example seed and the user's local seed.
- The "Trading Service", "Trading Tools" and "Software" categories start with no subscriptions.

### Requirement 8: Look, feel and accessibility

**User story:** As a user, I want a clean, pleasant interface, with a spooky touch only where it fits.

#### Acceptance criteria

1. The main screens (list, reminders, totals, forms) SHALL use a clean, modern, uncluttered layout with consistent spacing and typography.
2. The Naughty List view (and only that view) SHALL use a Christmas theme, and the Active view SHALL keep the main theme: deep pine green and warm red with gold accents on a cream background; gift-tag style cards with rounded corners and a red and green ribbon strip along the top; a Christmas tree and reindeer picture in the view header and in the empty state, drawn as simple inline SVG and not as emoji; and gentle falling snow behind the content. Gold SHALL be used for decoration only and never for text. The theme SHALL NOT use Halloween wording or imagery.
3. Text and controls SHALL meet WCAG AA contrast (4.5:1 for body text) in both the main and Christmas themes, including text drawn over the darkest snow colour.
4. All actions SHALL be reachable by keyboard, and form fields SHALL have visible labels.
5. WHERE the user's system has "reduce motion" turned on THEN the system SHALL turn off all decorative animation. This includes the falling snow: with reduce motion on, there SHALL be no snow at all, not even a still layer. The snow SHALL only be drawn when the user has not asked for reduced motion.
6. The layout SHALL work on a phone-sized screen (about 375px wide) and a desktop screen.
7. Reminder urgency SHALL NOT rely on colour alone. Badges SHALL include text such as "Due in 5 days".
8. The Christmas styling SHALL be decoration only. It SHALL NOT hide or obscure the data. The snow SHALL be behind the content and SHALL NOT take clicks.
9. WHEN an action removes the element the keyboard focus was on (a card or row after Mark cancelled, Delete, Restore or Delete forever, a category after it is deleted, an Edit that moves a row to the other view, a Dismiss button with its banner, or the error screen after Reset) THEN the system SHALL move focus to a sensible visible target: the heading of the current view, the first field of a dialog that is still open, or the app title. Focus SHALL NOT be left on the page body, where no focus ring shows. WHEN a dialog closes without removing the element that opened it THEN focus SHALL return to that element.

### Requirement 9: Categories

**User story:** As a user, I want to group my subscriptions into categories and see what each category costs, so I know where my money goes.

#### Acceptance criteria

**Managing categories**

1. Each subscription SHALL belong to exactly one category or to none. A subscription with none SHALL be shown as "Uncategorized".
2. The system SHALL let the user add, rename and delete categories from a "Manage categories" dialog.
3. A category name SHALL be trimmed, 1 to 40 characters long, and unique ignoring upper/lower case. The name "Uncategorized" (any case) SHALL be refused. IF a name is invalid THEN the system SHALL show an error next to the field and not save.
4. WHEN a category is renamed THEN every subscription in it (active or cancelled) SHALL keep its category and show the new name.
5. WHEN the user deletes a category THEN the system SHALL first ask for confirmation, stating how many subscriptions (active and cancelled) will become Uncategorized. After confirmation it SHALL remove the category and set those subscriptions to Uncategorized. It SHALL NOT delete any subscription, and totals SHALL NOT change.
6. The system SHALL create the seed categories from Requirement 7 and assign the seed subscriptions as shown in the seed table.
7. The add/edit form SHALL have a category dropdown listing "Uncategorized" (default) followed by all categories.
8. IF stored or imported data refers to a category that does not exist THEN the system SHALL treat the subscription as Uncategorized and SHALL NOT crash.

**Category subtotals**

9. The system SHALL show a subtotal for each category, in category order, plus "Uncategorized" last when it has at least one active subscription.
10. Each subtotal SHALL show the **monthly equivalent** and the **yearly** amount, each broken down by original currency, plus an **HKD approx** figure, using exactly the money rules of Requirement 4 (whole minor units, annualized sum first, monthly = yearly / 12, a single rounding step, and the missing-rate "incomplete" flag).
11. A subtotal SHALL include only **active** subscriptions. Cancelled subscriptions SHALL be excluded.
12. IF a category has no active subscriptions THEN its subtotal SHALL show "No active subscriptions" and zero amounts. It SHALL NOT be marked incomplete.
13. Each active subscription SHALL be counted in exactly one subtotal.
14. IF a rate is missing THEN only the subtotals containing a subscription in that currency SHALL be marked incomplete.

**Consistency with the overall totals**

15. The **grand total** (all categories and Uncategorized) SHALL equal the Requirement 4 totals. The per-currency yearly amounts of all subtotals SHALL add up exactly to the grand total's per-currency amounts, because they are whole minor units.
16. Each HKD approx figure is rounded once for display. For that reason, the sum of the displayed subtotal HKD approx figures MAY differ from the displayed grand total by up to 1 minor unit per category. The unrounded values SHALL be equal, and the tests SHALL assert that.

**Display and filtering**

17. Each list row SHALL show its category as a text label, not by colour alone.
18. WHERE it stays simple, the main list MAY offer a category filter (All, each category, Uncategorized). The filter SHALL change only which rows the list shows. It SHALL NOT change reminders, totals or subtotals.

### Requirement 10: Backup (JSON export and import)

**User story:** As a user, I want to save my data to a file and restore it, so that clearing my browser does not lose everything.

#### Acceptance criteria

1. The system SHALL have an "Export backup" action that downloads one JSON file named `subscription-manager-backup-YYYY-MM-DD.json`. It SHALL contain the schema version, all subscriptions (active and cancelled), all categories, the exchange rates and the export date.
2. The system SHALL have an "Import backup" action that lets the user choose a JSON file from their device.
3. BEFORE changing anything, the system SHALL validate the whole file: valid JSON, known schema version, every subscription and category passes the same rules as the forms (Requirements 1 and 9), unique IDs, and no unknown fields that break the structure.
4. IF the file is invalid THEN the system SHALL show a clear message that names the problem and SHALL leave the current data untouched.
5. IF the file is valid THEN the system SHALL show a summary (number of subscriptions, number of categories, export date) and ask for confirmation that it **replaces** all current data. Import SHALL NOT merge with current data.
6. IF an imported subscription points to an unknown category THEN the import summary SHALL say how many become Uncategorized (Requirement 9.8).
7. Export and import SHALL work offline and entirely in the browser. No data SHALL be sent anywhere.
8. The export action SHALL warn that the file contains personal account details and should be stored privately.

### Requirement 11: Christmas music on the Naughty List

**User story:** As a user, I want optional Christmas music while I look at the Naughty List, which never plays unless I ask for it.

#### Acceptance criteria

1. The Naughty List view SHALL have a music toggle button, labelled with its state (for example "Christmas music: Off"). The button SHALL NOT appear on the Active view. The music SHALL be **off** every time the view is opened. The system SHALL NOT play any sound until the user presses the button, and SHALL NOT remember the choice between visits.
2. WHEN the user turns the music on THEN the system SHALL play "Jingle Bells" (a public-domain tune) **synthesized in the browser with WebAudio**, at a **low volume**. The system SHALL NOT use an audio file or an audio element, and SHALL NOT use the network. It SHALL work fully offline.
3. The music SHALL stop when the user turns the toggle off, and when the user leaves the Naughty List view (for example by choosing the Active view). Coming back to the Naughty List SHALL find the music off again.
4. The tune SHALL repeat with a short pause until it is stopped.
5. IF the browser cannot play sound THEN the button SHALL stay off and the system SHALL show a short message saying so. It SHALL NOT fail or show an error screen.
6. The toggle SHALL be reachable by the keyboard and SHALL expose its on/off state to screen readers (a pressed/not-pressed button). The state SHALL be shown in words and not by colour alone.
7. Playing music is not an animation, so the reduce-motion setting does not change the music. The user starts it, and it never starts on its own.

### Requirement 12: Bright and dark mode

**User story:** As a user whose eyes find the cream and white layout too bright, I want to switch the whole app to a dark mode, and have the app remember my choice.

#### Acceptance criteria

1. The header SHALL have a switch on every view, clearly labelled **Bright** and **Dark**, that shows the current mode and changes it. It SHALL work with the keyboard (Tab to reach it, Enter or Space to press it) and SHALL tell screen readers that it is a switch called "Dark mode" and whether it is on. The current mode SHALL be shown in words (the active label is bold and underlined) and not by colour alone.
2. WHEN the user has not chosen a mode THEN the app SHALL follow the system setting (`prefers-color-scheme`), and SHALL follow it if the system setting changes while the app is open. Merely opening the app SHALL NOT save a choice.
3. WHEN the user presses the switch THEN the choice SHALL be saved in this browser (`localStorage`) and SHALL win over the system setting from then on, including after the page is reloaded and when the system setting changes. IF the browser blocks or refuses storage THEN the choice SHALL still apply for the visit and the app SHALL say it was not saved. A saved value that is not exactly "bright" or "dark" SHALL be ignored.
4. The mode SHALL be applied before the first paint, so that a dark-mode user never sees a flash of the bright layout when the page loads.
5. Dark mode SHALL apply to the whole app: both views, every dialog, and the error screen. Its look SHALL keep the Christmas identity: a deep pine green page, cream text, gold and warm red accents, and cards slightly lighter than the page.
6. Every text and background pair in the dark mode SHALL meet WCAG AA contrast (4.5:1 for text, 3:1 for control borders), including text over the lightest snow flake and the page glow, the same as the bright themes. The keyboard focus ring SHALL stay clearly visible in dark mode: at least 7:1 against the page and against cards.
7. The snow, the music button, the reduced-motion behaviour, the keyboard focus handling and all other behaviour SHALL be unchanged in both modes. The mode switch SHALL NOT start, stop or change the music. Nothing in dark mode SHALL animate outside the reduced-motion rule, and the switch's thumb SHALL move with an animation only when the user has not asked for reduced motion.
8. The only thing saved for the mode SHALL be the word "bright" or "dark", in this browser, under its own key. It SHALL NOT be included in a backup file, and SHALL NOT be sent anywhere.
9. WHERE the browser offers native controls (date pickers, scrollbars, form fields) THEN they SHALL follow the mode.

## Acceptance test (fixed clock)

The test uses an **injected "today" of 2026-12-05**, the fixture rate **1 TRY = 0.2000 HKD**, and the **example seed** (Requirement 7.9). A fixed date is required because the reminder result depends on the real date. In the live app the Turkey plan (monthly) is flagged only from 2026-12-09 to 2026-12-16 (the last 7 days before its charge), and after the charge passes the app rolls the date forward to 2027-01-16.

*Change log:* the first version of this test flagged the Turkey charge as "due within 30 days". The reminder rule was then changed so that the 30-day tier applies to yearly plans only (Requirement 3.2). With today fixed at 2026-12-05 no seed subscription is flagged.

Account strings do not affect any figure below, so the results are the same with the user's local seed.

After loading the seed data, the following SHALL all be true.

**A. List order (active, earliest first)**

| # | Subscription | Category | Effective next renewal | Days from 2026-12-05 |
|---|---|---|---|---|
| 1 | Google AI Pro (Turkey) | AI | 2026-12-16 | 11 |
| 2 | X Premium | AI | 2027-02-02 | 59 |
| 3 | Google AI Pro (Hong Kong) | AI | 2027-08-24 | 262 |
| 4 | X Legacy Premium | Entertainment | 2027-11-29 | 359 |

**B. Reminders**

*B1. With today = 2026-12-05 (seed state)*
- **No subscription is flagged.** Both tiers are empty and the reminders panel says there is nothing due soon (Requirement 3.5).
- Google AI Pro (Turkey), 2026-12-16, is monthly and 11 days away. Monthly plans have no 30-day tier, so it gets no reminder.
- X Premium (monthly, 59 days), Google AI Pro (Hong Kong) (yearly, 262 days) and X Legacy Premium (yearly, 359 days) are all too far away.

*B2. The same subscriptions on other fixed dates*

| Today | Who is flagged | Tier | Text |
|---|---|---|---|
| 2026-12-08 | nobody (Turkey is 8 days away, and monthly plans have no 30-day tier) | none | none |
| 2026-12-09 | Google AI Pro (Turkey), 2026-12-16 | 7-day | "Due in 7 days" |
| 2026-12-16 | Google AI Pro (Turkey), charge day | 7-day | "Due today" |
| 2027-07-24 | nobody (Hong Kong plan is 31 days away) | none | none |
| 2027-07-25 | Google AI Pro (Hong Kong), 2027-08-24 | 30-day | "Due in 30 days" |
| 2027-08-17 | Google AI Pro (Hong Kong), 2027-08-24 | 7-day | "Due in 7 days" |

**C. Yearly total**

| Currency | Expected |
|---|---|
| TRY | ₺2,639.88 (= 219.99 x 12) |
| HKD | HK$5,008.00 (= 240 x 12 + 1,588 + 540) |
| HKD approx | HK$5,535.98 (= 5,008.00 + 2,639.88 x 0.2) |

**D. Monthly total**

| Currency | Expected |
|---|---|
| TRY | ₺219.99 |
| HKD | HK$417.33 (= 5,008.00 / 12) |
| HKD approx | HK$461.33 (= 5,535.976 / 12) |

**E. No double counting**
- The TRY yearly total is ₺2,639.88 and NOT ₺5,279.76 (the wrong result if both 2026-12-16 and 2027-01-16 were counted as charges).
- HK$1,588 appears in the HKD yearly total exactly once.
- Both Google AI Pro plans are counted, once each, and neither is merged into the other.
- The sum of all per-subscription annualized costs equals the yearly total.

**F. Archive**
- WHEN X Premium is marked cancelled THEN it moves to the Naughty List with today's date, and the yearly HKD total becomes HK$2,128.00 (= 1,588 + 540). The approx becomes HK$2,655.98 (= 2,128.00 + 527.976, rounded).
- WHEN it is restored with a new renewal date THEN totals return to section C.

**G. Categories**

*G1. Yearly subtotals (seed state)*

| Category | TRY | HKD | HKD approx |
|---|---|---|---|
| AI | ₺2,639.88 | HK$4,468.00 (= 1,588 + 240 x 12) | HK$4,995.98 (= 4,468.00 + 527.976) |
| Trading Service | none | none | HK$0.00, "No active subscriptions" |
| Trading Tools | none | none | HK$0.00, "No active subscriptions" |
| Software | none | none | HK$0.00, "No active subscriptions" |
| Entertainment | none | HK$540.00 | HK$540.00 |
| Uncategorized | not shown (it has no active subscriptions) | | |

*G2. Monthly subtotals (seed state)*

| Category | TRY | HKD | HKD approx |
|---|---|---|---|
| AI | ₺219.99 | HK$372.33 (= 4,468.00 / 12) | HK$416.33 (= 4,995.976 / 12) |
| Entertainment | none | HK$45.00 | HK$45.00 |

*G3. Sums match the grand total*
- Yearly TRY: 2,639.88 equals section C. Yearly HKD: 4,468.00 + 540.00 = 5,008.00 equals section C.
- Yearly HKD approx, unrounded: 4,995.976 + 540 = 5,535.976 equals section C. Displayed: 4,995.98 + 540.00 = 5,535.98.
- Monthly HKD: 372.33 + 45.00 = 417.33 equals section D. Monthly HKD approx: 416.33 + 45.00 = 461.33 equals section D.

*G4. Cancelling X Premium*
- AI yearly becomes ₺2,639.88 + HK$1,588.00, with HKD approx HK$2,115.98 (= 1,588.00 + 527.976). AI monthly HKD becomes HK$132.33 and its approx HK$176.33.
- Entertainment is unchanged.
- The grand total is section F: HK$2,128.00, approx HK$2,655.98. Category check: 2,115.98 + 540.00 = 2,655.98.
- X Premium keeps its category (AI) on the Naughty List and is excluded from every subtotal.

*G5. Category management*
- Rename "AI" to "AI Tools": all three AI subscriptions now show "AI Tools". Totals are unchanged.
- Delete the "AI" category: the three subscriptions become Uncategorized and none is deleted. The Uncategorized subtotal equals the old AI subtotal (yearly ₺2,639.88 + HK$4,468.00, approx HK$4,995.98). The grand total is still section C.
- Adding a category named "ai" (when "AI" exists) or "Uncategorized" is refused with an error.

*G6. Missing rate*
- IF the TRY rate is removed THEN the AI subtotal and the grand total are marked incomplete and name TRY. The Entertainment subtotal is not marked incomplete.

## Out of scope for v1

Payments or payment-method tracking, multiple users, login, cloud sync, email or push notifications, live or automatic exchange-rate fetching (v1 stays fully offline), importing bank statements, price-change history, free-form tags, nested categories, per-category budgets, category colours and icons, reordering categories, any sound other than the optional Naughty List music, saving the music choice, music on the Active view, a "follow the system" option on the switch, and syncing the mode between browser tabs.

## Decisions recorded

1. **Two Google AI Pro plans.** They are separate real charges (different accounts, currencies and cycles). Each counts exactly once and they are never merged or deduplicated by name (Requirement 4.5).
2. **Monthly total.** The monthly equivalent (yearly / 12) is used, not the cash due in the calendar month.
3. **Public repo.** Option A: a committed example seed with fake accounts, and a git-ignored local seed with real accounts (Requirement 7.8 to 7.10).
4. **TRY rate.** The 0.157 placeholder is accepted. The user edits it in the app.
5. **Backup.** JSON export and import is in v1 (Requirement 10). Automatic rate fetching is not.
6. **Categories.** Added as Requirement 9, with five seed categories.
7. **Theme change (Halloween to Christmas).** The eerie Halloween look for cancelled subscriptions was replaced by a Christmas theme. The archive is now the **Naughty List** (was the Graveyard) and its Resurrect action is now **Restore**. The ghost, tombstone shapes, fog and "Rest in peace" wording were removed. All functionality is unchanged: most recently cancelled first, Restore asks for a new renewal date (never reusing the old one) and keeps the category, Delete forever asks first, and the money no longer spent is shown apart from the active totals.
8. **Music.** An optional, off-by-default Christmas music button was added (Requirement 11).
9. **Dark mode.** The cream and white layout was too bright, so a Bright / Dark switch was added to the header (Requirement 12). It follows the system setting until the user chooses, then remembers the choice. Dark mode is **one palette for the whole app** (both views), in the Christmas colours (pine green, cream, gold, warm red), so on the Active view dark mode replaces the indigo accent with gold. Out of scope: a third "follow the system" option on the switch once a choice has been made (clearing the browser's site data returns to following the system).
