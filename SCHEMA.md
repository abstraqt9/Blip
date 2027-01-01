# Sheet schema

The contract between the app and anything else that writes the data (Claude in
chat, you by hand). One Google Sheet, one tab per table below, header row = the
column names exactly as written. The app's local store mirrors these tables.

The app reaches the Sheet through a script bound to it (`script/Code.gs`),
not through Google sign-in. Claude reaches it through the Sheets connector.

A last tab, `schema`, repeats this column reference inside the Sheet so that
anyone writing to it (Claude in a chat, with no access to this repository) can
read the format first. The app ignores that tab.

## `ledger` — every money movement (append-only)

Never edit or delete a row. To change a transaction, append a new row with the
same `id` and a later `updated_at`; to delete it, append one with `deleted` =
TRUE. For each `id`, the row with the latest `updated_at` is the truth (if two
are equal, the lower one in the tab).

| Column | Type | Meaning |
|---|---|---|
| `id` | text | Unique per transaction, chosen by whoever writes the row (8 random letters/digits). |
| `ts` | `YYYY-MM-DDTHH:MM` | When it happened, local time. If the time of day is not known, write `00:00`: exactly midnight means "time unknown" and is left out when the app looks for time-of-day habits. |
| `type` | `expense` \| `income` \| `transfer` \| `refund` \| `cost` \| `set` | See "How each type moves money". |
| `amount` | number > 0 | Always positive, in `currency`. Direction comes from `type`. |
| `currency` | `INR` \| `USD` | Currency of `account`. |
| `account` | account id | Expense and cost: paid from. Income and refund: received into. Transfer: sent from. |
| `to_account` | account id or blank | Transfer only: received into. |
| `to_amount` | number or blank | Transfer between currencies only: what arrived, in the receiving account's currency. |
| `category` | category id or blank | Expense, income, refund and cost only. Top-level category. For a refund, the category of the expense it reverses. For a cost, an income category. |
| `subcategory` | category id or blank | Optional child of `category`. |
| `note` | text | Free text. |
| `tags` | text | Comma-separated, lower-case, no `#`. |
| `source` | `app` \| `claude` \| `import` \| `repeat` \| `sample` | Who wrote the row. `repeat`: added by the app from the `recurring` tab. |
| `updated_at` | `YYYY-MM-DDTHH:MM:SS` | When this row was written, local time. Decides which row for an `id` wins. |
| `deleted` | TRUE \| FALSE | TRUE marks the transaction as removed. |
| `place` | text or blank | Where the money was spent (shop, cafe, site). Filled only when the owner said where; never guessed. |
| `flag` | text or blank | Why the row needs the owner to look at it, in a few words ("guessed category"). Blank means nothing to check. |
| `class` | `need` \| `want` \| blank | Blank follows the category's default. Fill it only to overrule the default for this one expense. |
| `bundle` | bundle id \| `-` \| blank | Blank: the entry belongs to whichever bundle covers its date. An id: it belongs to that bundle whatever its date. `-`: it belongs to none. |
| `budget` | `out` \| `in` \| blank | Whether an expense counts toward the monthly budget. Blank follows its bundle if it is in one, else its category (most count). `out`: leave this one out, for a one-off such as an exam fee or a laptop. `in`: count it although its category is left out. |
| `sub` | subscription id \| `-` \| blank | The subscription this payment is for: an `id` from the `subs` tab. Blank: none, or nobody has looked yet. `-`: looked at, and it is not a subscription. On expense and refund rows only: a business cost is not counted toward a subscription. |

### How each type moves money

| `type` | `account` | `to_account` | Net worth |
|---|---|---|---|
| `expense` | − amount | — | falls |
| `income` | + amount | — | rises |
| `transfer` | − amount | + `to_amount` (or amount) | unchanged, apart from the exchange rate |
| `refund` | + amount | — | rises |
| `cost` | − amount | — | falls |
| `set` | becomes amount | — | changes by the difference |

A `set` row says: at this moment the balance of `account` is `amount` (which
may be zero or negative). Entries dated after it add to or subtract from that
figure; balances before it are untouched. Within the same minute, a `set` is
applied after the other entries. Use it when the real balance is known (a bank
statement, the market value of an investment) instead of inventing income or
spending to make the numbers agree. It is never counted as either.

A refund is money coming back for an earlier expense. It lowers spending in
its `category` for the month it arrives in and is never counted as income, so
category totals and the savings rate stay honest. Day-by-day charts and
expense counts leave refunds out.

A cost is the mirror of a refund: money paid out in order to earn (a tool a
freelancer pays for). It is filed under an income category, lowers income
there for the month it is paid in, and is never counted as spending, so it
touches neither the budget nor any spending total. Income is therefore what
was earned less what earning it cost; the app shows the two halves beside the
figure. Money a client pays back exactly is not a cost: that is lending
(a transfer to a person). Something bought for oneself is an expense.

### Rows written with an assumption

When a writer other than the owner (Claude in chat) had to assume something,
such as the category or the account, it still writes the row and puts the
reason in `flag`. The app lists flagged rows for review. Confirming one in the
app appends the same row with `flag` blank; editing one does the same with the
corrections.

Lending and borrowing are transfers to or from a person, and a person is an
account (`kind` = `receivable` or `payable`):

| Event | `account` → `to_account` |
|---|---|
| I lent | my account → person (receivable) |
| They repaid | person (receivable) → my account |
| I borrowed | person (payable) → my account |
| I repaid | my account → person (payable) |

The other tabs are ordinary tables: one row per thing, edited in place.
Rows are added, never removed, and an `id` is never changed or reused.

## `accounts`

| Column | Meaning |
|---|---|
| `id` | Stable lower-case id used in `ledger` (`main-savings`). |
| `name` | Display name. Safe to rename. |
| `kind` | `bank`, `cash`, `wallet`, `investment`, `receivable` (owes me), `payable` (I owe). |
| `currency` | `INR` or `USD`. |
| `opening` | Balance before the first ledger row. |
| `archived` | TRUE hides it; history stays. |
| `icon` | Picture shown beside the account: a single emoji, the name of one of the app's pictures (such as `hdfc`; see below), or blank. |
| `sort` | Where the account sits in lists: lower numbers first. Blank accounts follow the numbered ones, in row order. |

Balance = `opening` + everything the ledger moved in − everything it moved out.
Balances are never stored.

## `categories`

| Column | Meaning |
|---|---|
| `id` | Stable lower-case id (`food`, `eating-out`). Unique within its parent. |
| `name` | Display name. Safe to rename. |
| `parent` | Blank for a top-level category, else the parent's `id`. |
| `type` | `expense` or `income`. |
| `color` | Hex colour for top-level categories. |
| `icon` | Picture shown beside the category or sub-category: a single emoji, the name of one of the app's pictures (such as `groceries`), or blank. |
| `archived` | TRUE hides the category or sub-category from the lists you choose from. Past entries keep it and still count. |
| `class` | `need`, `want` or blank: the default for spending here. A sub-category left blank follows its parent. Expense categories only. |

| `budget` | `out` or blank. `out`: spending here is left out of the monthly budget. A sub-category left blank follows its parent. Expense categories only. |

An expense's class is its own `class` if set, else its sub-category's, else its
category's, else none.

Whether the monthly budget counts an expense is decided in this order: its own
`budget` (`out` or `in`) if set; else, if it is in a bundle, left out unless
that bundle's `budget` is `in`; else left out if its sub-category or category
is `out`; else it counts. Being left out changes nothing but the budget: the
expense still lowers its account and shows in every total, chart and goal. The
order of columns in the Sheet is `…, class, archived, budget`.

## `budgets`

| Column | Meaning |
|---|---|
| `category` | Always `*`: the whole month. |
| `amount` | Rupees per month. |

One row: the month's budget for all spending. A limit on one kind of spending
("food under ₹14,000 a month") is a goal: `kind` `cap`, `period` `month`, in
the `goals` tab, and nowhere else. A row here with a category `id` and an
amount (an older version of the app, or another writer) is turned into that
goal by the app, and the row's amount is set to 0.

## `rates`

| Column | Meaning |
|---|---|
| `date` | `YYYY-MM-DD` the rate applies from. |
| `usd_inr` | Rupees per dollar. |
| `source` | `auto`: fetched by the app. Blank: typed by the owner or written by someone else. |

Once the owner holds a dollar account, the app fetches a reference rate (the
European Central Bank's, through a public service) and records one row per
day, filling in days it was not opened. It only adds rows dated after the last
row, so a rate set by hand or imported is never overwritten; a row it fetched
earlier the same day is brought up to date.

This is a mid-market rate for valuing dollars. What a transfer between
currencies really fetched is that ledger row's `to_amount`; the rate it implies
is `to_amount / amount` (or the inverse), and the app shows the gap from the
day's reference rate as the cost of converting.

Dollar spending is converted at the rate in force on its date. Dollar balances
are valued at the latest rate.

## `goals`

A goal is a sentence in the owner's words plus a rule the app can check against
the ledger. The sentence is what is shown; the rule is what is scored.

| Column | Meaning |
|---|---|
| `id` | Unique id, 8 random lower-case letters and digits. |
| `text` | The goal as the owner said it, such as "Spend less on coffee". |
| `kind` | `less`: spend less on something than usual. `cap`: stay under a limit. `earn`: income of at least `limit` in the month. |
| `category` | Category `id` the goal covers. Blank, with the next two blank, means all spending. |
| `subcategory` | Narrows it to one sub-category. |
| `word` | Narrows it to expenses that mention a word. Several are separated by commas and any one is enough: `coffee, cappuccino, latte`. Each is looked for at the start of a word, in any case, in the note, the place and the tags: `tea` finds "teas" and "Tea stall" but not "steak". |
| `period` | `cap`: `day`, `week` or `month`. `earn`: always `month`. |
| `limit` | `cap` and `earn`: rupees per period. |
| `days` | Daily `cap` only: `weekdays` counts Monday to Friday; blank counts every day. |
| `created` | `YYYY-MM-DD` the goal was set. |
| `archived` | TRUE retires the goal. |
| `class` | `need` or `want`: narrows it to expenses classed that way (the expense's own mark, else its category's). Blank covers both. Combines with the three columns above: `category` food with `class` want is "wants within Food". |
| `match` | Blank: where a category and words are both set, an expense must be in the category AND mention a word. `any`: either is enough (all of the category, plus anything elsewhere that mentions a word). `class` always applies. |
| `tuned` | `YYYY-MM-DD` Claude last set or checked the rule against the ledger. Blank: the app's first reading of the sentence, not yet checked. |

How the app scores a goal (in `js/insights.js`):

- `less`: this month's spending in scope up to today, against the average of
  the previous three months up to the same day. On track at 10% or more below.
- `cap` per day: the share of days this month that stayed under the limit. Met
  at seven days in ten ("most days").
- `cap` per week or month: the running total against the limit.
- `earn`: income entries in the month against the limit. Called behind only
  after the 21st with under three quarters reached, since income is lumpy.

Turning a fuzzy sentence into a rule is the judgement step. The app makes a
first reading as the owner types and leaves `tuned` blank. Claude sets the
rule properly, from how the owner really writes such entries: in chat when
the goal is given there, and at the next scheduled review for a goal typed
into the app. Either way `tuned` gets the date.

One function decides what a goal counts (`goalCounts` in `js/store.js`), and
Activity filters by it when a goal is opened, so the entries listed are
exactly the ones added up.

## `pots`

A pot sets money aside inside a real account for a purpose. The money does not
move: it stays in the account and in net worth. The app shows it as set aside
and the rest of the account as free. Changing a pot is an edit to its row, not
a ledger entry, so pots have no history.

| Column | Meaning |
|---|---|
| `id` | Unique id, 8 random lower-case letters and digits. |
| `name` | What the money is for (Guitar). |
| `icon` | A picture's name (see "Pictures for icons"), a single emoji, or blank. |
| `account` | The account `id` that holds the money. |
| `saved` | How much is set aside now, in the account's currency. |
| `target` | Optional: how much the pot is meant to reach. |
| `archived` | TRUE closes the pot and frees its money. |

`saved` may be below zero: more was taken from the pot than was put in. A pot
below zero sets nothing aside and frees nothing.

Free balance of an account = its balance minus the `saved` of its open pots
that are above zero.
When a writer has to guess which account paid for something, it compares the
amount with the free balance, not the full one.

## `bundles`

A bundle is a stretch of days with a name: a trip, an event. Every expense
dated from `from` to `to` belongs to it without being labelled. One ledger row
can overrule that in its `bundle` column. If two bundles overlap, the shorter
one wins. A bundle is not a tag: it has dates and it ends.

| Column | Meaning |
|---|---|
| `id` | Stable lower-case id (`goa-trip`). |
| `name` | What it is called. |
| `icon` | A picture's name (see "Pictures for icons"), a single emoji, or blank. |
| `from` | First day, `YYYY-MM-DD`. |
| `to` | Last day, on or after `from`. |
| `archived` | TRUE removes the bundle; its entries go back to being ordinary spending. |
| `budget` | `in` or blank. Blank: what is spent in the bundle is left out of the monthly budget (the owner's choice for trips). `in`: it counts. |

When the owner says in chat "I'm in Shangarh from the 20th to the 24th", add
one row here. Do not tag or mark the individual expenses.

## `subs`

A subscription is something paid for again and again (an app, a streaming
service, a phone plan, a membership), or bought once for good. A row holds no
amounts. What a subscription costs comes from the ledger rows that name it in
their `sub` column: expense rows add, refund rows take off, and rows
on the same day are one payment.

| Column | Meaning |
|---|---|
| `id` | Stable lower-case id (`youtube-premium`). |
| `name` | What it is called. |
| `icon` | A picture's name (see "Pictures for icons"), the https address of a square image (an app's icon), or blank. |
| `cycle` | How long one payment covers: `month`, `quarter`, `year`; `once` for something bought one time and kept; blank for what is paid as needed. |
| `ended` | `YYYY-MM-DD`, the day it was cancelled, or blank. |
| `archived` | TRUE removes it from the app; its payments stay ordinary spending. |
| `note` | Free text: the plan, what it is for. |

How the app reads it. The last payment and the cycle say whether it runs: paid
for a month on the 5th, covered until the 5th of next month. Past that date it
shows "Renewed?" for a while (10 days for a month, 15 for a quarter, 30 for a
year), then counts as lapsed. Paid as needed: running while a payment is under
45 days old. What it costs a month while it runs is the last payment over the
months it covers (a year's price over twelve); for what is paid as needed, the
last 90 days over three. That monthly rate is a different thing from what was
paid: the tab shows both, since a yearly plan is one large payment and a small
monthly cost.

## `recurring`

Entries that repeat: rent, a subscription, a salary, a standing transfer. One
row per repeat. The app turns each into ledger rows: when it starts, when it
comes back into view and after every sync, it adds the row for each day a
repeat has fallen due, up to today.

| Column | Meaning |
|---|---|
| `id` | Unique id, 8 random lower-case letters and digits. |
| `type` | `expense`, `income` or `transfer`. |
| `amount` | Above zero, in the currency of `account`. |
| `account` | Expense: paid from. Income: received into. Transfer: sent from. |
| `to_account` | Transfer only: received into. Same currency as `account`. |
| `category`, `subcategory` | Expense and income. |
| `note` | The note each added row carries; also the repeat's name in the app. |
| `tags` | Comma-separated tags for each added row. |
| `every` | `week`, `month` or `year`. |
| `step` | Whole number, 1 or more: how many of those apart. Month with 3 is quarterly. |
| `start` | `YYYY-MM-DD`, the first day it falls due. Later days are counted from it; monthly keeps this day of the month (the 31st becomes the last day of a shorter month). |
| `until` | Optional last day it may fall due. |
| `check` | TRUE when the amount varies: each added row is flagged for checking. |
| `archived` | TRUE stops the repeat. Rows already added stay. |

How the added rows are made, and why:

- The row's `id` is `<repeat id>-<YYMMDD>` and its `updated_at` is that day at
  `00:00:00`. Both follow from the repeat and the day alone, so two devices
  that add the same one write the same row and it counts once.
- Anything done to the row later (an edit, a delete) has a later `updated_at`
  and wins. A deleted one is still in the ledger, so it is never added again:
  deleting is how the owner skips one.
- `ts` is the day at `00:00`, meaning the time of day is not known.
- An entry set to repeat when it is first saved takes that same `id`, so it
  is the repeat's first row and is not added again.
- Other writers add or change a repeat here and leave the ledger rows to the
  app. To record that one occurrence was different, edit that ledger row in
  the usual way (a new row with the same `id`).
- The app adds at most the latest 24 missing rows of a repeat at once, so a
  mistyped `start` cannot flood the ledger.

## `seen`

Notices on the app's Home card that the owner dismissed with "Got it". Kept in
the Sheet so that a notice dismissed on one device stays dismissed on the
others. The app writes these rows. Claude reads them to know what the owner
has already seen, and does not repeat those in a recap.

| Column | Meaning |
|---|---|
| `id` | The notice's id as the app builds it, such as `budget:pace:2026-12:3`. Not written by hand. |
| `at` | `YYYY-MM-DDTHH:MM:SS`, when the row last changed. |
| `undone` | TRUE after the owner chose "Show cleared notes": the notice shows again. The row stays so the other devices learn of it. |

Unlike the other tables, the two sides are always joined: for each `id` the
row with the later `at` wins, whichever device wrote it. Rows older than about
four months are dropped, since their notices can no longer appear. The notices
themselves are not stored anywhere: every device works them out from the
ledger, and so arrives at the same ones.

## `status`

A copy of the headline figures, written by the app after each sync so that
someone reading the Sheet (Claude in chat) does not have to add up the whole
ledger to know a balance. **It is not a record.** Every figure in the app is
still worked out from the ledger, and the app never reads this tab back; it
only overwrites it when a figure has changed. Do not write to it.

| Column | Meaning |
|---|---|
| `key` | What the row is (below). |
| `value` | The figure, or blank where the row carries text. |
| `text` | What it is in words; for `ledger_as_of` and `month`, the value itself. |

Rows: `ledger_as_of` (the latest `updated_at` in the ledger when written),
`ledger_rows` (how many rows below the ledger's header the figures cover),
`balance:<account id>` for every account (people included), `free:<account
id>` where an account has pots, `net_worth` (rupees), `rate`, `month`,
`month:spent`, `month:counted` (what the monthly budget counts),
`month:outside`, `month:income`, `budget`, `budget:left`, `to_check`.

It is as fresh as the last sync. A reader compares `ledger_rows` with the
ledger's present length and accounts for later rows itself. Nothing in it
depends on which device wrote it or when, so two devices with the same data
write identical rows.

## `notes`

Messages between Claude and the owner. Claude writes what it found by reading
the whole ledger (`from` = `claude`); the app shows those in the top card on
Home, marked "From Claude". Rows with `from` = `app` are questions an earlier
version of the app left for Claude; the app no longer writes them (its "Talk to
Claude" opens the owner's Claude project instead), but any still open should be
answered. Each side marks the other side's rows as seen and changes nothing
else in them.

| Column | Meaning |
|---|---|
| `id` | Unique id, 8 random lower-case letters and digits. |
| `created` | `YYYY-MM-DD` the row was written. |
| `from` | `claude`: an observation for the owner. `app`: a request from the owner. |
| `tone` | `warn`, `good` or `note`. |
| `tag` | One or two words for the kind of note (Pattern, Subscriptions, Data quality). |
| `title` | The finding in one short sentence with its main number. For a request: the question, or "Look again". |
| `body` | Two or three sentences: the evidence, what it is compared with, and what could explain it away. |
| `facts` | Up to three figures as `Label: value \| Label: value`. |
| `q` | Optional search word that brings up the expenses concerned. |
| `expires` | Optional `YYYY-MM-DD` after which the note is hidden. |
| `seen` | `from` = `claude`: the day the owner pressed "Got it" (written by the app). `from` = `app`: the day Claude dealt with the request (written by Claude). |

Rules for Claude when writing a note:

- Every figure comes from a calculation over the ledger rows, never from
  reading them by eye or estimating.
- Say what the figure is compared with, and name the dull explanation if there
  is one (fewer entries may mean less logging, not less spending).
- Leave out rows whose time is `00:00` when the claim is about time of day.
- Writing nothing is a valid result. Do not fill the card to look useful.
- Do not repeat what the app already works out (budget pace, a sub-category
  above usual, goals): add what fixed checks cannot see.

## Refile files

Not a tab: a file the owner imports in Preferences to move many entries at once, for a redesign
of the categories agreed in chat. The app applies it to the ledger it holds (`refile` in
`store.js`): each moved entry is an ordinary correction row, and the `categories` tab is
rewritten. The layout is described for assistants in `skill/blip/references/tabs.md` ("A refile
file"). It is the one way a row leaves the `categories` tab: a sub-category given a new parent
is listed once, under the new one, once nothing is filed under the old pair.

## Pictures for icons

The `icon` of an account or a category is either an emoji or the name of a picture that ships
with the app: lower-case letters, digits and hyphens, such as `food` or `private-ride`. The
names are listed in `js/pack.js` and the pictures are `icons/pack/<name>.webp`. A name the app
has no picture for is shown as no icon. Pots and bundles take a picture's name too; with none,
a pot shows `jar` and a bundle `trips` when the set has them. The app's choosers offer pictures
only; an emoji already in the Sheet is still drawn. Three names are used by the app itself when
the set has them: `transfer`, `balance` (a balance set by hand) and `lending`.
