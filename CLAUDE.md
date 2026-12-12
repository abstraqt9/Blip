# Finance tracker

A personal finance tracker: expenses, income, transfers, lending and borrowing,
budgets and net worth across rupee (INR) and dollar (USD) accounts. It replaces
the owner's use of the MoneyThings app.

## Status

Prototype. Every screen works on sample data kept in the browser's
localStorage. Nothing syncs to Google Sheets yet. The UI is a first pass: the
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
```

Loads every screen and exercises add, edit, delete, a cross-currency transfer,
lending, filters, categories, budgets and a reload. Run it before pushing.

## Next

1. Google sign-in and sync between the app and the Sheet (the untested, risky
   part: two writers on one Sheet).
2. The owner's MoneyThings workflow and reasons for leaving, then a feature and
   UI overhaul driven by that.
3. Import of the owner's MoneyThings export.

## Working with the owner

They want assumptions challenged and plain statements of what is and is not
verified. Do not put personal details, the Sheet's id or any real financial
data in this repository: it is public.
