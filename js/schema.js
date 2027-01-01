// The Sheet contract in code: tabs, columns, how a row becomes cells and back,
// and what makes a row readable. SCHEMA.md is the same thing in prose.

export const TABLES = {
  ledger: {
    cols: ['id', 'ts', 'type', 'amount', 'currency', 'account', 'to_account', 'to_amount', 'category', 'subcategory', 'note', 'tags', 'source', 'updated_at', 'deleted', 'place', 'flag', 'class', 'bundle', 'budget', 'sub'],
    numeric: ['amount', 'to_amount'], bool: ['deleted'],
  },
  accounts: { cols: ['id', 'name', 'kind', 'currency', 'opening', 'archived', 'icon', 'sort'], numeric: ['opening', 'sort'], bool: ['archived'] },
  categories: { cols: ['id', 'name', 'parent', 'type', 'color', 'icon', 'class', 'archived', 'budget'], numeric: [], bool: ['archived'] },
  budgets: { cols: ['category', 'amount'], numeric: ['amount'], bool: [] },
  rates: { cols: ['date', 'usd_inr', 'source'], numeric: ['usd_inr'], bool: [] },
  goals: { cols: ['id', 'text', 'kind', 'category', 'subcategory', 'word', 'period', 'limit', 'days', 'created', 'archived', 'class', 'match', 'tuned'], numeric: ['limit'], bool: ['archived'] },
  pots: { cols: ['id', 'name', 'icon', 'account', 'saved', 'target', 'archived'], numeric: ['saved', 'target'], bool: ['archived'] },
  bundles: { cols: ['id', 'name', 'icon', 'from', 'to', 'archived', 'budget'], numeric: [], bool: ['archived'] },
  notes: { cols: ['id', 'created', 'from', 'tone', 'tag', 'title', 'body', 'facts', 'q', 'expires', 'seen'], numeric: [], bool: [] },
  seen: { cols: ['id', 'at', 'undone'], numeric: [], bool: ['undone'] },
  // Not a table of record: a copy of the headline figures that the app writes for other readers.
  status: { cols: ['key', 'value', 'text'], numeric: ['value'], bool: [] },
  subs: { cols: ['id', 'name', 'icon', 'cycle', 'ended', 'archived', 'note'], numeric: [], bool: ['archived'] },
  recurring: { cols: ['id', 'type', 'amount', 'account', 'to_account', 'category', 'subcategory', 'note', 'tags', 'every', 'step', 'start', 'until', 'check', 'archived'], numeric: ['amount', 'step'], bool: ['check', 'archived'] },
};
export const DATA_TABS = Object.keys(TABLES);
export const REFERENCE_TABS = ['accounts', 'categories', 'budgets', 'rates', 'goals', 'pots', 'bundles', 'notes', 'recurring', 'seen', 'subs'];
const lastCol = (tab) => String.fromCharCode(64 + TABLES[tab].cols.length);
export const dataRange = (tab) => `${tab}!A2:${lastCol(tab)}`;

const TYPES = ['expense', 'income', 'transfer', 'refund', 'cost', 'set'];
const CURRENCIES = ['INR', 'USD'];
const KINDS = ['bank', 'cash', 'wallet', 'investment', 'receivable', 'payable'];

// What identifies a row in each table.
export const KEY = {
  ledger: (r) => `${r.id}|${r.updated_at}|${r.deleted ? 1 : 0}`,
  accounts: (r) => r.id,
  categories: (r) => `${r.parent}/${r.id}`,
  budgets: (r) => r.category,
  rates: (r) => r.date,
  goals: (r) => r.id,
  notes: (r) => r.id,
  pots: (r) => r.id,
  bundles: (r) => r.id,
  subs: (r) => r.id,
  recurring: (r) => r.id,
  seen: (r) => r.id,
};

export function toCells(tab, row) {
  const t = TABLES[tab];
  return t.cols.map((c) => {
    const v = row[c];
    if (t.bool.includes(c)) return v === true;
    if (t.numeric.includes(c)) return v === '' || v == null ? '' : Number(v);
    return v == null ? '' : String(v);
  });
}

export function fromCells(tab, cells) {
  const t = TABLES[tab];
  const row = {};
  t.cols.forEach((c, i) => {
    const v = cells[i];
    if (t.bool.includes(c)) row[c] = v === true || /^true$/i.test(String(v ?? '').trim());
    else if (t.numeric.includes(c)) row[c] = v === '' || v == null ? '' : Number(v);
    else row[c] = v == null ? '' : String(v).trim();
  });
  return row;
}

export const isBlank = (cells) => !cells || cells.every((v) => v === '' || v == null);

const respell = (v) => { const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(v || '')); return m ? `${m[1]}T${m[2].padStart(2, '0')}:${m[3]}${m[4] ? ':' + m[4] : ''}` : String(v || ''); };

// Returns why a row cannot be used, or '' if it is fine. May tidy the row.
export function problem(tab, r, accountIds) {
  if (tab === 'ledger') {
    if (!r.id) return 'no id';
    // Sheets can take a timestamp for a date and hand it back as "2026-12-17 1:48:24": a space, and
    // an hour of one digit. Read that as what was written. This matters most for updated_at: it
    // decides which version of an entry is the latest, and a space sorts before a T.
    r.ts = respell(r.ts).slice(0, 16);
    r.updated_at = respell(r.updated_at);
    if (/^\d{4}-\d{2}-\d{2}$/.test(r.updated_at)) r.updated_at += 'T00:00:00';
    if (/^\d{4}-\d{2}-\d{2}$/.test(r.ts)) r.ts += 'T00:00';   // a bare date: the time of day is not known
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(r.ts)) return 'ts is not YYYY-MM-DDTHH:MM';
    if (!TYPES.includes(r.type)) return `type "${r.type}" is not expense, income, transfer, refund, cost or set`;
    if (r.type === 'set' ? !Number.isFinite(r.amount) : !(Number.isFinite(r.amount) && r.amount > 0)) return r.type === 'set' ? 'amount is not a number' : 'amount is not a number above zero';
    if (!CURRENCIES.includes(r.currency)) return `currency "${r.currency}" is not INR or USD`;
    if (!accountIds.has(r.account)) return `account "${r.account}" is not in the accounts tab`;
    if (r.type === 'transfer') {
      if (!accountIds.has(r.to_account)) return `to_account "${r.to_account}" is not in the accounts tab`;
      if (r.to_account === r.account) return 'transfer has the same account on both sides';
      if (r.to_amount !== '' && !(Number.isFinite(r.to_amount) && r.to_amount > 0)) return 'to_amount is not a number above zero';
    } else { r.to_account = ''; r.to_amount = ''; }
    if (r.class !== 'need' && r.class !== 'want') r.class = '';
    if (r.budget !== 'in' && r.budget !== 'out') r.budget = '';
    if (!r.updated_at) r.updated_at = r.ts;
    if (!r.source) r.source = 'import';
    return '';
  }
  if (tab === 'accounts') {
    if (!r.id) return 'no id';
    if (!r.name) return 'no name';
    if (!KINDS.includes(r.kind)) return `kind "${r.kind}" is not one of ${KINDS.join(', ')}`;
    if (!CURRENCIES.includes(r.currency)) return `currency "${r.currency}" is not INR or USD`;
    if (r.opening === '') r.opening = 0;
    if (!Number.isFinite(r.opening)) return 'opening is not a number';
    if (r.sort !== '' && !Number.isFinite(r.sort)) r.sort = '';
    return '';
  }
  if (tab === 'categories') {
    if (!r.id) return 'no id';
    if (!r.name) return 'no name';
    if (r.type !== 'expense' && r.type !== 'income') return `type "${r.type}" is not expense or income`;
    if (r.class !== 'need' && r.class !== 'want') r.class = '';
    if (r.budget !== 'out') r.budget = '';
    return '';
  }
  if (tab === 'budgets') {
    if (!r.category) return 'no category';
    if (!(Number.isFinite(r.amount) && r.amount >= 0)) return 'amount is not a number';
    return '';
  }
  if (tab === 'goals') {
    if (!r.id) return 'no id';
    if (!r.text) return 'no text';
    if (!['less', 'cap', 'earn'].includes(r.kind)) return `kind "${r.kind}" is not less, cap or earn`;
    if (r.class !== 'need' && r.class !== 'want') r.class = '';
    r.match = r.match === 'any' ? 'any' : '';
    r.tuned = r.tuned || '';
    if (r.kind === 'earn') { r.period = 'month'; if (!(Number.isFinite(r.limit) && r.limit > 0)) return 'limit is not a number above zero'; }
    if (r.kind === 'cap') {
      if (!(Number.isFinite(r.limit) && r.limit > 0)) return 'limit is not a number above zero';
      if (!['day', 'week', 'month'].includes(r.period)) return `period "${r.period}" is not day, week or month`;
    }
    return '';
  }
  if (tab === 'pots') {
    if (!r.id) return 'no id';
    if (!r.name) return 'no name';
    if (!r.account) return 'no account';
    if (r.saved === '') r.saved = 0;
    if (!Number.isFinite(r.saved)) return 'saved is not a number';   // below zero is allowed: more was taken out than put in
    if (r.target !== '' && !(Number.isFinite(r.target) && r.target >= 0)) return 'target is not a number';
    return '';
  }
  if (tab === 'subs') {
    if (!r.id) return 'no id';
    if (!r.name) return 'no name';
    if (!['month', 'quarter', 'year', 'once'].includes(r.cycle)) r.cycle = '';
    r.ended = r.ended.slice(0, 10);
    if (r.ended && !/^\d{4}-\d{2}-\d{2}$/.test(r.ended)) r.ended = '';
    return '';
  }
  if (tab === 'bundles') {
    if (!r.id) return 'no id';
    if (!r.name) return 'no name';
    r.from = r.from.slice(0, 10); r.to = r.to.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.from) || !/^\d{4}-\d{2}-\d{2}$/.test(r.to)) return 'from or to is not YYYY-MM-DD';
    if (r.to < r.from) return 'to is before from';
    if (r.budget !== 'in') r.budget = '';
    return '';
  }
  if (tab === 'seen') {
    if (!r.id) return 'no id';
    r.at = r.at.replace(' ', 'T');
    if (/^\d{4}-\d{2}-\d{2}$/.test(r.at)) r.at += 'T00:00:00';
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(r.at)) r.at += ':00';
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(r.at)) return 'at is not YYYY-MM-DDTHH:MM:SS';
    return '';
  }
  if (tab === 'recurring') {
    if (!r.id) return 'no id';
    if (!['expense', 'income', 'transfer'].includes(r.type)) return `type "${r.type}" is not expense, income or transfer`;
    if (!(Number.isFinite(r.amount) && r.amount > 0)) return 'amount is not a number above zero';
    if (!r.account) return 'no account';
    if (r.type === 'transfer') { if (!r.to_account || r.to_account === r.account) return 'a transfer needs a different to_account'; } else r.to_account = '';
    if (!['week', 'month', 'year'].includes(r.every)) return `every "${r.every}" is not week, month or year`;
    r.step = Number.isFinite(r.step) && r.step >= 1 ? Math.round(r.step) : 1;
    r.start = r.start.slice(0, 10); r.until = r.until.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.start)) return 'start is not YYYY-MM-DD';
    if (r.until && !/^\d{4}-\d{2}-\d{2}$/.test(r.until)) return 'until is not YYYY-MM-DD';
    return '';
  }
  if (tab === 'notes') {
    if (!r.id) return 'no id';
    if (!r.title) return 'no title';
    if (r.from !== 'claude' && r.from !== 'app') return `from "${r.from}" is not claude or app`;
    if (!['warn', 'good', 'note'].includes(r.tone)) r.tone = 'note';
    r.created = r.created.slice(0, 10); r.expires = r.expires.slice(0, 10); r.seen = r.seen.slice(0, 10);
    return '';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return 'date is not YYYY-MM-DD';
  if (r.source !== 'auto') r.source = '';
  if (!(Number.isFinite(r.usd_inr) && r.usd_inr > 0)) return 'usd_inr is not a number above zero';
  return '';
}

// The column reference written into the Sheet's own `schema` tab, so anyone
// writing to the Sheet without this repository can read the format first.
export const SCHEMA_DOC = [
  ['tab', 'column', 'type', 'meaning'],
  ['ledger', '(rule)', 'append-only', 'Never edit or delete a row. To change a transaction, append a new row with the same id and a later updated_at. To remove it, append one with deleted TRUE. For each id, the row with the latest updated_at is the truth.'],
  ['ledger', 'id', 'text', 'Unique per transaction, chosen by whoever writes the row: 8 random lower-case letters and digits.'],
  ['ledger', 'ts', 'YYYY-MM-DDTHH:MM', 'When it happened, local time. If the time of day is not known, write 00:00: the app treats exactly midnight as "time unknown" when it looks for time-of-day habits.'],
  ['ledger', 'type', 'expense | income | transfer | refund | cost | set', 'Expense lowers the account. Income raises it. Transfer moves money from account to to_account and leaves net worth unchanged. Refund is money coming back for an earlier expense: it raises the account and lowers spending in its category, and is never counted as income. Cost is its mirror, a business cost: money paid out to earn income. It lowers the account and lowers income in its (income) category, and is never counted as spending.'],
  ['ledger', 'amount', 'number above 0', 'Always positive, in the currency column. Direction comes from type. The one exception is type set, where amount is the balance itself and may be zero or negative.'],
  ['ledger', '(rule)', 'setting a balance', 'A row of type set says: at this moment the balance of account is amount. Entries dated after it add to or subtract from that figure; balances before it are untouched. Use it when the real balance is known (a bank statement, the market value of an investment) instead of inventing an income or expense to make the numbers agree. It is never spending or income.'],
  ['ledger', 'currency', 'INR | USD', 'Currency of the account column.'],
  ['ledger', 'account', 'account id', 'Expense and cost: paid from. Income and refund: received into. Transfer: sent from. Must exist in the accounts tab.'],
  ['ledger', 'to_account', 'account id or blank', 'Transfer only: received into.'],
  ['ledger', 'to_amount', 'number or blank', "Transfer between currencies only: what arrived, in the receiving account's currency."],
  ['ledger', 'category', 'category id or blank', 'Expense, income, refund and cost only. A top-level category id. For a refund, the category of the expense it reverses. For a cost, an income category: the income it is set against.'],
  ['ledger', 'subcategory', 'category id or blank', 'Optional child of category.'],
  ['ledger', 'note', 'text', 'Free text.'],
  ['ledger', 'tags', 'text', 'Comma-separated, lower-case, without the # sign.'],
  ['ledger', 'source', 'app | claude | import | repeat', 'Who wrote the row. repeat: added by the app from a row in the recurring tab.'],
  ['ledger', 'updated_at', 'YYYY-MM-DDTHH:MM:SS', 'When this row was written, local time.'],
  ['ledger', 'deleted', 'TRUE | FALSE', 'TRUE marks the transaction as removed.'],
  ['ledger', 'place', 'text or blank', 'Where the money was spent (shop, cafe, site). Fill it only when the owner actually said where; never guess.'],
  ['ledger', 'flag', 'text or blank', 'Why this row needs the owner to look at it, in a few words, such as "guessed category" or "assumed IDFC: more than the HDFC balance". The app lists flagged rows for review and clears the flag when the owner confirms or edits the row. Blank means nothing to check.'],
  ['ledger', 'class', 'need | want | blank', 'Leave blank to follow the category\'s default. Fill it only to overrule the default for this one expense.'],
  ['ledger', 'bundle', 'bundle id, - or blank', 'Blank: the entry belongs to whichever bundle covers its date, if any. A bundle id: it belongs to that bundle whatever its date. A single minus sign: it belongs to no bundle although its date falls inside one.'],
  ['ledger', 'budget', 'out | in | blank', 'Whether an expense counts toward the monthly budget. Blank follows its bundle if it is in one (a bundle is left out unless it says in), else its category (most count). out: leave this one out, for a one-off such as an exam fee or a laptop. in: count it although its category is left out. It is spending either way: only the budget ignores it.'],
  ['ledger', 'sub', 'subscription id, - or blank', 'The subscription this payment belongs to: an id from the subs tab. Blank: none, or nobody has looked yet. A single minus sign: looked at, and it is not a subscription (so the review does not ask again). Set on expense and refund rows only: a business cost is not counted toward a subscription.'],
  ['ledger', '(rule)', 'lending and borrowing', 'A person is an account with kind receivable (owes me) or payable (I owe). I lent: my account to person. They repaid: person to my account. I borrowed: person to my account. I repaid: my account to person. All are type transfer, never expense.'],
  ['accounts', '(rule)', 'edited in place', 'One row per account. Add a row to add an account. Never reuse or change an id.'],
  ['accounts', 'id', 'text', 'Stable lower-case id used in the ledger, such as main-savings.'],
  ['accounts', 'name', 'text', 'Display name. Safe to rename.'],
  ['accounts', 'kind', 'bank | cash | wallet | investment | receivable | payable', 'receivable is a person who owes me. payable is a person I owe.'],
  ['accounts', 'currency', 'INR | USD', "The account's currency."],
  ['accounts', 'opening', 'number', 'Balance before the first ledger row. Balances are never stored: balance is opening plus what the ledger moved in, minus what it moved out.'],
  ['accounts', 'sort', 'number or blank', 'Where the account sits in lists: lower numbers first. Blank accounts follow the numbered ones, in the order of their rows. The owner sets it by reordering accounts in the app.'],
  ['accounts', 'archived', 'TRUE | FALSE', 'TRUE hides the account. Its history stays.'],
  ['accounts', 'icon', 'emoji, picture name or blank', 'Picture shown beside the account: a single emoji, or the name of one of the app\'s own pictures, such as hdfc.'],
  ['categories', 'id', 'text', 'Stable lower-case id, such as food or eating-out. Unique within its parent.'],
  ['categories', 'name', 'text', 'Display name. Safe to rename.'],
  ['categories', 'parent', 'category id or blank', "Blank for a top-level category, else the parent's id."],
  ['categories', 'type', 'expense | income', 'Which kind of transaction uses it.'],
  ['categories', 'color', 'hex colour', 'For top-level categories, such as #FF9153.'],
  ['categories', 'icon', 'emoji, picture name or blank', 'Picture shown beside the category or sub-category: a single emoji, or the name of one of the app\'s own pictures, such as groceries.'],
  ['categories', 'class', 'need | want | blank', 'Whether spending here is a need or a want by default. A sub-category left blank follows its parent. Expense categories only.'],
  ['categories', 'archived', 'TRUE | FALSE', 'TRUE hides the category or sub-category from the lists you choose from. Its past entries keep it and still count.'],
  ['categories', 'budget', 'out or blank', 'out: expenses in this category are left out of the monthly budget unless one says otherwise. A sub-category left blank follows its category.'],
  ['budgets', 'category', '*', 'Always *: the budget for the whole month. A limit on one category is a goal (kind cap, period month) in the goals tab; a category id written here is turned into that goal by the app and its amount set to 0.'],
  ['budgets', 'amount', 'number', 'Rupees per month.'],
  ['rates', 'date', 'YYYY-MM-DD', 'The day this rate applies from.'],
  ['rates', 'usd_inr', 'number', 'Rupees per dollar. Dollar spending is converted at the rate in force on its date. Dollar balances are valued at the latest rate.'],
  ['rates', 'source', 'auto or blank', 'auto: fetched by the app from a public rate service, one row per day. Blank: typed by the owner or written by someone else. The app adds fetched rows only for days after the last row, so a hand-set rate is never overwritten. This is a reference rate; what one transfer really fetched is that row\'s to_amount in the ledger.'],
  ['goals', '(rule)', 'a goal in words plus a rule the app can check', 'text is the goal as the owner said it. The other columns are the rule the app measures it by.'],
  ['goals', 'id', 'text', 'Unique id, 8 random lower-case letters and digits.'],
  ['goals', 'text', 'text', 'The goal in the owner\'s words, such as "Spend less on coffee".'],
  ['goals', 'kind', 'less | cap | earn', 'less: spend less on something than usual (usual = average of the previous three months to the same day). cap: stay under a limit. earn: income of at least limit rupees in the month.'],
  ['goals', 'category', 'category id or blank', 'Narrow the goal to one category. Blank with the next two blank means all spending.'],
  ['goals', 'subcategory', 'category id or blank', 'Narrow it further to one sub-category.'],
  ['goals', 'word', 'words, or blank', 'Narrow it to expenses that mention a word. Several are separated by commas and any one is enough: coffee, cappuccino, latte. A word is looked for at the start of a word in the note, the place and the tags, in any case: tea finds "teas" and "Tea stall" but not "steak".'],
  ['goals', 'period', 'day | week | month or blank', 'cap only: the stretch the limit applies to.'],
  ['goals', 'limit', 'number or blank', 'cap only: rupees per period.'],
  ['goals', 'days', 'weekdays or blank', 'cap per day only: count only Monday to Friday. A daily cap is met when most days (seven in ten) are under it.'],
  ['goals', 'created', 'YYYY-MM-DD', 'When the goal was set.'],
  ['goals', 'archived', 'TRUE | FALSE', 'TRUE retires the goal.'],
  ['goals', 'class', 'need | want | blank', 'Narrow the goal to expenses that are a need, or a want (as each expense is classed: its own mark, else its category\'s). Combines with category, sub-category and word.'],
  ['goals', 'match', 'any | blank', 'Blank: an expense must be in the category (and sub-category) AND mention a word, where both are set. any: being in the category OR mentioning a word is enough. class always applies.'],
  ['goals', 'tuned', 'YYYY-MM-DD or blank', 'The day Claude last checked this rule against the ledger and set it. Blank: the app\'s first reading of the sentence, not yet checked.'],
  ['pots', '(rule)', 'money set aside inside a real account', 'A pot earmarks part of an account for a purpose. The money stays in the account and in net worth; the app shows it as set aside and the rest as free. Changing a pot is an edit to its row, not a ledger entry.'],
  ['pots', 'id', 'text', 'Unique id, 8 random lower-case letters and digits.'],
  ['pots', 'name', 'text', 'What the money is for, such as Guitar.'],
  ['pots', 'icon', 'picture name, emoji or blank', 'Picture shown beside the pot: the name of one of the app\'s own pictures, or a single emoji.'],
  ['pots', 'account', 'account id', 'The account that holds the money.'],
  ['pots', 'saved', 'number', 'How much is set aside now, in the account\'s currency. It may be below zero: more was taken from the pot than was put in. Such a pot sets nothing aside and frees nothing: an account\'s free balance is its balance less the pots that are above zero.'],
  ['pots', 'target', 'number or blank', 'How much the pot is meant to reach.'],
  ['pots', 'archived', 'TRUE | FALSE', 'TRUE closes the pot and frees its money.'],
  ['bundles', '(rule)', 'a stretch of days with a name', 'A bundle gathers the spending of a trip, an event or any stretch of days. Every expense dated from its first day to its last belongs to it, unless the ledger row says otherwise in its bundle column. A bundle is not a tag: it has dates, it ends, and nothing needs labelling by hand.'],
  ['bundles', 'id', 'text', 'Stable lower-case id, such as goa-trip.'],
  ['bundles', 'name', 'text', 'What it is called.'],
  ['bundles', 'icon', 'picture name, emoji or blank', 'Picture shown beside it: the name of one of the app\'s own pictures, or a single emoji.'],
  ['bundles', 'from', 'YYYY-MM-DD', 'First day.'],
  ['bundles', 'to', 'YYYY-MM-DD', 'Last day, on or after from.'],
  ['bundles', 'archived', 'TRUE | FALSE', 'TRUE removes the bundle; its entries go back to being ordinary spending.'],
  ['bundles', 'budget', 'in or blank', 'Blank: what is spent in the bundle is left out of the monthly budget, the owner\'s choice for trips. in: it counts like any other spending. One expense can still say otherwise in its own budget column.'],
  ['notes', '(rule)', 'messages between Claude and the owner', 'Claude writes what it found in the data (from = claude); the app shows it in the top card on Home. The owner asks for a fresh look or asks a question from the app (from = app). Each side marks the other side\'s rows as seen and changes nothing else in them.'],
  ['notes', 'id', 'text', 'Unique id, 8 random lower-case letters and digits.'],
  ['notes', 'created', 'YYYY-MM-DD', 'When the row was written.'],
  ['notes', 'from', 'claude | app', 'claude: an observation for the owner. app: a question left by an earlier version of the app (title holds it); no longer written, but answer any still open.'],
  ['notes', 'tone', 'warn | good | note', 'warn: needs attention. good: good news. note: worth knowing.'],
  ['notes', 'tag', 'text', 'One or two words for the kind of note, such as Pattern, Subscriptions, Data quality.'],
  ['notes', 'title', 'text', 'The finding in one short sentence, with its main number.'],
  ['notes', 'body', 'text', 'Two or three sentences: the evidence, the comparison it rests on, and anything that could explain it away.'],
  ['notes', 'facts', 'text', 'Up to three figures behind the finding, written as "Label: value | Label: value". Every figure must come from a calculation on the ledger, never an estimate.'],
  ['notes', 'q', 'text or blank', 'A search word that brings up the expenses concerned in Activity.'],
  ['notes', 'expires', 'YYYY-MM-DD or blank', 'Hide the note after this day. Blank keeps it until the owner clears it.'],
  ['notes', 'seen', 'YYYY-MM-DD or blank', 'For from = claude: the day the owner pressed "Got it" (written by the app). For from = app: the day Claude dealt with the request (written by Claude).'],
  ['recurring', '(rule)', 'entries that repeat', 'One row per repeating entry (rent, a subscription, a salary). The app adds the ledger row for each day one falls due, up to today. Do not add those ledger rows yourself: write or change the rule here and the app does it. A ledger row made this way has source repeat and the id "<this id>-<YYMMDD of the day>", so two devices can never add the same one twice.'],
  ['recurring', 'id', 'text', 'Unique id, 8 random lower-case letters and digits.'],
  ['recurring', 'type', 'expense | income | transfer', 'What kind of ledger row is added each time.'],
  ['recurring', 'amount', 'number above 0', 'In the currency of the account.'],
  ['recurring', 'account', 'account id', 'Expense: paid from. Income: received into. Transfer: sent from.'],
  ['recurring', 'to_account', 'account id or blank', 'Transfer only: received into. Must hold the same currency as account.'],
  ['recurring', 'category', 'category id or blank', 'Expense and income: the category.'],
  ['recurring', 'subcategory', 'category id or blank', 'Optional sub-category.'],
  ['recurring', 'note', 'text', 'The note each added row carries. It is also the name the app shows for the repeat.'],
  ['recurring', 'tags', 'text or blank', 'Comma-separated tags for each added row.'],
  ['recurring', 'every', 'week | month | year', 'The unit of the gap between two entries.'],
  ['recurring', 'step', 'whole number, 1 or more', 'How many units apart: every month with step 3 is once a quarter.'],
  ['recurring', 'start', 'YYYY-MM-DD', 'The first day it falls due; later days are counted from it. Monthly keeps this day of the month (the 31st becomes the last day of a shorter month).'],
  ['recurring', 'until', 'YYYY-MM-DD or blank', 'The last day it may fall due. Blank means no end.'],
  ['recurring', 'check', 'TRUE | FALSE', 'TRUE when the amount varies (an electricity bill): each added row is flagged for the owner to check.'],
  ['recurring', 'archived', 'TRUE | FALSE', 'TRUE stops the repeat. Rows it already added stay.'],
  ['subs', '(rule)', 'what is paid for again and again, or once for good', 'One row per subscription: an app, a streaming service, a phone plan, a membership. A row holds no amounts: what a subscription costs is worked out from the ledger rows that name it in their sub column (expense rows add, refund rows take off; rows on the same day are one payment). The app reads whether it is running from the last payment and the cycle: paid for a month on 5 Jan means covered until 5 Feb. Claude keeps this tab: it adds the row when a new subscription shows up in the ledger and links the payments.'],
  ['subs', 'id', 'text', 'Stable lower-case id, such as youtube-premium.'],
  ['subs', 'name', 'text', 'What it is called, as the owner would say it.'],
  ['subs', 'icon', 'picture name, https address or blank', 'The name of one of the app\'s own pictures, or the https address of a square image (an app\'s icon). Blank shows the plain subscription picture.'],
  ['subs', 'cycle', 'month | quarter | year | once | blank', 'How long one payment covers, on the plan the owner is on now. once: bought one time and kept (a lifetime unlock). Blank: paid as needed with no fixed length, such as data top-ups.'],
  ['subs', 'ended', 'YYYY-MM-DD or blank', 'The day it was cancelled or stopped mattering. Blank: the app works it out from the last payment.'],
  ['subs', 'archived', 'TRUE | FALSE', 'TRUE removes it from the app. Its payments stay in the ledger as ordinary spending.'],
  ['subs', 'note', 'text or blank', 'Anything worth remembering: the plan, what it is for.'],
  ['seen', '(rule)', 'notices the owner has dismissed', 'One row per notice on the app\'s Home card that the owner pressed "Got it" on, so a notice dismissed on one device stays dismissed on the others. The app writes these; read them to know what the owner has already seen, and do not repeat those in a recap. When two copies of a row differ, the one with the later at wins. Rows older than about four months are dropped.'],
  ['seen', 'id', 'text', 'The notice\'s id as the app builds it, such as budget:pace:2026-12:3 or goal:<goal id>:2026-12:behind. Not meant to be written by hand.'],
  ['seen', 'at', 'YYYY-MM-DDTHH:MM:SS', 'When the row last changed.'],
  ['seen', 'undone', 'TRUE | FALSE', 'TRUE after the owner chose "Show cleared notes": the notice shows again. The row is kept so the other devices learn of it.'],
  ['status', '(rule)', 'a copy of the headline figures', 'Written by the app after each sync, for anyone reading the Sheet who should not have to add up the whole ledger: balances, net worth, this month, the budget. It is a copy, never the record: the app works everything out from the ledger and never reads this tab back. Do not write to it. It is as fresh as the last time a device synced: compare ledger_rows with the number of rows now in the ledger, and take any later rows into account yourself.'],
  ['status', 'key', 'text', 'ledger_as_of: the latest updated_at in the ledger when this was written (in text). ledger_rows: how many rows below the ledger header these figures cover. balance:<account id>: what the account holds, in its own currency (a person: positive on a receivable means they owe the owner; negative on a payable means the owner owes them). free:<account id>: the balance less its pots, only where there are pots. net_worth: in rupees. rate: rupees per dollar. month: which month the next four are for (in text). month:spent, month:counted (the part the monthly budget counts), month:outside (left out of the budget), month:income. budget: the monthly budget, 0 if none. budget:left. to_check: entries flagged for the owner.'],
  ['status', 'value', 'number or blank', 'The figure. Blank where the row carries text instead.'],
  ['status', 'text', 'text', 'What the row is, in words; for ledger_as_of and month, the value itself.'],
];

const TAB_IDS = { ledger: 0, accounts: 1, categories: 2, budgets: 3, rates: 4, goals: 5, pots: 6, bundles: 7, notes: 8, schema: 9, recurring: 10, seen: 11, status: 12, subs: 13 };
const cell = (text, bold) => ({ userEnteredValue: { stringValue: text }, ...(bold ? { userEnteredFormat: { textFormat: { bold: true } } } : {}) });

// Body for spreadsheets.create: one tab per table plus the schema tab, bold frozen header rows, the schema tab filled in.
export function newSpreadsheet(title) {
  const sheet = (name, rows) => ({
    properties: { sheetId: TAB_IDS[name], title: name, gridProperties: { frozenRowCount: 1 } },
    data: [{ startRow: 0, startColumn: 0, rowData: rows.map((r, i) => ({ values: r.map((v) => cell(v, i === 0)) })) }],
  });
  return {
    properties: { title },
    sheets: [...DATA_TABS.map((t) => sheet(t, [TABLES[t].cols])), sheet('schema', SCHEMA_DOC)],
  };
}

// Text columns are stored as plain text, so an id like 1e234567 or a date
// string is never turned into a number or a date by Google.
export function formatRequests() {
  const reqs = [];
  for (const tab of DATA_TABS) {
    const t = TABLES[tab];
    t.cols.forEach((c, i) => {
      if (t.numeric.includes(c) || t.bool.includes(c)) return;
      reqs.push({ repeatCell: { range: { sheetId: TAB_IDS[tab], startColumnIndex: i, endColumnIndex: i + 1 }, cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } }, fields: 'userEnteredFormat.numberFormat' } });
    });
  }
  const width = (tab, col, px) => reqs.push({ updateDimensionProperties: { range: { sheetId: TAB_IDS[tab], dimension: 'COLUMNS', startIndex: col, endIndex: col + 1 }, properties: { pixelSize: px }, fields: 'pixelSize' } });
  [[1, 150], [5, 150], [6, 150], [10, 260], [13, 170]].forEach(([c, px]) => width('ledger', c, px));
  [[0, 110], [1, 130], [2, 230], [3, 620]].forEach(([c, px]) => width('schema', c, px));
  reqs.push({ repeatCell: { range: { sheetId: TAB_IDS.schema, startColumnIndex: 3, endColumnIndex: 4 }, cell: { userEnteredFormat: { wrapStrategy: 'WRAP' } }, fields: 'userEnteredFormat.wrapStrategy' } });
  return reqs;
}
