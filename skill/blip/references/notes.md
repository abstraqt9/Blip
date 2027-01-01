# Reviews, and notes for the app's Home screen

The app works out the routine things itself and shows them on its Home card: budget pace, a
sub-category running above usual, goals slipping, single large expenses. Your part is what fixed
checks cannot see: what matters in proportion, things that substitute for each other (less
coffee but more energy drinks), habits by time or day, signs that logging has gone slack.

The `notes` tab carries messages both ways.

Columns: `id`, `created`, `from`, `tone`, `tag`, `title`, `body`, `facts`, `q`, `expires`, `seen`.

## Requests from the owner

Rows with `from` = `app` and `seen` blank are questions an earlier version of the app left
here ("Look again", or a question in `title`). The app no longer writes them: the owner now
opens a chat and asks directly. If any are still open at the start of a review, answer them and
write today's date in their `seen` cell.

## Writing what you found

Append a row for each finding worth their attention:

- `id`: 8 random lower-case letters and digits. `created`: today. `from`: `claude`.
- `tone`: `warn`, `good` or `note`.
- `tag`: one or two words for the kind of note (Pattern, Subscriptions, Data quality).
- `title`: the finding in one short sentence with its main number.
- `body`: two or three sentences: the evidence, what it is compared with, and what could explain
  it away.
- `facts`: up to three figures as `Label: value | Label: value`.
- `q`: optional: a search word that brings up the expenses concerned in the app's Activity.
- `expires`: optional `YYYY-MM-DD` after which the note hides itself. Use it for anything tied to
  this month.
- `seen`: leave blank. The app fills it when the owner presses "Got it".

The app shows these on Home marked "From Claude".

## Goals whose rule nobody has checked

A goal the owner types into the app gets the app's first reading of the sentence: a category
name it recognised, or one word. That is often too narrow ("coffee" misses "cappuccino"). Such a
goal has a blank `tuned` cell. `tools/review.js` lists them under `goalsToSharpen`, each with its
row number in the `goals` tab, what its rule counted over 90 days and what it left uncounted in
the same sub-categories. (The list is empty when the `goals` tab was fetched without its
`tuned` column, N.)

Do this only where your instructions for the run let you write to the `goals` tab. If they
limit you to other tabs, leave the goals alone and name them in your summary instead.

For each, work out the rule the owner meant, as "Setting the rule well" in `references/tabs.md`
describes, and try it with `node tools/review.js <file> --rule '<json>'` until it counts what
belongs and nothing else. Then update that row's rule cells (`category`, `subcategory`, `word`,
`class`, `match`) and write today's date in `tuned`. If the first reading was already right,
write only `tuned`. Never change the goal's `text`, `kind`, `period`, `limit` or `days`.

Tell the owner with one note (tag `Goal`, tone `note`) only when the rule changed: what the goal
counts now, what that adds, and the total so far this period by the new rule. A goal that was
only confirmed needs no note.

On a weekly run, also look at `goals`: each carries its rule and what it counted. If entries
that plainly belong are sitting outside a rule (a new name for the same thing), widen the rule
the same way and say so in a note.

## Subscription payments nobody has linked

`tools/review.js` prints `subscriptions` in every mode (null when the ledger was fetched without
its `sub` column, U, or without the `subs` tab): `toLink`, recent payments that look like a
subscription but name none, each with `looksLike` when its note plainly names a known one;
`known`, every subscription with its cycle, whether it is running and until when; and
`renewalsWithin14Days`, yearly or quarterly plans about to run out.

Do this only where your instructions for the run let you write to the `subs` tab and append to
the ledger. Otherwise name the payments in your summary.

For each payment in `toLink`, decide as "Is it a subscription?" in SKILL.md describes:

- It pays for a known subscription → append the entry's latest version again with only `sub`,
  `updated_at` and `source` changed.
- It is a new subscription → add its row to `subs` (name, `cycle`, picture: see
  `references/tabs.md`), then link the payment the same way.
- It is not a subscription → append it again with `sub` set to `-`, so it is not listed again.
- You cannot tell what it is ("app subscription") → leave it, and ask in one note what it was.

A new subscription is worth one short note (tag `Subscription`): its name, what it adds a
month, and the cycle if you guessed it. A payment linked to a known one needs no note. A plan in
`renewalsWithin14Days` is worth a note once: its name, the day it runs out and what the last
payment was, so the owner can decide before it renews.

## The standard to hold

- Every figure comes from a calculation over the rows (see `references/reading.md`), never from
  reading them by eye or estimating.
- Say what a figure is compared with, and name the dull explanation if there is one: fewer
  entries may mean less logging, not less spending.
- Leave out rows whose time is `00:00` when the claim is about time of day.
- Do not repeat what the app already works out, or what the owner has dismissed: read the
  `seen` tab first.
- Writing nothing is a valid result. A card that cries wolf gets ignored; do not fill it to look
  useful. Two good notes beat six thin ones.
- When many candidates are tested (every sub-category, every weekday), some will look unusual by
  chance. Hold a finding to a higher bar the more things you looked at.
