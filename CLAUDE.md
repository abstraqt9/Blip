# Blip

A personal finance tracker: expenses, income, transfers, lending and borrowing,
budgets and net worth across rupee (INR) and dollar (USD) accounts. It replaces
the owner's use of the MoneyThings app.

## Status

Prototype, live at https://abstraqt9.github.io/Blip/. It opens on sample data
kept in the browser. Connecting a Google account (Preferences) switches the
device to real data mirrored to a Sheet in the owner's Drive. Sync is tested
only against a stand-in for Google (`tests/sync.js`); the owner's first real
sign-in is the first real test. The UI has had one density-and-motion pass at
the owner's request (more widgets, a year of sample data, animation, icons).
They expect to keep reshaping it, and features will change after they describe
their MoneyThings workflow. Expect large changes.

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
- **Name and mark:** Blip. The mark is a dot sending out rings; the same
  "ping" is the motion motif (newest value on a chart, the brand mark, sync).
  The owner asked for no ring on the mobile add button.
- **Theme:** light and dark, following the system setting only (no in-app
  switch). Dark tokens are the base in `:root`; the light palette overrides
  them in one `prefers-color-scheme: light` block. `--accent` is for text and
  lines and darkens in light; `--accent-fill` is the brand lime for solid
  buttons in both. Never hard-code a colour outside those token blocks.
- **Motion:** content rises into place, numbers count up, charts draw in,
  presses give feedback. All of it sits inside a `prefers-reduced-motion`
  query in `styles.css` and in `motion.js`, and must stay that way.
- **Icons:** accounts, categories and sub-categories carry an `icon` column
  holding one emoji, editable in the app. The owner likes the 3D icons from
  thiings.co (used by MoneyThings). Its terms allow free downloads for
  personal, non-commercial use with attribution and forbid redistribution,
  so those images must not be committed to this public repository.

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
- `js/motion.js` — count-up numbers, toast, the "just saved" row marker.
- `js/components.js` — icons, transaction row, charts and widgets (bars,
  heatmap, ring, stacked bar, pace chart, and `ScrubChart`, the daily line you
  drag across on the net worth screen), sheet chrome.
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
