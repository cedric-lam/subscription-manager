# Subscription Manager

A personal, local-first web app for tracking paid subscriptions: cost, renewal dates, categories and cancelled plans. Single user, no payments, no server. Data stays in your browser.

Status: in development. The plan lives in [`.kiro/specs/subscription-manager/`](.kiro/specs/subscription-manager/):

- [`requirements.md`](.kiro/specs/subscription-manager/requirements.md): what the app must do, with acceptance tests
- [`design.md`](.kiro/specs/subscription-manager/design.md): how it is built
- [`tasks.md`](.kiro/specs/subscription-manager/tasks.md): the step-by-step build plan

## Requirements

- Node.js 22 or newer
- npm

## Run it

```bash
npm install
npm run dev        # start the dev server and open the printed URL
```

## Other commands

```bash
npm test           # run the tests once
npm run test:watch # re-run tests on file changes
npm run typecheck  # check TypeScript types
npm run lint       # lint the code
npm run build      # type-check and build for production into dist/
npm run preview    # serve the production build locally
```

## Backing up your data

Everything is stored only in this browser, so clearing the browser's site data would erase it. Use **Backup** in the app to save a file, and to restore from one.

- **Save a backup** downloads `subscription-manager-backup-YYYY-MM-DD.json`. It contains your account names and emails, so keep it somewhere private. Git ignores these files so they are not committed by accident.
- **Restore** checks the whole file first, shows what it contains, and only after you confirm **replaces** everything you have now. It does not merge. A damaged file is refused and nothing changes.

## Your own data (optional)

The app ships with demo data that uses fake accounts (`example.com`). To see your real accounts instead, create a file named `src/data/seed.local.ts` that has the same data as `src/data/seed.example.ts` with only the `account` fields changed. Git ignores this file, so your accounts are never committed.

Backup files (`subscription-manager-backup-*.json`) are ignored for the same reason.

A build made while `seed.local.ts` exists contains your real accounts. Do not share or deploy it.

## License

See [LICENSE](LICENSE).
