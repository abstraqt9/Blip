# Blip

A personal finance tracker: expenses, income, transfers, lending and borrowing,
budgets and net worth across rupee (INR) and dollar (USD) accounts. It replaces
the owner's use of the MoneyThings app.

## Status

Prototype, live at https://abstraqt9.github.io/Blip/. It opens on sample data
kept in the browser. Importing a file or connecting the owner's Sheet
(Preferences) switches the device to real data. Sync is tested only against a
stand-in for the Sheet's script (`tests/sync.js`); the owner's first real
connection is the first real test of `script/Code.gs`. The UI has had one density-and-motion pass at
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
  stored. The one thing that looks like an exception is not: the `status` tab
  is a copy of the headline figures that the app writes after each sync for
  readers of the Sheet (the owner agreed to it so that chat need not add up
  thousands of rows to know a balance). The app never reads it back, so it
  cannot drift into being the record. Keep it that way, and keep it free of
  anything that depends on the device or the moment (`statusRows` in
  `store.js`), or two devices will rewrite it at each other for ever.
- **Local-first:** the app reads from its local store and syncs in the
  background, so no tap waits on the network.
- **Lending is a transfer** to or from a person, and a person is an account
  (`kind` receivable or payable). It never counts as spending. On Lent and borrowed,
  settled and closed loans are hidden behind "Show N settled" at the foot
  (the owner asked); open ones are always shown.
- **Look:** dark graphite, one lime accent, Space Grotesk for numbers and
  headings, Inter for text. The owner approved this direction.
- **Amounts are coloured by which way the money went** (the owner asked):
  spent is a rose red (`--out`), received is the accent green, moved
  (transfers, lending) is grey. `--out` is deliberately not the orange of
  `--warn`: red on every expense must not be mistaken for a warning, and a
  warning must still stand out in a list full of expenses. Keep the two
  apart in both themes.
- **Activity covers a month, a year or all time** (a switch in its summary
  card). The owner agreed that sorting by amount only earns its keep over a
  long span. Totals, the bars (days of a month, or months of a longer
  range) and the breakdown beside the list all follow the range. A long
  list is drawn two hundred entries at a time. Jumps into Activity from
  other screens go back to the month view.
- **Rows carry small marks** between their text and their amount: refund,
  need (a shield) or want (a diamond), left out of the monthly budget. No
  mark for the ordinary case (inside the budget). The owner first asked for
  marks for place, bundle and tag too, then dropped them: a mark is only
  for what the row does not already say in words. Place, bundle and tags
  are written in the grey line (a tag only if the note does not already
  show it). `MARKS` and `marksOf` in `components.js`; the legend is at the
  foot of Activity's filter sheet.
- **Home, below the top cards:** Highlights first (four figures, few
  enough for one row in a medium window; the owner asked for one row), then
  Accounts as four broad groups in rupees (bank, cash, wallets,
  investments), each linking to Wallet where the accounts themselves are.
  The budget card lists the month's largest counted entries when there are
  no limits to show, so it is not left half empty beside Today.
- **Activity has a Reset** above the list, shown only when something differs
  from how it opens: it returns to this month, newest first, every kind of
  entry, no filter and no search.
- **Activity can be sorted** by date (grouped into days) or by amount (one
  flat list, each row carrying its date; a balance set by hand is left out
  of a ranking by amount). The choice sits above the list. Its last option,
  "Recently added", is for reviewing what chat logged: it orders entries by
  when they first arrived (`addedAt` in `store.js`: the earliest version of
  an id, so an edit or a refile does not make an entry new), looks across
  every date whatever the range, groups them by the day they were added and
  says who wrote each. The owner asked for it tucked away, as a rare view.
- **Keys** (the owner asked): N starts a new entry and 1 to 7 open the
  sections in sidebar order. They are ignored while typing in a field or on
  the amount keypad, while a sheet or a list is open, and with Cmd, Ctrl or
  Alt held. If the sidebar's order changes, the numbers follow it.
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
- **Cards are as tall as their content, and columns end together.** The
  owner first flagged every card that ended short of its neighbour, then
  rejected the fix of stretching cards to fill ("oddly huge" with few
  categories). The rule now: never stretch a card or a chart to square off
  a row. Where a screen has several cards of different heights, `Stack` in
  `views.js` (with `useCols`) measures them and shares them between columns
  so the columns end near each other (Home's lower half, Insights >
  Spending). Check new cards at 1100px, 1280px and 1500px wide.
  Rows of small tiles (`Tiles` in `views.js`) follow the owner's rule: stay
  on one row while every tile's text fits uncut; otherwise take another row
  and share the tiles evenly. Each tile is as narrow as its text, and a row's
  tiles share the leftover space, so none is stretched to fill a row alone.
- **A chosen option is shown in one of two ways** (the owner's rule, from
  mockups): where the options sit in a track of their own (a form in a
  sheet), the chosen one is a filled pill; where they sit straight on a
  card and switch what the card shows (Month / Year / All time, the net
  worth chart's series and range), it is underlined with a short lime bar
  (`tabs` on `Seg`). A grey pill there looked like the month navigator
  under it. The large dark tabs at the top of a screen are unchanged.
- **Preferences is ordered by how often a thing is needed** (the owner
  asked: they rarely press Sync now or Open the Sheet). A one-line status
  with Sync now stays at the top, so a sync problem cannot hide. Under it,
  "Finish setting up" appears only while the Sheet or the Talk to Claude
  address is missing, and each part leaves once filled. Then three tabs:
  General (voice as a switch, exchange rate, the Claude address once set),
  Sheet (open it, link for another device, copy the script, unreadable
  rows, disconnect) and Data (import, CSV, reset or erase). All three
  panels stay in the page and the inactive ones are hidden, so a file can
  be imported and a message read whichever tab is showing.
- **An account's sheet opens on what one comes for:** the balance, its
  transactions, a correction, archiving. Name, icon and type are chosen
  once, so on an existing account they fold behind one row ("Edit"); a new
  account shows them all. Same reasoning as Preferences, at the owner's
  request.
- **No native controls.** Drop-downs are `Select` (its choices float over
  the page and must never resize what they sit in), short choices are `Seg`,
  the date and time are picked in `WhenPicker` (`txsheet.js`). The owner
  rejected the browser's own select and date pickers as off-style.
- **Sheets are drawn at the top of the page** (`Layer` in `components.js`),
  not inside the card that opened them. An element that has been animated
  with a transform boxes in anything "fixed" inside it, which once left the
  dimmed background covering only part of the screen. For the same reason
  entrance animations use `backwards`, never `both`.
- **The transaction sheet shows three fields** (category, account, note);
  when, place, need or want and refund sit under "More details".
- **A new entry can be typed as a sentence** (`js/quick.js`; the line at the
  top of the sheet). The owner asked for natural-language entry inside the
  app. The app cannot call Claude, so this is look-up on the device: the
  amount is the first number that is not a time or date, accounts and
  people are matched by name, and the category comes from how the owner
  filed that note before (then from category names). What it cannot tell it
  leaves empty and names in orange; it never guesses a category. The owner
  can name one outright with `/word` (`/sweet` is Sweets): matched loosely
  against category and sub-category names, kept out of the note, and it
  wins over history. A field
  the owner changes by hand is kept while they go on typing. Keep it
  honest: a wrong category silently filled is worse than an empty one.
- **Blip has a voice** (`js/voice.js`): one line on Home about how things
  stand and a remark after saving, each computed from the ledger, never
  canned praise. The owner asked for character; a switch in Preferences
  turns it to plain facts. Keep lines short, dry and true; no exclamation
  marks, no scolding.
- **Notices are arithmetic, done in the app.** The top card on Home ("Blip
  noticed") is worked out from the ledger on the device: instant, offline,
  the same every time, and each notice shows its numbers. A trend must have
  three or more expenses, a clear margin (the larger of ₹300 and 30%), and
  beat each of the previous three months to the same date; single large
  purchases are reported as one-offs, not trends. Keep new detectors that
  strict: a card that cries wolf gets ignored. Claude's part is judgement
  (turning a fuzzy goal into a rule, observations code cannot make), written
  into the Sheet from chat; an in-app button cannot call Claude.
- **With nothing to report there is no notice card.** The owner first asked
  for it to collapse, then for its two actions ("Show cleared notes", "Talk
  to Claude") to sit beside the mood line, to save space. On a three-column
  screen Today then moves into the cards below so no card is left alone in
  a row. On a phone the sync status sits beside the date for the same
  reason: text that asks nothing of the owner should not push net worth
  down the screen (a test keeps it in the top third).
- **Two kinds of notice share the card.** The app's own are instant
  arithmetic. Claude's come through the `notes` tab ("From Claude"): a pass
  over the whole ledger for what fixed checks cannot see (what matters in
  proportion, things that substitute for each other, data-quality doubts).
  The owner's view, borne out by a trial on their real data, is that this
  second kind is the more valuable; the first kind are its instruments.
  A scheduled task of the owner's writes them: one run a day, a light
  check of what arrived (flagging doubtful entries, at most two notes,
  usually none), a deeper look on Sundays and a month close on the 1st.
  The owner first wanted "deep insights" daily; a day adds about five
  entries, too few for a trend, so depth follows the calendar instead.
  Each run is a fresh cloud session that clones this repository and runs
  `tools/review.js`; its prompt lives in the scheduled task, not here.
  None of this flows until the Sheet is connected.
- **"Talk to Claude" is a link, not a request.** The card's foot (and the
  mood line when there is no card) used to offer "Ask Claude to look
  deeper", which left a row in the `notes` tab for Claude's next run.
  Nothing made that run happen, so the owner's first question sat
  unanswered. It is now a link to the owner's Claude project, pasted once
  per device in Preferences (`claudeLink` in `views.js`; only `https://`
  and `claude://` addresses are accepted). The address is the owner's and
  stays out of this repository. A link cannot carry the question into a
  Claude Code project: the owner tried `?q=` and `?prompt=` on the project
  address and neither pre-filled it.
- **A budget is the month's total; a limit on a category is a goal.** The
  owner asked whether budgets and goals overlap, and chose to merge: a
  category budget was the same object as a goal that caps that category for
  a month. The `budgets` tab now holds one row (`*`). Insights > Budgets
  shows the month's plan and, under it, the goals that cap a month ("Limits
  inside the month"), which are the same rows Home lists under Goals. Do not
  bring back a second place to store a category limit. Old category rows
  are folded into goals by `foldBudgets` in `store.js`.
- **The monthly budget steers ordinary spending, so one-offs can be left
  out of it.** The owner's case: an ₹18,000 exam registration made "left to
  spend" and the month-end projection meaningless. An expense has a `budget`
  column (`out`, `in` or blank) and a category can be `out` as a whole.
  The owner also chose that trips stay out: a bundle is left out unless it
  says `in`. `budgetRule` in `store.js` decides, in the order entry, then
  bundle, then category. Only budget figures use the counted
  part (`monthStats().budgeted`): left to spend, pace, projection, the pace
  chart, budget notices (including the category they name as the reason:
  that once came from all spending and blamed an excluded one-off), the voice. Everything else (spending totals, goals,
  net worth, trends) counts all of it, and the left-out amount is always
  shown beside the budget so it cannot be used to hide spending. Do not let
  it leak into other totals.
- **Budgets shows the entries behind its number:** the six largest (or
  latest) the budget counts that month, and a button that opens all of them
  in Activity under an "In budget" filter (the owner asked for a short
  list with a view-all). "In budget" and "Outside budget" are Activity
  filters that combine with the others. The owner then asked for the same
  entries by category, as Insights has: a third view adds them up by
  category, each opening to its sub-categories, and a sub-category row
  opens those entries in Activity. Activity filters by sub-category (a
  second chooser once a category is picked; it leaves with its category),
  and an open goal has "See the entries it counts", which opens
  Activity filtered by the goal itself.
- **The app does not zoom** (the owner asked: quick taps on the keypad were
  taken as a double tap, and a tap on a field zoomed in). The viewport
  forbids it, every element allows panning only (`touch-action`), fields
  are 16px under a finger (an iPhone zooms into smaller text on focus),
  and the iPhone's own pinch events are cancelled in `app.js`. This costs
  pinch-to-zoom as an accessibility aid; the owner is the only user and
  chose it. Not verified on an iPhone from here.
- **Activity is two panes from a medium window up** (940px with the
  sidebar, where each pane is still about a phone's width): the list on the
  left, and on the right what that list adds up to (totals, spending by day
  or month, a breakdown of the entries shown that follows the filters, and
  repeats coming up). The owner found the full-width list wasteful. The
  right pane stays in view while the list scrolls. Between 940px and 1180px
  the filter chips stay on one scrolling line: measured at the owner's
  window, wrapped chips cost all the height the two panes saved (6 entries
  in view either way; 8 with the chips on one line). Narrower than 940px it
  is one column with the two summary cards first.
- **Repeats** (the `recurring` tab; "Repeats" in the app, reached from
  Activity and from a new entry's "More details") are entries that add
  themselves. The app is the only writer of their ledger rows. A row's id
  and `updated_at` are fixed by the repeat and the day (`runRepeats` in
  `store.js`), which is what stops two devices adding it twice and lets a
  later edit or delete win; do not give those rows a random id or the
  current time. Deleting one is how the owner skips it.
- **Notification centre: not built, and not decided.** The owner asked
  whether one is still needed once repeats existed. Claude's advice was no:
  what it would hold already has a home (news in "Blip noticed" on Home,
  cleared with "Got it"; anything needing a decision under "To check";
  Activity as the log). The owner has not answered yet. Do not build one,
  and do not treat it as ruled out, until they do.
- **Goals** are a sentence plus a checkable rule (`goals` tab in `SCHEMA.md`).
  A rule's scope is a category, a sub-category, words, and (the owner
  asked: "keep food wants under 3,000") need or want, in any mix.
  The sentence is optional when the owner sets the rule directly: the app
  words it (`goalText` in `insights.js`).
  "Got it" on a notice is shared between the owner's devices through the
  `seen` tab (they asked for it once the phone was connected). The notices
  are not stored: each device computes them from the ledger and gets the
  same ids, so only the dismissals travel. They are joined, never
  overwritten: for each id the later change wins (`mergeSeen` in
  `store.js`). The voice switch and Activity's filters stay per device.
- **A goal's rule is set by Claude, not by the app's guess** (the owner:
  "goals should be smart with whatever prompt I give"). Their coffee goal
  had been read as the one word "coffee", so a cappuccino would not count.
  The words are now a list matched in the note, place and tags, and a rule
  can be a category or words (`match` any). The app's reading of a typed
  sentence is only a first draft, marked by a blank `tuned`; the scheduled
  review lists such goals (`goalsToSharpen` in `tools/review.js`), works
  out the rule from how the owner really writes those entries, tries it
  (`--rule`), and writes it back with the date. In chat the skill does the
  same at once. Do not grow `guessGoal` into a synonym engine: the app
  cannot know that a flat white is a coffee, and Claude can.
- **One function says what a goal counts** (`goalCounts` in `store.js`),
  and Activity filters by it (`filters.goal`). The goal's link first
  translated the rule into Activity's ordinary filters, which was only
  roughly the same list (search matched more than the note; a weekly goal
  opened the month). The owner called that a big gap. Never rebuild a
  goal's list from other filters.
- **Activity can cover any dates** (the owner asked, for weekly goals).
  They are chosen from the filter sheet, not from a tab: it was first a
  fourth tab beside Month, Year and All time, and the owner asked for it
  out of the card until in use. Once dates are chosen the card shows them
  between two arrows that move the stretch by its own length, with no tab
  marked; a tab or Reset leaves them. The chooser offers ready-made
  stretches and a first and last day, and nothing applies until its
  button is pressed. It is a view of the filter sheet, not a sheet of its
  own (the owner saw the dimmed background blink between two sheets):
  closing or confirming it goes back to the filters. Opened from the dates
  in the card, it closes instead. Up to 62 days it is drawn by day,
  beyond that by month.
- **Subscriptions** (the owner asked for a tab of what they pay for again
  and again, or once, and what it does to their spending; Claude keeps it,
  from chat and from the scheduled review). It is the fifth tab of
  Insights and nothing more: it had its own link in the side navigation
  for a day and the owner took it out ("It doesn't need its own menu").
  Choices made:
  - A subscription is a row in `subs` with no amounts. Payments name it in
    the ledger's `sub` column, by id, not by matching words: the goals
    showed what word-matching misses. `-` there means "looked at, not a
    subscription".
  - Two figures that must not be mixed: the **rate** (what the running
    ones cost a month, a year's price over twelve) and what was **paid**
    (real money, by month). `subStats` and `subsOverview` in `store.js`
    are the only place either is worked out.
  - Whether one runs is read from the last payment and the cycle, with a
    grace period before it counts as lapsed; nobody has to mark anything.
    The owner pays many of theirs a month at a time, on and off.
  - Pictures: an https address in `icon` (an app's icon from the App
    Store, found by Claude) or one of the app's own. The address lives in
    the Sheet, not in this repository; the image is loaded when shown and
    falls back to the plain picture offline.
  - A new entry typed in the app is linked by itself only when its note
    plainly names exactly one subscription (`guessSub`); the rest is left
    to Claude. Do not grow that into fuzzy matching.
  - Only spending counts. When a charge is split between personal and
    work (an expense row and a cost row), the subscription is the
    personal share; the cost row is not linked and not shown. The owner:
    the work share "is subtracted from income. That shouldn't show up".
    `subStats` skips cost rows even if one names a subscription.
  - Pictures are an app's real icon or one of the app's own. A site's
    favicon was tried and dropped: it is 16 to 48 pixels and shows
    blurred.
  - Something bought once, or a plan paid ahead but no longer used, is
    put away by giving it an end date: it moves to the folded list.
- **Activity's month pill sits beside the range tabs** where both fit on
  one line (the owner asked to try it, on a desktop window). A container
  query on `.rangehead` decides: wide enough, the full month; a little
  narrower, "Jan 2027"; narrower still (phones, the smallest two-pane
  windows), the pill keeps a line of its own. While they share a line
  "This month" is a small arrow, and the widths allow for it, so stepping
  back a month never moves the pill to another line.
- **The bottom bar's padding on an iPhone** is deliberately less than the
  full safe area (the owner found the icons pressed to the top with a wide
  band below). The home bar sits in the lowest 13px of the 34px the phone
  reserves; the labels come down to about 16px above it. Not seen on an
  iPhone from here.
- **Habits** (something clustering late at night or on one weekday) are found
  with an exact binomial test against all spending, and the bar is divided by
  the number of candidates tested. Do not replace it with a bare percentage
  threshold: with dozens of candidates that reports chance as habit.
- **Home's net worth card** is two columns where the card itself is wide
  enough (a container query, 590px of content): the figures keep to the
  left two fifths and the last three months, day by day, are drawn on the
  right with the same chart as the Net worth tab (the owner asked: the
  INR and USD split "don't need to take up so much space"). Narrower, and
  on a phone, it is the old card with the small line by the figure.
  The chart's caption is level with "Net worth" and the chart is as tall
  as the figures beside it (`ScrubChart` with `fit`), so its dates end on
  the bottom edge of the owed strip. A quieter chart (no labels, a fading
  tint, a strip hugging the line) was tried and the owner went back to
  this one.
  Its caption is a button that steps through six months, a year and a
  month (`TREND_SPANS`); Home always opens on three months, so the choice
  is not saved. A click or tap on the chart (not a drag) opens Net worth.
- **Insights, Spending** reads one month, the three months that end with
  it, or its calendar year (`SPANS`). The month's name in the month
  control is the button that steps through them; on a year the arrows move
  a year. The control is `steady` there: the name keeps one width and the
  way back to this month is an icon that is always in its place (faint when
  there is nothing to go back from), because the owner asked that "the
  table structure should stay fixed". The days are three fixed layouts,
  not one grid that adapts: the month's calendar, three small calendars,
  twelve smaller ones (`MiniMonths`, each six weeks deep). A grid of week
  columns was tried first and looked ragged. For the longer spans the sums
  are `spanStats`, the weekday averages are over the period, and the
  comparison is with the stretch of the same length before (for a year,
  the year before, through the same day when the year is this one), left
  blank when that stretch starts before the first entry. Budgets are
  monthly, so there the name is not a button.
- **A pot's sheet**, for a pot that exists, opens on the amount set aside;
  what it is for, its icon, its account and its target are folded behind
  its header, as on a category and an account.
- **A category's sheet** opens, for a category that exists, on its header
  (picture, name, need or want, entries), its sub-categories, its
  transactions and hiding. Name, icon, colour, need or want and the budget
  setting are folded behind the header, which is the Edit button, as on an
  account (the owner: "categories once set aren't usually edited"). A new
  category opens with everything showing.
- **Pots** set money aside inside a real account (`pots` tab). Nothing moves
  and net worth is unchanged; the account shows a free balance. A pot is one
  row edited in place, with no history, by the owner's choice of a "virtual"
  feature. The app warns when an account holds less than its pots. A pot
  may be below zero (the owner asked: more taken out than put in). It then
  sets nothing aside and frees nothing: `potted` counts only pots above
  zero, so an account's free balance never exceeds its balance. In the pot
  sheet the amount is typed unsigned with a switch for "below zero",
  because a phone's number pad has no minus key.
- **Bundles** are stretches of days with a name (`bundles` tab; Insights >
  Bundles). The owner chose them over tags for trips: an expense belongs by
  its date, with a per-entry override in the ledger's `bundle` column, so a
  finished trip needs no tidying away. Tags remain for labels that cut across
  time (a client, "monthly"). MoneyThings scenes are imported as bundles.
- **Categories** are cards: tapping one opens its editor (name, icon,
  colour, need or want, its sub-categories), and sub-categories are chips on
  the card. The app never deletes a category, only hides it (`archived`): it
  leaves every chooser, while its history still counts everywhere. After the
  redesign the owner asked for the hidden, unused ones to be deleted outright
  ("I don't mind"); that was done once, in the Sheet from chat, after checking
  that no live entry, goal or repeat was filed under any of them. Only delete
  a category row on those terms.
- **A redesign of the categories is carried out by the app, from a refile
  file** (`refile` in `store.js`; layout in `skill/blip/references/tabs.md`).
  The owner redesigned their categories in another chat and handed over a
  list of some 300 entries to move. Copying that many full rows through the
  Sheets connector by hand invites silent errors, so the chat writes a small
  file (entry ids and category ids only) and the app moves the entries on
  the ledger it already holds: checked as a whole first, each move guarded
  by where the entry is filed now, totals unchanged, a second import a
  no-op. The owner's own file and the list it was made from stay out of
  this repository. Giving a sub-category a new parent removes its old row
  (nothing is filed there any more); that needed a pull to stop bringing
  back rows a device removed (`sync.dropped` in `store.js`), and a merged
  tab now keeps the device's order.
- **Need or want** is a `class` on a category (default), inherited by its
  sub-categories unless they set their own, and overridable on one expense.
  The owner asked for it "as tags for now": budgets by class are deliberately
  not built until their budget is rethought with them.
- **A balance can be set on a date** (ledger type `set`): from that moment the
  account holds that figure and later entries build on it; earlier balances
  are untouched. This is how the owner corrects drift and how an investment's
  market value is recorded. MoneyThings works the same way, and its history
  of such corrections is imported as `set` rows. Do not "fix" a balance by
  editing `opening` or inventing an entry. The other side of that: an entry
  dated before a correction no longer moves that account's balance. The
  owner asked to be warned, so the transaction sheet says so (`setAfter`
  in `store.js`; a quiet line, not a confirmation, since the entry is
  still right and the month's totals still change), for a new entry with
  an old date as well as an edit or a delete, naming the account and, for
  a transfer, which side still moves. The skill tells chat to say the same.
- **Refunds** are their own ledger type: money in, spending in the category
  down, never income.
- **A business cost is the mirror of a refund** (ledger type `cost`): money
  out, income in its (income) category down, never spending. The owner's
  case: a subscription their freelance work needs was doubling the month's
  "spent". They proposed negative income; amounts stay positive everywhere
  (the app, the script and the skill all rely on it), so it is a type, as a
  refund is. Income (`monthStats().income`) is now earned less costs, and
  everything built on it follows: the savings rate, cash flow on Home, and
  the income goal, which the owner chose to measure after costs. What was
  earned is never hidden: wherever income is shown and there were costs,
  the two halves are written beside it (the owner asked to be told where:
  Activity's summary, Home's cash flow, the goal's line, Categories >
  Income). It is entered under Income with a switch in "More details", and
  listed under Activity's Income filter. Not a repeat yet. The test for
  what belongs here, agreed with the owner: would the cost exist if they
  stopped the paid work? A purchase that is part personal is split by them
  into a cost and an expense. The two halves first sat as a grey line
  under the figure; the owner found it lopsided, so they are behind a small
  mark beside the figure (`More` in `components.js`): hover, focus or tap.
- **Daily spending is drawn on a square-root scale** (`soft` on `Columns`,
  `softGuides` in `components.js`). The owner's case: an exam fee on the
  1st left every other day of the month unreadable. They suggested a
  switch to hide outliers, or a budget-only chart; Claude chose neither (a
  switch hides data and has to be found; budget-only fails the day a large
  counted expense arrives) and first cut off any bar more than two and a
  half times the next. That was tuned to one screenshot and failed on the
  owner's real months, which have three to five big days each, none far
  above the next: check a chart rule against several real months before
  shipping it. Daily spending spans three orders of magnitude, so no
  straight scale can show it. Heights now follow the square root (a day
  four times as big stands twice as tall): every day shows and the big
  days keep their order. Because the scale is bent, two round amounts are
  ruled across the chart and named in a gutter, so a height still reads as
  money. Used for days only (Activity, a bundle's days); months vary
  little and stay on a straight scale. With a pointer, resting on any bar
  shows what it stands for and its amount (`.coltip`, styles only, the
  owner asked); not on touch screens, where a hover sticks after the tap
  and the tap already opens that day.
- **Budgets > By category is two columns on a wide screen** (the owner
  asked), ranked down the first and then the second; one column on a phone.
- **Place** is an optional column on a transaction, filled only when the owner
  says where. The owner's notes are items ("coffee", "chocolate"), not shops.
- **Chat works through a skill** (`skill/blip/`): how an assistant with
  Google Sheets tools logs entries, corrects them, changes the set-up and
  answers questions, by reading and writing the Sheet directly. No inbox and
  no endpoint: the append-only ledger already is the inbox. The skill is
  generic and public; the owner's own rules for the assistant (default
  account and the like) live in a `claude` tab of their Sheet (`rule`,
  `since`), which the app ignores and the assistant reads and appends to.
  **When a tab or column changes, update `SCHEMA.md`, the `schema` tab text
  in `schema.js` and the skill together**, then re-run a dry run through
  `tests/skill-rows.js`, which checks an assistant's rows with the app's own
  validator.
- **Entry is mostly through Claude in chat.** The policy the owner chose:
  when the category or account can be inferred, write the row; when it was a
  guess, write it anyway and put the reason in `flag`; ask only when really
  unsure. The app raises flagged rows on Home and lists them in Activity
  ("To check"). The owner's default accounts are personal and are not
  recorded in this repository.
- **Connection:** no Google sign-in (the owner rejected its hourly expiry).
  A script bound to the owner's Sheet (`script/Code.gs`, pasted and published
  by them as a web app) reads and writes the Sheet; the app holds its address
  and a password the owner set, which never expire. Requests are POSTs sent
  as plain text so the browser sends no preflight, which a Google script
  cannot answer. A device can also be set up from a copied link that carries
  both. The earlier OAuth client and `config.js` are gone.
- **Real data without a Sheet:** importing a file puts the device in real
  mode with no connection ("on this device only"); connecting later uploads
  it. `tools/moneythings_to_blip.py` turns a MoneyThings backup into that
  file. It runs on the owner's computer; the file never enters this
  repository.
- **Navigation icons are Blip's own** (`NavIcon` in `components.js`), not a
  stock set: each carries a solid dot, the blip, over a softly filled shape.
  The owner rejected the earlier generic line icons. Small utility glyphs
  (chevrons, close, tick, plus, search) stay as plain strokes in `Icon`.
- **Icons are emoji or pictures.** The `icon` column of an account or a
  category holds one emoji, or the name of a picture that ships with the
  app (`icons/pack/<name>.webp`, listed in `js/pack.js`; `ico`, `iconed`
  and `hasIcon` in `components.js` draw either). The owner asked for the 3D
  icons from thiings.co that MoneyThings uses, in place of emoji. They
  download them at 1024 px, about 1.5 MB each: far too heavy to draw at 30
  px, so each is cut to its outline and saved as a 144 px WebP (about 8 KB;
  the script that does it is on the owner's computer, with the originals).
  The service worker keeps the set offline and does not download it again
  with each version. thiings' terms allow personal use with attribution
  and forbid redistribution. Claude said so and recommended keeping the
  files private; **the owner chose to put them in this public repository
  anyway** ("no one else is using this app"), so they are here by their
  decision, with the credit shown in Preferences. If thiings ever objects,
  the fix is to remove `icons/pack` and serve the pictures from the owner's
  Drive through the Sheet's script. A name the app has no picture for draws
  as no icon, so an older version never shows the word.
  The owner then asked for pictures everywhere and no emoji: the choosers
  offer pictures only (an emoji already in the Sheet is still drawn), pots
  and bundles take pictures too, and a picture is drawn bare and a little
  larger than the tile it replaces, with no grey square behind it (the tile
  keeps its size so rows still line up). Rows with no category (a transfer,
  a balance set by hand, lending) use the pictures named `transfer`,
  `balance` and `lending` (`DEFAULT_PIC` in `components.js`), which the
  owner supplied along with four for trips. People keep their letter
  avatars. Sample data still uses emoji.

## Layout

- `index.html`, `styles.css` — shell and all styling (tokens in `:root`).
- `js/store.js` — data layer; tables mirror `SCHEMA.md`. Start here.
  `applyPull` and `commitPush` hold the merge rules for two writers.
- `js/schema.js` — the Sheet contract in code: columns, cell conversion, row
  validation, and the body used to create the Sheet.
- `js/sync.js` — connecting to the Sheet's script and the two-way sync.
- `script/Code.gs` — the script the owner pastes into their Sheet. A change
  here reaches them only when they paste it again and deploy a new version.
- `tools/moneythings_to_blip.py` — MoneyThings backup to a Blip import file.
- `tools/review.js` — a digest of the owner's Sheet for an assistant doing a
  review: it loads a dump of the Sheet into the app's own code in a headless
  browser and prints the figures (what arrived lately, possible duplicates,
  weeks, the month against the last three, what moved net worth). The
  owner's scheduled daily review runs it, so the reviewer judges computed
  numbers instead of reading thousands of rows. `tests/review.js` checks it.
- `js/seed.js` — deterministic sample data. Raise `SAMPLE_VERSION` when it
  changes: devices still on sample data then load the new set.
- `js/format.js` — money (Indian digit grouping) and dates.
- `js/motion.js` — count-up numbers, toast, the "just saved" row marker.
- `js/components.js` — icons, transaction row, charts and widgets (bars,
  heatmap, ring, stacked bar, pace chart, and `ScrubChart`, the daily line you
  drag across on the net worth screen), sheet chrome.
- `js/insights.js` — what Blip notices: the ranked notices behind the top card
  on Home, how each goal is scored, and the first reading of a goal sentence.
- `js/rates.js` — fetching the day's exchange rate.
- `js/voice.js` — Blip's voice: the mood line on Home and remarks on saving.
- `js/txsheet.js` — add/edit transaction sheet, pickers, date and time picker.
- `js/quick.js` — reading a typed line into a draft entry.
- `js/pack.js`, `icons/pack/` — the pictures an icon can name.
- Repeats: `Repeats` and `RepeatSheet` in `views.js`, the rule and the
  adding of due rows in `store.js`.
- `skill/blip/` — the chat skill (see above); `tests/skill-rows.js` checks
  the rows an assistant following it would write.
- `js/views.js` — the screens. `js/app.js` — routing and navigation.
- `vendor/htm-preact.js` — Preact + htm, vendored so the app works offline.
- `sw.js` — offline cache. Bump `CACHE` and keep `FILES` current whenever a
  file is added or changed, or installed phones keep the old version. A new
  version fetches its files past the browser's own cache and the page reloads
  itself when it takes over; Preferences shows the version actually running.
  Ask the owner for that number before diagnosing anything they report: once,
  "wrong balances" was simply an old version still running.
- `SCHEMA.md` — the Sheet contract. Change it and `store.js` together.

No build step: files are served as written. Routes are plain `#name` hashes.

## Checking a change

```bash
node tests/e2e.js
node tests/sync.js
node tests/review.js
```

`e2e.js` and `sync.js` give the app a clock that starts on 18 December 2026:
the checks assume a month with days behind it, and on the 1st the sample
month is empty (eleven of them failed on 1 January for that reason alone).

`e2e.js` loads every screen and exercises add, edit, delete, a cross-currency
transfer, lending, filters, categories, budgets, the notices and goals on Home,
and a reload. `sync.js` runs
sign-in and sync against an in-memory stand-in for Google: two devices, a row
written by another writer, unreadable rows, an expired pass. Run both before
pushing.

When tabs or columns change, raise `SETUP` in `sync.js`: the app then asks the
script to add what is missing (tabs, header cells, text formatting) on its
next sync. The script refuses a tab whose existing header disagrees.

## Sync rules (keep these true)

- Sample data never reaches the Sheet. Connecting replaces it on the device.
- The script touches only the spreadsheet it is bound to. Text columns are
  formatted as plain text so Sheets does not turn timestamps into dates; if
  a date arrives anyway, the script spells it back in Blip's form. That
  was not enough once: rows appended below the last formatted row became
  dates, a later set-up pass turned those into text like `2026-12-17
  1:48:24`, and the app then failed to read some and, worse, ranked the
  rest as older than versions spelt with a `T` (a space sorts first), so
  the owner's corrections lost to what they corrected. The app now reads
  that spelling as written (`respell` in `schema.js`), and the script
  formats each appended row as text before writing it (`asText`).
- Data already on a device (an import, entries made before connecting) is
  uploaded on connecting. Sample data never is.
- The Sheet is the record. A local ledger row missing from it is kept only if
  it was never uploaded. Reference tables with local edits merge row by row.
- Rows the app cannot read are skipped and listed in Preferences. The app
  never alters or removes them, and will not rewrite a tab that contains one.
- A rejected password or no network leaves changes waiting on the device.
- The latest `updated_at` wins, so a stamp ahead of the clock is poison:
  chat has no clock and wrote "now" a few minutes high, and until real time
  caught up the owner's deletes and approvals of those entries were undone
  at every sync ("it shows syncing, then is not deleted"). The app now
  stamps a new version after the one it replaces (`stampAfter` in
  `store.js`), and the skill tells chat never to stamp ahead.
- Known gap: pull, merge and push are three steps, and a reference tab is
  rewritten whole. Two devices pushing the same tab within the second or
  two between one's pull and its push can each overwrite the other's row.
  `seen` heals itself (it is always joined again at the next sync). For the
  other tabs the row is lost until re-entered. It needs the script to refuse
  a push made against an older state; not built, and unlikely for one owner
  with two devices.

## Next

Agreed with the owner, in rough order (features first, connection later):

1. Budgets rethought with the owner (the old numbers are stale), possibly a
   split of the month's total by need and want. Category limits are settled:
   they are goals.
2. Chat logging is real: another chat of the owner's logs entries into the
   live Sheet with the skill (rows with `source` `claude` from mid
   December 2026). Its first rows wrote dates with a space instead of a
   `T` and corrected them a minute later; watch for that if the skill's
   wording on timestamps is touched.

## Working with the owner

They want assumptions challenged and plain statements of what is and is not
verified. Do not put personal details, the Sheet's id or any real financial
data in this repository: it is public.
