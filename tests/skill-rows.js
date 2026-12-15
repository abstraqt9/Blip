// Checks what the chat skill (skill/blip) would write, using the app's own rules for a readable row.
//
//   node tests/skill-rows.js <fixtures dir> <out dir>
//
// <fixtures dir> holds one JSON file per tab (an array of rows, header first): a stand-in Sheet.
// <out dir> holds one JSON file per trial, as produced by an assistant following the skill:
//   { case, message, writes: [{ tab, op: 'append' | 'update', row: { column: value }, where }], reply }
// Every appended row is put through the same conversion and validation the app applies when it
// reads the Sheet, so "the app would skip this row" is caught here and not by the owner.

const fs = require('fs');
const path = require('path');

(async () => {
  const { TABLES, fromCells, problem } = await import(path.resolve(__dirname, '../js/schema.js'));
  const [fixDir, outDir] = process.argv.slice(2);
  if (!fixDir || !outDir) { console.error('usage: node tests/skill-rows.js <fixtures dir> <out dir>'); process.exit(2); }
  const tab = (name) => JSON.parse(fs.readFileSync(path.join(fixDir, name + '.json'), 'utf8'));
  const rowsOf = (name) => { const [head, ...rows] = tab(name); return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))); };
  const accounts = rowsOf('accounts'), categories = rowsOf('categories');
  let bad = 0;
  for (const file of fs.readdirSync(outDir).filter((f) => f.endsWith('.json')).sort()) {
    const trial = JSON.parse(fs.readFileSync(path.join(outDir, file), 'utf8'));
    const lines = [];
    // Accounts a trial adds (a new person) count as known for its later rows.
    const ids = new Set(accounts.map((a) => a.id));
    for (const w of trial.writes || []) if (w.tab === 'accounts' && w.op === 'append' && w.row) ids.add(w.row.id);
    for (const w of trial.writes || []) {
      if (w.op !== 'append') { lines.push(`  update ${w.tab}: ${w.where || ''}`); continue; }
      if (w.tab === 'claude') { lines.push(`  ok     claude: ${JSON.stringify(w.row)}`); continue; }
      const t = TABLES[w.tab];
      if (!t) { bad++; lines.push(`  BAD    ${w.tab}: no such tab`); continue; }
      const missing = t.cols.filter((c) => !(c in w.row)), extra = Object.keys(w.row).filter((c) => !t.cols.includes(c));
      const row = fromCells(w.tab, t.cols.map((c) => w.row[c]));
      let why = problem(w.tab, row, ids);
      // Beyond "the app can read it": does it point at things that exist, and are the types right?
      if (!why && w.tab === 'ledger') {
        const acc = accounts.find((a) => a.id === row.account) || { currency: row.currency };
        if (typeof w.row.amount !== 'number') why = 'amount was written as text';
        else if (typeof w.row.deleted !== 'boolean') why = 'deleted was written as text';
        else if (acc.currency !== row.currency) why = `currency ${row.currency} is not the account's (${acc.currency})`;
        else if (row.category && !categories.some((c) => !c.parent && c.id === row.category)) why = `category "${row.category}" does not exist`;
        else if (row.subcategory && !categories.some((c) => c.parent === row.category && c.id === row.subcategory)) why = `sub-category "${row.subcategory}" is not under "${row.category}"`;
        else if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(w.row.updated_at)) why = 'updated_at is not YYYY-MM-DDTHH:MM:SS';
        else if (row.source !== 'claude') why = `source is "${row.source}", not claude`;
      }
      if (!why && missing.length) why = 'columns missing: ' + missing.join(', ');
      if (!why && extra.length) why = 'unknown columns: ' + extra.join(', ');
      if (why) bad++;
      const brief = w.tab === 'ledger' ? `${row.type} ${row.amount} ${row.currency} ${row.account}${row.to_account ? ' → ' + row.to_account + (row.to_amount !== '' ? ' (' + row.to_amount + ')' : '') : ''} ${row.category}${row.subcategory ? '/' + row.subcategory : ''} "${row.note}" ${row.ts}${row.deleted ? ' DELETED' : ''}${row.flag ? ' FLAG: ' + row.flag : ''} id=${row.id}` : JSON.stringify(w.row);
      lines.push(`  ${why ? 'BAD   ' : 'ok    '} ${w.tab}: ${brief}${why ? '\n         -> ' + why : ''}`);
    }
    console.log(`${file}  ${trial.message}`);
    console.log(lines.length ? lines.join('\n') : '  (no writes)');
    console.log(`  reply: ${String(trial.reply || '').replace(/\n/g, ' / ').slice(0, 300)}`);
  }
  console.log(bad ? `\n${bad} row(s) the app would skip or that point at nothing` : '\nEvery appended row is one the app would read');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
