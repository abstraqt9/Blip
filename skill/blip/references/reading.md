# Answering questions about the owner's money

The app is the quickest place for the owner to see a number. Answer from the Sheet when they ask
you, and compute; never read a column by eye and estimate. If a code sandbox is available, put
the rows there and calculate with code. State what a figure covers ("spending this month, to
today, refunds taken off").

## First, the `status` tab

Most everyday questions are answered there without touching the ledger: a balance, what a
person owes, net worth, what was spent this month, what the budget has left. Read `status!A:C`.

- `balance:<account id>`, `free:<account id>` (balance less its pots, where there are pots),
  `net_worth`, `rate`, `month` and `month:spent`, `month:counted`, `month:outside`,
  `month:income`, `budget`, `budget:left`, `to_check`.
- It is a copy made at the last sync. `ledger_rows` is how many ledger rows (below the header)
  it covers. If the ledger now has more, read those extra rows and adjust the figure, or tell
  the owner the figure is as of `ledger_as_of` and will catch up when the app next syncs.
- It covers this month only. Anything about another period, a category, or a list of entries
  comes from the ledger, below.

If the tab is missing, work from the ledger as described in the rest of this page.

## What the ledger says

The ledger keeps every version of every entry. Before any sum:

1. Group rows by `id`.
2. In each group keep the row with the latest `updated_at` (if equal, the one further down).
3. Drop it if `deleted` is TRUE.

What is left is one row per real transaction. Skipping this step double-counts every entry that
was ever corrected.

## Reading without drowning

The ledger has thousands of rows; reading all of it costs a lot. Read what the question needs:

- **This month, this week, recent entries:** the app appends at the bottom, so recent entries are
  near the end. Read `ledger!A:A` for the row count, then the last few hundred rows. Check the
  earliest `ts` you got is before the period starts; if not, read further back.
- **A balance, or net worth:** needs every row for that account since its last `set` row, which
  usually means the whole ledger. Read only the columns involved if the tool allows, and say so
  if the answer took a full read.
- **Anything older or wider** (a year, a category over time): the whole ledger. Tell the owner the
  app's Activity screen has Year and All time views with sorting if that would answer it faster.

## The sums

**Balance of an account.** Start from its `opening` in `accounts`. Go through its transactions
in `ts` order:

- `expense`, `cost`: subtract `amount`.
- `income`, `refund`: add `amount`.
- `transfer` out of it: subtract `amount`. Into it: add `to_amount` if set, else `amount`.
- `set`: the balance becomes `amount`. (Within the same minute, a `set` applies last.)

Free balance = balance minus `saved` of the account's open pots. When they ask what an account
holds, give the balance, and the free balance too if it has pots.

**What a person owes.** A person is an account, and its balance follows the same sums. A
`receivable` person with a positive balance owes the owner that much. A `payable` person's
balance goes negative when the owner borrows: minus 500 means the owner owes them 500.

**Net worth.** The sum of every account's balance, people included (what the owner owes is
already negative), with dollar balances valued at the latest rate in `rates`.

**Income in a period.** Sum of `income` minus `cost` with `ts` in the period: what was earned
less what earning it cost. When there are costs, give both halves ("₹40,000 earned, ₹6,000
costs, ₹34,000 net"). A `cost` is never spending.

**Spending in a period.** Sum of `expense` minus `refund` with `ts` in the period. A dollar
amount is converted at the rate in force on its day: the latest `rates` row dated on or before
it. Transfers and lending are never spending.

**By category.** The same sum, grouped by `category` (and `subcategory`).

**Need or want.** An expense's class is its own `class` if set, else its sub-category's, else
its category's, else none.

**Left in the monthly budget.** Budget = the `*` row of `budgets`. Counted spending = spending
in the month, leaving out:

- rows with `budget` = `out`;
- rows inside a bundle whose `budget` is not `in`. A row is inside a bundle if its `bundle`
  column holds that bundle's id, or is blank and its date falls from `from` to `to` (the
  shortest bundle wins if two overlap). A row with `bundle` = `-` is in none;
- rows whose sub-category or category has `budget` = `out`.

A row with `budget` = `in` always counts. Left = budget minus counted. If they ask why the app
shows a different number from "everything I spent", this is why: say how much is left out.

**A goal.** See `references/tabs.md` for the kinds. `less` compares this month to the same day
with the average of the previous three months to that day.

## Sanity checks before you answer

- Does the figure look like their life? A month's spending ten times the last is more likely a
  missed version or a dollar amount read as rupees than a real change.
- Fewer entries can mean less logging, not less spending. Say so when it matters.
- Times of `00:00` mean "time unknown". Leave those rows out of anything about time of day.
