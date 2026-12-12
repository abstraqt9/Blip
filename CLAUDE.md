# Finance tracker

A personal finance tracker: expenses, income, transfers, lending and borrowing,
budgets and net worth across rupee (INR) and dollar (USD) accounts. It replaces
the owner's use of the MoneyThings app.

## Status

Prototype, live at https://abstraqt9.github.io/Blip/. It opens on sample data
kept in the browser. Connecting a Google account (Preferences) switches the
device to real data mirrored to a Sheet in the owner's Drive. Sync is tested
only against a stand-in for Google (`tests/sync.js`); the owner's first real
sign-in is the first real test. The UI is a first pass: the
owner has said it needs significant work (no motion, static feel, too much
empty space, too little data on screen) and that features will be reshaped
after they describe their MoneyThings workflow. Expect large changes.

## Decisions already made (do not reopen without the owner)

- **Form:** a PWA, hosted as static files on GitHub Pages from `main`. Not a
  native app, not a Claude artifact.
- **System of record:** one Google Sheet, laid out as in `SCHEMA.md`. Chosen so
  that Claude can read and write the data from chat through the Sheets
  connector, and the owner can inspect it by hand.
- **Two writers:** the app and Claude in chat both write to the Sheet. Rows
  carry a `source` column; the app must validate what it reads.
- **Append-only ledger:** an edit or delete is a new row with the same `id`;
  the last row per `id` wins. Balances and net worth are always derived, never
  stored.
- **Local-first:** the app reads from its local store and syncs in the
  background, so no tap waits on the network.
- **Lending is a transfer** to or from a person, and a person is an account
  (`kind` receivable or payable). It never counts as spending.
- **Look:** dark graphite, one lime accent, Space Grotesk for numbers and
  headings, Inter for text. The owner approved this direction.

## Layout

- `index.html`, `styles.css` — shell and all styling (tokens in `:root`).
- `js/store.js` — data layer; tables mirror `SCHEMA.md`. Start here.
  `applyPull` and `commitPush` hold the merge rules for two writers.
- `js/schema.js` — the Sheet contract in code: columns, cell conversion, row
  validation, and the body used to create the Sheet.
- `js/sync.js` — Google sign-in (full-page redirect, one-hour pass) and sync.
- `js/config.js` — OAuth client id (public by design) and scope.
- `js/seed.js` — deterministic sample data.
- `js/format.js` — money (Indian digit grouping) and dates.
- `js/components.js` — icons, transaction row, charts, sheet chrome.
- `js/txsheet.js` — add/edit transaction sheet and pickers.
- `js/views.js` — the screens. `js/app.js` — routing and navigation.
- `vendor/htm-preact.js` — Preact + htm, vendored so the app works offline.
- `sw.js` — offline cache. Bump `CACHE` and keep `FILES` current whenever a
  file is added or changed, or installed phones keep the old version.
- `SCHEMA.md` — the Sheet contract. Change it and `store.js` together.

No build step: files are served as written. Routes are plain `#name` hashes.

## Checking a change

```bash
node tests/e2e.js
node tests/sync.js
```

`e2e.js` loads every screen and exercises add, edit, delete, a cross-currency
transfer, lending, filters, categories, budgets and a reload. `sync.js` runs
sign-in and sync against an in-memory stand-in for Google: two devices, a row
written by another writer, unreadable rows, an expired pass. Run both before
pushing.

## Sync rules (keep these true)

- Sample data never reaches the Sheet. Connecting replaces it on the device.
- The app asks only for the `drive.file` scope, so it can open only the Sheet
  it created. It finds that Sheet by name through the Drive API and never
  creates a second one when the search itself fails.
- The Sheet is the record. A local ledger row missing from it is kept only if
  it was never uploaded. Reference tables with local edits merge row by row.
- Rows the app cannot read are skipped and listed in Preferences. The app
  never alters or removes them, and will not rewrite a tab that contains one.
- Google gives a browser-only app a pass of about an hour. Renewing it is a
  trip to Google and back; until then changes wait on the device.

## Next

1. Confirm sign-in and sync with the owner's real account, on the Mac and
   inside the iPhone home-screen app.
2. The owner's MoneyThings workflow and reasons for leaving, then a feature and
   UI overhaul driven by that.
3. Import of the owner's MoneyThings export.

## Working with the owner

They want assumptions challenged and plain statements of what is and is not
verified. Do not put personal details, the Sheet's id or any real financial
data in this repository: it is public.
