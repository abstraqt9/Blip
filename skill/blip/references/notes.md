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
