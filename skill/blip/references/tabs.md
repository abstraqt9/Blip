# Changing Blip's set-up

Everything except the ledger is an ordinary table: one row per thing, edited in place. A row is
never removed; it is retired with `archived` TRUE. An `id` is never changed or reused, because
ledger rows point at it.

Before writing to one of these tabs, read its header row and build the row by column name. If a
header has a column this page does not mention, read that tab's lines in `schema!A:D` and trust
them over this page.

Every `id` you make starts with a letter (see SKILL.md). After your first write to a tab in a
conversation, read the row back by its `id` and check it arrived as you wrote it.

**To add:** append a row. **To change:** find the row (read the tab; it is small), then update
that one cell or row. Do not rewrite the whole tab: a phone that has not synced yet may hold
newer rows than you have just read.

After a change, tell the owner it shows in the app at its next sync.

## Contents

- [accounts](#accounts) · [categories](#categories) · [budgets](#budgets) · [goals and limits](#goals-and-limits)
- [recurring (repeats)](#recurring-repeats) · [pots](#pots) · [bundles (trips)](#bundles-trips) · [subs (subscriptions)](#subs-subscriptions)
- [tabs you only read](#tabs-you-only-read)

## accounts

Columns: `id`, `name`, `kind`, `currency`, `opening`, `archived`, `icon`, `sort`.

- `id`: lower-case with hyphens, from the name (`hdfc-bank`). Never changes.
- `kind`: `bank`, `cash`, `wallet`, `investment`, or for a person `receivable` (they owe the
  owner) or `payable` (the owner owes them).
- `currency`: `INR` or `USD`.
- `opening`: the balance before the first ledger entry. For a new account, what it holds now.
  For a person, 0.
- `icon`: if the other rows hold words there (`hdfc`, `cash`), those name the app's own pictures:
  leave them as they are, and leave a new row's icon blank for the owner to pick in the app.
  If the other rows hold emoji, give the new row one. `sort`: leave blank.

To correct a balance later, do not change `opening`: append a ledger row of type `set`.
A new dollar account needs a rate in `rates`; the app fetches one itself once the account exists.

## categories

Columns: `id`, `name`, `parent`, `type`, `color`, `icon`, `class`, `archived`, `budget`.

- A top-level category has `parent` blank. A sub-category has its parent's `id` there.
- `id`: lower-case with hyphens, unique within its parent (`food`, `eating-out`).
- `type`: `expense` or `income` (a sub-category takes its parent's).
- `color`: a hex colour for top-level categories (`#FF9153`); blank for sub-categories.
- `icon`: if the other rows hold words there (`food`, `groceries`), those name the app's own
  pictures: never change or "fix" them, and leave a new row's icon blank for the owner to pick
  in the app (or reuse the name on the most similar row if they ask). If the other rows hold
  emoji, give the new row one.
- `class`: `need`, `want` or blank. The default for spending here; a sub-category left blank
  follows its parent. One expense can override it in its own `class`.
- `budget`: `out` or blank. `out` leaves this category's spending out of the monthly budget
  (for fees and other things that are not part of an ordinary month).

Renaming is safe (`name` only). To stop using a category, set `archived` TRUE: its history still
counts.

## budgets

Columns: `category`, `amount`. One row only: `category` is `*`, `amount` is rupees for the whole
month. Change the amount in place; 0 means no budget.

A limit on one kind of spending is **not** written here. It is a goal (below). If you find a row
here with a category id and an amount, leave it: the app turns it into a goal itself.

What the monthly budget counts: all spending and refunds, except an entry marked `budget` = `out`,
anything inside a bundle (unless that bundle's `budget` is `in`), and anything in a category
marked `out`. An entry marked `in` always counts.

## goals and limits

Columns: `id`, `text`, `kind`, `category`, `subcategory`, `word`, `period`, `limit`, `days`,
`created`, `archived`, `class`, `match`, `tuned`.

A goal is the owner's sentence plus a rule the app can check. Turning a loose wish into a rule
is the judgement you are here for. The app's own first reading of a sentence is crude (it knows
category names and one word); yours should be the rule the owner meant.

- `id`: 8 random lower-case letters and digits. `created`: today. `archived`: FALSE.
- `text`: the goal as they said it ("Spend less on coffee").
- `kind`:
  - `less`: spend less on something than usual (usual = the average of the last three months to
    the same day). `period`, `limit` blank.
  - `cap`: stay under `limit` rupees per `period` (`day`, `week` or `month`). For a daily cap,
    `days` = `weekdays` counts Monday to Friday only; it is met when 7 days in 10 stay under.
  - `earn`: income of at least `limit` in the month (`period` = `month`), after business costs.
    It has no scope: leave the rule columns blank.
- The rule, all optional. All blank means all spending.
  - `category`, `subcategory` (ids). A `subcategory` needs its `category` filled too, since
    sub-category ids are only unique inside their parent.
  - `word`: one or more words or short phrases separated by commas: `coffee, cappuccino, flat
    white`. Any one is enough. Each is looked for at the start of a word, in any case, in the
    entry's note, place and tags: `tea` finds "teas" and "Tea stall" but not "steak".
  - `class`: `need` or `want`: only expenses classed that way. Always applies.
  - `match`: blank means an entry must be in the category AND mention a word (where both are
    set). `any` means either is enough: everything in the category, plus anything elsewhere
    that mentions a word.
- `tuned`: the day (`YYYY-MM-DD`) you set or checked the rule. Blank means nobody has checked
  the app's first reading yet.

### Setting the rule well

The owner says "less than 200 a week on coffee". A rule of `word` = `coffee` misses the day they
write "cappuccino". Work the rule out from how they really write such entries:

1. Read the last three months of expenses that could belong: search notes, places and tags for
   the thing and its obvious other names, and look at what sits in the sub-categories those
   entries are filed under. With the repository at hand, `node tools/review.js <dump> --rule
   '{"word":"coffee, latte"}'` prints what a rule counts and what it leaves out beside it.
2. Choose the narrowest rule that catches all of it:
   - A sub-category, when it holds this thing and nothing else, and they file it there every
     time.
   - Words, when the thing sits in a broader sub-category ("Meals & coffee") or across several.
     List every name it goes by: what they have written so far, and the names they are likely
     to write next (for coffee: cappuccino, latte, espresso, americano, cold brew). A name
     they have never used costs nothing to include.
   - Both with `match` = `any`, when a sub-category holds most of it and strays turn up
     elsewhere ("Restaurant, plus anything mentioning zomato or swiggy").
   - Leave out words that pull in something else. "cafe" would count a sandwich at one; "tea"
     is not coffee unless they say their goal covers it.
3. Try the rule against the ledger before writing it. Every entry it counts should belong, and
   nothing that belongs should be left out. Where it is a judgement (a coffee bought for a
   friend and filed under People), pick one, and say so.
4. Write the row with `tuned` = today. Tell the owner in one or two lines what the goal counts
   and what it deliberately does not, and what it comes to so far this period.

When you log an entry that plainly belongs to a goal, make sure the goal's rule catches it:
word the note the way the rule expects, or add the new name to the goal's `word`.

To sharpen an existing goal, change only its rule cells (`category`, `subcategory`, `word`,
`class`, `match`) and `tuned`. Never its `text`, `kind`, `period`, `limit` or `days` unless the
owner asked.

"Keep food under 14,000 a month" is `cap`, `month`, `category` food. It shows on the app's
Budgets screen as a limit and on Home as a goal: one object, two places.

A monthly cap on all spending is the monthly budget itself: set that in `budgets` instead.

## recurring (repeats)

Columns: `id`, `type`, `amount`, `account`, `to_account`, `category`, `subcategory`, `note`,
`tags`, `every`, `step`, `start`, `until`, `check`, `archived`.

One row per thing that repeats (rent, a subscription, a salary). **The app adds the ledger row
on each day it falls due. You never add those rows.**

- `id`: 8 random lower-case letters and digits.
- `type`: `expense`, `income` or `transfer` (a transfer needs both accounts in one currency).
- `note`: its name ("Spotify"). Each added entry carries it.
- `every`: `week`, `month` or `year`. `step`: how many apart (month with 3 = quarterly). Usually 1.
- `start`: `YYYY-MM-DD`, the first day it falls due. Monthly repeats keep that day of the month.
  A `start` in the past makes the app add every missed one at once. So by default give the
  next day it falls due: if this month's day has already passed, that is next month. Say which
  date you chose, and if this month's payment is not in the ledger, offer to log it.
- `until`: optional last day. `check`: TRUE if the amount varies (a power bill), so each entry is
  added flagged for the owner to correct. `archived`: TRUE stops it.

If the owner says one month was different, correct that month's ledger row in the usual way.
To skip one, delete that ledger row; it will not come back.

## pots

Columns: `id`, `name`, `icon`, `account`, `saved`, `target`, `archived`.

Money set aside inside a real account for a purpose. Nothing moves and net worth does not change;
the app shows the account's free balance (balance minus its open pots). Putting money into a pot
is a change to `saved` in place, not a ledger entry.

`saved` may be below zero: more was taken from the pot than was put in ("I took 2,000 more than
the jar had"). Write it as a minus number. Such a pot sets nothing aside and frees nothing: the
free balance is the balance minus the pots that are above zero, so it is never more than the
account holds.

When you have to work out which account can afford something, compare with the free balance.

## bundles (trips)

Columns: `id`, `name`, `icon`, `from`, `to`, `archived`, `budget`.

A stretch of days with a name. Every expense dated inside it belongs to it without being marked.
When the owner says "I'm in Shangarh from the 20th to the 24th", append one row: `id` like
`shangarh-trip`, `name` as they would call it (`Shangarh`), `icon` one fitting emoji or blank,
dates `YYYY-MM-DD`. Do not tag the individual expenses. Tell them that what they spend on those
days will stay out of the monthly budget unless they want this one counted.

- `budget` blank: what is spent in the bundle is left out of the monthly budget, the owner's
  choice for trips. `in`: it counts like any other spending.
- One ledger row can overrule its dates with its own `bundle` column: a bundle `id` to put it in
  from outside the dates (a ticket booked a week early), or `-` to keep an everyday expense out.

## subs (subscriptions)

Columns: `id`, `name`, `icon`, `cycle`, `ended`, `archived`, `note`.

One row per thing the owner pays for again and again, or bought once for good: an app, a
streaming service, a phone plan, a gym. The row holds no amounts. Ledger rows name it in their
`sub` column (expense rows add, refunds take off; rows on the same day are one
payment), and the app reads everything from those: the price from the last payment, and whether
it is running from the last payment and the `cycle` (paid for a month on the 5th: covered until
the 5th of next month; ten days later with no new payment it reads as lapsed).

- `id`: lower-case, like `youtube-premium`. `name`: as the owner says it.
- `cycle`: how long one payment covers on the plan they are on now. `month`, `quarter`, `year`;
  `once` for something bought one time and kept (a lifetime unlock); blank for what is paid as
  needed with no fixed length (data top-ups). Take it from what they say ("1 year"), else from
  what you know of the service's plans and the amount. If it is a guess, say so in your reply
  and put "cycle is a guess" in `note`. When they change plan (monthly to yearly), change
  `cycle`: earlier payments still count toward what was paid.
- `ended`: the day they cancelled, `YYYY-MM-DD`, when they tell you. Leave it blank otherwise:
  a subscription that simply stops being paid lapses by itself.
- `note`: the plan, what it is for, a share that is a business cost. Short.
- `archived`: TRUE only for a row made by mistake. A subscription they stopped is not
  archived: the tab keeps past ones on purpose.
- `icon`: the subscription's picture.
  - An app or online service: the https address of its square icon. If you can fetch pages,
    ask the App Store (`https://itunes.apple.com/search?term=<name>&entity=software&country=in&limit=5`),
    check the result's name and seller are really that app, and use its `artworkUrl100` with
    `100x100bb` changed to `200x200bb`. Never make up such an address from memory.
  - Not an app at all (a gym, milk, a newspaper), no app icon found, or you cannot fetch: the name of one of the app's
    own pictures (`health`, `phone`, `media`, `subscriptions`, ...; the list is in `js/pack.js`
    of the app's repository, and in the `schema` tab's notes on icons).

A charge split between personal and work (logged as an `expense` row and a `cost` row) counts
here by its personal share only: write the subscription's `id` on the expense row and leave
`sub` blank on the cost row. The work share comes off income and is not part of what the owner
spends on subscriptions.

To put one away (something bought once, or a plan paid ahead that they no longer use), write
today's date in `ended`: it moves to the folded list of what is no longer paid for. Tell them
that this cancels nothing: a plan that renews by itself still has to be cancelled where it is
billed.

To link payments that are already in the ledger, append each entry's latest version again with
only `sub` (and `updated_at`, `source`) changed, as for any correction.

## Tabs you only read

- `rates`: rupees per dollar by day, fetched by the app. The latest row values dollar balances;
  a dollar expense uses the rate in force on its day.
- `status`: the app's copy of the headline figures (balances, net worth, this month, the
  budget). See `references/reading.md`. Never write to it.
- `seen`: notices the owner dismissed in the app. Read it before a review so you do not repeat
  what they have already acknowledged. Never write to it.
- `schema`: the column reference the app maintains. Never write to it.

## A refile file (moving many entries at once)

A JSON file the owner imports in Preferences ("Import a file") on a device that holds their
data. The app checks the whole file first and changes nothing if any part of it does not make
sense; otherwise it moves the entries (each as an ordinary correction row, so the earlier filing
stays in the Sheet), rewrites the `categories` tab and says what it did. Importing it twice
changes nothing the second time.

```json
{
  "blip_refile": 1,
  "categories": [
    { "id": "food", "parent": "", "name": "Food" },
    { "id": "groceries", "parent": "food", "was": "shopping", "class": "need" },
    { "id": "trips", "parent": "", "name": "Trips", "type": "expense", "color": "#6FD3F2", "icon": "🧳" },
    { "id": "shopping", "parent": "", "archived": true }
  ],
  "entries": [["9784494d", "food", "eating-out", "food", "restaurant", ""]],
  "pairs": [["commute", "train", "commute", "intercity"]],
  "drop": []
}
```

- `categories`: the rows to set, in the order they should be listed. Give `id` and `parent`
  (blank for a top-level category) and only the columns that change; a new row needs `name` and
  `type` as well. `was` is the parent a sub-category is leaving: it keeps its icon, every entry
  filed under the old pair follows it, and the old row comes off the list.
- `entries`: one entry each, as `[id, category now, sub-category now, new category, new
  sub-category, flag]`. An entry that is no longer filed where the file says (the owner edited
  it since) is left alone. A `flag` puts the entry under "To check"; use it for the moves that
  were a judgement.
- `pairs`: `[category, sub-category, new category, new sub-category]`. Whatever is still filed
  under the first moves to the second, including entries logged after the file was written,
  repeats, and goals that name that sub-category. Use it only where every entry belongs in the
  same new place.
- `drop`: `[parent, id]` rows to remove. A row something is still filed under is hidden instead.

Entry ids and category ids only: the file carries no amounts or notes.
