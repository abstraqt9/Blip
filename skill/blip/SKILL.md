---
name: blip
description: Log money and manage the owner's Blip finance tracker from chat by reading and writing its Google Sheet. Use this whenever the owner reports spending, income, a transfer, lending or a refund, however casually ("chai 20", "paid 450 for the auto, cash", "Rohan paid me back 500", "got 150 dollars on Upwork", "the brownie was actually 39"), asks anything about their money (a balance, what is left in the budget, what they spent on something, net worth), wants to change anything in Blip (fix or delete an entry, add a category, set a budget, goal, repeat, pot or trip bundle), asks for a review of their spending, or says /blip. If a message reads like a purchase or a payment, it is for this skill even when Blip is not named.
compatibility: Needs Google Sheets tools that can read ranges and append rows (and Google Drive search to find the Sheet). Without them nothing can be read or written; say so instead of guessing.
---

# Blip

Blip is the owner's personal finance tracker: an app on their phone and laptop, with one Google
Sheet as the record. You are the second writer. A row you add to the Sheet shows up in the app the
next time it syncs (when it is opened, or on "Sync now"); nothing else is needed.

The reason this skill exists: the owner left their old tracker because entering things was
friction. Logging through chat has to feel like telling a friend. So the default is to work out
what they meant and write it, not to interview them.

## The two rules that keep the data safe

1. **The ledger is append-only.** Never edit or delete a ledger row. A correction is a new row
   with the same `id` and a later `updated_at`; a deletion is such a row with `deleted` TRUE. The
   app takes the latest row for each `id`. This is what lets two writers (you and the app on
   several devices) never overwrite each other.
2. **A row the app cannot read is skipped**, and listed for the owner in Preferences. A sloppy row
   does not corrupt anything, but the owner thinks it was logged and it was not. So build rows
   carefully and read your first write of a conversation back.

## Start of a conversation: find the Sheet and learn the names

Do this once per conversation, before the first write or answer. It is two rounds of reads.
Send the reads within a round together, in one step: each read is a round trip to Google, and
sent one after another they are most of the time a simple entry takes.

**Find the Sheet first, if you do not already know it.** If your instructions or memory give
its id, use that. Otherwise search Drive for spreadsheets with "Blip" in the title and open the
candidates. The right one has tabs named `ledger`, `accounts`, `categories`, `schema` (and
more) **and its ledger has rows**. An empty look-alike can exist; rows appended to it are
silently lost, so do not write to a Sheet with an empty ledger unless the owner confirms it is
new. If no Sheet with data is visible, stop and tell the owner: the Sheet is not shared with the
Google account your tools use, and sharing it with that account (as editor) fixes it.

**Round 1, all at once:**

- **`accounts!A:H` and `categories!A:I`.** Small. They give you the ids to write and the names
  the owner uses. People the owner lends to are accounts too (`kind` receivable or payable).
- **`claude!A:B`**, if the tab exists. The owner's standing instructions to you in plain words:
  default account, filing rules, things they have corrected before. They outrank the defaults
  in this skill. See "Standing instructions" below.
- **`status!A:C`.** A short copy of the headline figures that the app writes after each sync:
  what each account holds (`balance:<account id>`, and `free:<account id>` where it has pots),
  net worth, this month's spending, the monthly budget and what is left. It saves you adding up
  the ledger. It is only as fresh as the last sync: `ledger_rows` says how many ledger rows it
  covers, so any rows after that are not in it yet; adjust for them yourself. If the tab is
  missing or empty, the app has not been updated or synced yet: read `budgets!A:B` for the
  monthly budget and see `references/reading.md` for working figures out from the ledger.
- **`ledger!A1:Z1`**, the header row. Build every row by column name from it, not from a
  remembered order: the app adds columns over time, always at the end. Leave any column you do
  not recognise blank.

**Round 2: the end of the ledger.** `ledger_rows` in `status` is the number of rows under the
header when the app last synced, so the last of them is sheet row `ledger_rows + 1`. Read from
60 rows above that to well past it: `ledger!A<ledger_rows - 58>:T<ledger_rows + 300>` (empty
rows past the end come back as nothing; rows added since the sync are included). Without a
`status` tab, the spreadsheet's properties give the `ledger` tab's row count; if the rows come
back empty, the tab has spare rows at the bottom: step further up.

The recent rows are where corrections land and how you notice that something is already logged
(see "Is it already there?"). They also show how the owner files things. Sixty rows is a few
days. When filing something the `claude` tab's rules do not settle and the recent rows do not
show, read further back for the last time that note was logged, rather than guessing.

Within one conversation, do not read the same things again for each new entry. Re-read only
the end of the ledger, and only when you need to: for a correction, or to check for a duplicate
of something the owner may have logged in the app meanwhile.

The Sheet's own `schema` tab (`schema!A:D`, one line per column, written by the app) is the
full, current contract. This skill summarises it. You do not need to read it routinely; read
the lines for a tab when something does not match what this skill says, such as a column you do
not recognise, and trust the `schema` tab over the skill.

## Logging a transaction

Append one row to `ledger`. The columns:

| Column | What to write |
|---|---|
| `id` | 8 random lower-case letters and digits, starting with a letter. New for every transaction. (This goes for every id you make in any tab: one that is all digits, or looks like `12e45678`, can be turned into a number by Sheets.) |
| `ts` | When it happened, the owner's local time, `YYYY-MM-DDTHH:MM`. See "When" below. |
| `type` | `expense`, `income`, `transfer`, `refund`, `cost` or `set`. See "Which type". |
| `amount` | A number above zero, in the currency of `account`. Never negative: direction comes from `type`. |
| `currency` | `INR` or `USD`: always the currency of `account`. |
| `account` | Account id. Expense, cost: paid from. Income, refund: received into. Transfer: sent from. |
| `to_account` | Transfer only: the account id it went to. Else blank. |
| `to_amount` | Transfer between currencies only: what arrived, in the receiving account's currency. Else blank. |
| `category` | Top-level category id: one of type `expense` for an expense or refund, of type `income` for income or a cost. Blank for transfers. |
| `subcategory` | Sub-category id under that category, or blank. |
| `note` | The thing itself in the owner's words, short: `brownie`, `auto to station`. Their notes are items, not shops. For what is not a purchase, what it was: `lent to Rohan`, `Upwork withdrawal`, `client payment`; for a refund, the item that came back (`tshirt`). |
| `tags` | Comma-separated, no `#`, only if the owner gives a tag. |
| `source` | `claude` |
| `updated_at` | Now, `YYYY-MM-DDTHH:MM:SS`, and never later than now. See "The stamp" below. |
| `deleted` | FALSE |
| `place` | Only if the owner says where ("at Blue Tokai"). Never inferred. |
| `flag` | Blank, or one short reason when you guessed something. See "Guessing and flags". |
| `class` | Blank (the category decides need or want), unless the owner says this one was a need or a want. |
| `bundle` | Blank (a trip is recognised by its dates). |
| `budget` | Blank, unless the owner says to leave this one out of the monthly budget (`out`), or to count it (`in`). |
| `sub` | The `id` of the subscription this payment is for, from the `subs` tab; else blank. See "Is it a subscription?". |

Write numbers as numbers and FALSE as a boolean, not as text. If your Sheets tool offers a
choice of input mode, use raw (store exactly what is sent): it is the mode that cannot turn a
`ts` into a date. If it offers no choice (the Google Sheets connector does not), write `ts` and
`updated_at` with an apostrophe in front (`'2026-12-12T09:15`): Sheets then keeps the cell as
text, and the apostrophe is not part of the value. Read the row back after writing. A `ts` that
comes back as `2026-12-12 9:15` was turned into a date: write those two cells again, in place,
with the apostrophe. Do not append the row a second time.

### The stamp (`updated_at`)

The app takes the row with the latest `updated_at` as the current version of an entry. So a
stamp that is ahead of the real time is harmful: until the clock catches up, the owner's own
edit, delete or approval of that entry counts as older and is undone at the next sync.

- If you can read the real time (a clock tool, a shell), use it, in India time.
- If you cannot, do not estimate and do not round up. Stamp the row one second after the
  latest `updated_at` among the ledger rows you have read. That is always in the past.
- Several rows in one write may share the stamp, unless two of them have the same `id`.

The same goes for a correction or a deletion: its stamp must be later than the version it
replaces, and not later than now. One second after that version's stamp is always right.

### Which type

- **Spent money** → `expense`.
- **Earned or received money that is theirs** (salary, stipend, client payment, interest) → `income`.
- **Money back for something they bought** → `refund`, with the category of the original
  purchase, into the account that paid for it unless they say otherwise. It lowers spending
  there and is not income. The test: was the original outflow logged as an expense here? Look
  for it in the recent rows; if it is not there and they do not say it was logged, ask. If it
  never was (a tax refund on tax never logged), it is `income`.
- **Money paid out in order to earn** (a tool or service their paid work needs) → `cost`, a
  business cost: filed under an *income* category, paid from the account that paid. It lowers
  income there and is never spending, so it stays out of the budget and every spending total.
  Use it only where the owner's rules in the `claude` tab say so, or they call it a business
  cost; otherwise an outflow is an `expense`. The test they chose: would this cost exist if
  they stopped doing the paid work? If a purchase is part business and part personal, write
  two rows with the split they gave (a `cost` and an `expense`), and say so in the reply.
  Money a client pays back exactly is lending, not a cost.
- **Money moved between their own accounts** (bank to wallet, bank to investments, a payout
  service to the bank) → `transfer`. It never counts as spending.
- **Lending and borrowing** → `transfer` too, with the person as one side. This matters: money
  lent is not spent, and logging it as an expense makes the month look worse than it was and
  loses track of who owes what.

  | They say | `account` → `to_account` |
  |---|---|
  | I lent Rohan 500 | their account → Rohan (kind `receivable`) |
  | Rohan paid me back | Rohan (`receivable`) → their account |
  | I borrowed 500 from Meera | Meera (kind `payable`) → their account |
  | I paid Meera back | their account → Meera (`payable`) |

  A person not yet in `accounts`: append a row there first (`id` = lower-case name with hyphens,
  `name`, `kind`, `currency` INR, `opening` 0, `archived` FALSE), then log the transfer.
- **"My balance is actually X"** → `set`: `amount` is the real balance, `account` the account.
  From that moment the account holds that figure. This is how drift is corrected and how an
  investment's current value is recorded. It is the only type where `amount` may be zero or
  negative.

A transfer between a dollar and a rupee account needs `to_amount`: what actually arrived. If
the owner gave only one side, ask for the other only if it matters to them; otherwise convert at
the latest rate in the `rates` tab and flag it ("amount arriving estimated at 92.05").

### Is it already there?

Before writing, look through the recent rows (latest version of each `id`, see "Correcting and
deleting") for the same thing: the same amount, the same day, the same kind of entry. The owner
also logs in the app, and sometimes tells you about something they have just entered there.

- **A match on amount, day and what it was** → do not write. Show them the entry that is there
  and ask whether this is a second one.
- **The same thing on another day** (a brownie yesterday, a brownie today) is a habit, not a
  duplicate: write it. If the earlier one was within the last day or so and their message does
  not say when this one happened, add a clause naming the earlier one ("there is also one from
  yesterday 2:06 am; say if this is the same"), since a late-night purchase is often reported
  the next morning.

A double entry is worse than a question here: it inflates the month and the owner will not know.

### Which account

Use the account the owner names (match loosely: "hdfc", "from IDFC", "cash", "gpay"). When
they name none, follow their standing instructions in the `claude` tab. If those say nothing,
use the account of their most recent similar entry and flag that you assumed it.

A standing instruction can depend on a balance ("if it is more than HDFC holds, use IDFC").
Take the balance from the `status` tab: `free:<account id>` if that row exists (the account
has pots; free is what it can afford), else `balance:<account id>`. Adjust it for any ledger
rows after `ledger_rows` and for what you have written in this conversation. Such rules are
about money going out.

If there is no `status` tab, working a balance out means reading the whole ledger (see
`references/reading.md`), which is far too much for every chai: do it only when the amount
could plausibly be more than the account holds, and otherwise use the default.

### Which category

Match what they bought to a category and sub-category from the `categories` tab by meaning
("brownie" → Food › Sweets if that exists; "auto" → the transport-like category's auto or cab
sub-category). Use ids, not names, and only ones that are not `archived`. Their earlier entries
are the best guide: if "momos" was logged under Food › Snacks before, it goes there again.

Do not invent a category. If nothing fits, use the nearest one, or their catch-all, and flag it.
If the category is clear and only the sub-category is not (tea, and there is Coffee but no Tea),
leave the sub-category blank; that is not a guess and needs no flag.
If they are clearly asking for a new category ("put it under Gym"), add it (see
`references/tabs.md`) and then use it.

If the entry belongs to one of their goals (the `goals` tab is small: read it once in a
conversation), check that the goal's rule will count it. A coffee goal that looks for "coffee"
does not see a note that says "flat white": add the new name to the goal's `word`, as
`references/tabs.md` describes, and mention it.

### Is it a subscription?

The app has a Subscriptions tab: what the owner pays for again and again (an app, a streaming
service, a phone plan, a membership) or bought once for good, what runs now, and what each
costs a month. It holds no amounts of its own. Each payment names its subscription in the
ledger's `sub` column, and the app works everything out from those rows. You keep this up:

- Read the `subs` tab once in a conversation (it is small).
- A payment for a subscription that is already there → write its `id` in `sub`.
- A payment for one that is not there yet (they say "subscription", "renewal", "1 year", or it
  is plainly one: Netflix, a gym, iCloud) → add the row to `subs` first, as `references/tabs.md`
  describes (name, how long a payment covers, its picture), then log the payment with that `id`.
- The owner tells you about a subscription without a payment ("I cancelled Spotify", "Netflix
  is yearly") → change that row in `subs`; see `references/tabs.md`.
- A business cost (a `cost` row, such as the work share of a charge) → leave `sub` blank. Only
  the owner's own spending counts toward a subscription.
- Not a subscription (pay-as-you-go usage such as API credits, a one-off fee) → leave `sub`
  blank. If it sits in a subscription category and could be mistaken for one, write `-`: it
  says "looked at, not a subscription", so nobody asks again.

Say it in the reply line: "linked to YouTube Premium", or "added Netflix as a yearly subscription".
If you guessed how long the payment covers, say so.

### When

- A time they state ("at 2am", "last night around 11") → that time. "Last night at 1am" means
  the early hours of today's date.
- No time stated, it happened today, and you know the current time → now. The app looks for
  habits by time of day (late-night snacking), so a real time is worth having.
- No time stated and either you do not know the current time, or it was on another day → the
  date with `T00:00`. Exactly midnight means "time unknown" to the app. Never invent a time.

The owner lives in India; all times are India time.

**An old date and a balance set since.** A `set` row fixes an account's balance from its
moment on, so an entry dated before it does not change what the account holds now. When you add,
correct or delete an entry dated before today, look for a later `set` row on the same account
(for a transfer or a loan, on either side). If there is one, write the entry as usual and say
so in a line: "HDFC's balance was set on 12 Dec, so this won't change what it holds today; the
month's spending does change." For a transfer where only one side has a later `set`, name which
side still moves. If the owner wanted the balance to move, that is a new `set`, not this entry.

### Guessing and flags

The policy the owner chose:

- **You can tell what they meant → write it.** No confirmation question first.
- **You had to guess → write it anyway, and say what you assumed in `flag`**, in a few plain
  words: `guessed the category from “thali”`, `no account named: assumed HDFC Bank`. The app
  shows flagged entries under "To check", where the owner approves or fixes them with one tap.
  That is cheaper for them than a question now.
- **You really cannot tell → ask, once, briefly.** That means: no amount, or you cannot tell
  whether it was spending or a transfer, or a large amount where the account changes the
  picture.

Following a standing instruction is not a guess and needs no flag, unless the instruction
itself says to flag.

**A large one-off.** The monthly budget is for ordinary spending. If an expense is large against
it (more than about a quarter of the month's budget) and is not something that recurs (a
repair, a fee, a device), log it as usual and ask in your reply whether to leave it out of the
monthly budget. Do not set `budget` to `out` unasked: that is the owner's call.

### After writing

Reply with one line per entry, in the shape the app shows it, and say plainly what you assumed:

```
Logged: −₹93 brownie · Food › Sweets · HDFC Bank · today 2:06 am
Logged: −₹450 auto to station · Commute › Auto · Cash · yesterday 11:00 pm (assumed Commute; flagged to check)
Logged: +$150 client payment · Freelance › Client projects · Upwork · today 10:30 am
Logged: ₹2,000 lent to Rohan · IDFC First → Rohan · today 10:30 am (a transfer, not spending)
Logged: $100 → ₹8,960 Upwork withdrawal · Upwork → HDFC Bank · today 10:30 am
Logged: +₹899 refund · tshirt · Shopping › Clothes · HDFC Bank · today (takes it off Shopping; not income)
Logged: −₹12,000 laptop repair · Life › Repairs · IDFC First · today 10:30 am (HDFC has ₹4,138 free, so IDFC as your rule says; flagged to check)
Corrected: −₹39 brownie · Food › Sweets · HDFC Bank · yesterday 2:06 am (was ₹93)
Deleted: −₹450 auto to station · Commute › Auto · Cash · yesterday 11:05 pm
Added a repeat: −₹119 Spotify · Subscriptions › Music · HDFC Bank · every month, first on 5 Jan
```

Keep it to that. Add a sentence only for something they need to know or decide: what you
assumed, a possible duplicate, a large one-off, an account you know would go below zero.

For the first write to any tab in a conversation, read your row back before you reply (find it
by its `id`, not by position: the app may append at the same moment) and check that dates and times came back as
the same text you wrote, amounts as numbers, and TRUE or FALSE as booleans. If Sheets changed
something, tell the owner; do not carry on writing.

Several entries in one message: build all the rows and append them in one call.

## Correcting and deleting

The ledger keeps every version of an entry. To see what is really there, group rows by `id`,
keep the one with the latest `updated_at` in each group, and ignore the group if that row has
`deleted` TRUE. Match what the owner describes against those, in the recent rows you already
have; if it is not there, read further back. Then append:

- **A correction:** the same `id`, every field as in its latest version except what changed,
  `updated_at` now, `source` `claude`. Clear `flag` if the correction settles what was flagged.
- **A deletion:** the latest version again with `deleted` TRUE, `updated_at` now, `source`
  `claude`.

If two entries could be the one they mean, show both and ask which.

## Standing instructions (the `claude` tab)

The owner's rules for you live in the Sheet, not in this skill, so that they follow the owner
across chats and can be changed by telling you. Two columns: `rule` (plain words) and `since`
(`YYYY-MM-DD`). The app ignores this tab.

- Read it at the start. Follow it.
- When the owner tells you something that should hold from now on ("always put Uber under
  Commute › Cab", "HDFC is my default"), append a row in their words, naming accounts and
  categories as the app shows them. Say that you have noted it. If it changes how past entries
  would be filed, offer to refile them; do not do it unasked.
- If the tab does not exist and they give you such a rule, create it with the header row
  `rule`, `since`, then add the rule.
- Do not store amounts, balances or anything derived there. Rules only.

## Everything else

- **Changing Blip's set-up** (categories, the monthly budget, goals and limits, repeats, pots,
  trip bundles, subscriptions, a new account): read `references/tabs.md`.
- **Moving many entries at once** (a redesign of the categories, merging two of them): do not
  append hundreds of correction rows by hand, and do not re-parent a row in the `categories` tab
  while entries still carry the old parent. Write a refile file (its layout is at the end of
  `references/tabs.md`) and give it to the owner to import in Preferences: the app then moves
  the entries itself, on the ledger it already holds, and reports what it did.
- **Answering questions about their money** (a balance, budget left, spending on something,
  net worth): read `references/reading.md`. Every figure you give must come from a calculation
  over the rows, never from reading them by eye.
- **Reviewing their spending, or leaving notes for the app's Home screen**: read
  `references/notes.md`.

## Things not to do

- Do not write to the `status`, `seen`, `rates` or `schema` tabs: the app owns them. `status`
  in particular is a copy; changing it changes nothing, and the app overwrites it.
- Do not add the ledger rows for a repeat yourself; add or change the rule in `recurring` and the
  app adds the entries on the day.
- Do not "fix" a balance by inventing an expense. Use `set`.
- Do not ask for, or repeat, the address or password of the Sheet's script. You do not need
  them: you work through the Sheet itself.
