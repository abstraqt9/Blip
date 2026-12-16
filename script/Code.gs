/**
 * Blip link: lets the Blip app read and write this spreadsheet without a Google sign-in.
 *
 * Paste this whole file into the Sheet's script editor (Extensions > Apps Script),
 * set PASSWORD below, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone). Give the web app address and the
 * password to Blip in Preferences.
 *
 * Anyone who has BOTH the web app address and the password can read and change
 * this spreadsheet's Blip tabs. Treat them like a key to it.
 *
 * @OnlyCurrentDoc
 */

const PASSWORD = 'change-me';

function doGet() {
  return out({ ok: true, blip: 1, note: 'The Blip link is running. The app talks to it by POST.' });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'The request could not be read.' }); }
  if (PASSWORD === 'change-me') return out({ ok: false, code: 'setup', error: 'Set a password in the script (the PASSWORD line), then deploy a new version.' });
  if (req.key !== PASSWORD) return out({ ok: false, code: 'key', error: 'The password does not match the one in the script.' });
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (req.op === 'pull') {
      if (req.setup) setUp(ss, req.tabs, req.setup.doc);
      return out({ ok: true, data: readAll(ss, req.tabs), title: ss.getName(), sheet: ss.getUrl() });
    }
    if (req.op === 'push') {
      (req.writes || []).forEach(function (w) { rewrite(ss, w.tab, w.values); });
      if (req.append && req.append.length) append(ss, 'ledger', req.append);
      return out({ ok: true });
    }
    return out({ ok: false, error: 'Unknown request: ' + req.op });
  } catch (err) {
    return out({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (err) { /* was never held */ }
  }
}

function out(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

// Make sure every tab exists with its header row, and that text columns stay text
// (otherwise Sheets turns "2026-12-12T09:15" into a date). `tabs` is
// { name: { cols: [...], plain: [column numbers that hold numbers or TRUE/FALSE] } }.
function setUp(ss, tabs, doc) {
  Object.keys(tabs).forEach(function (name) {
    var cols = tabs[name].cols, plain = tabs[name].plain || [];
    var sheet = ss.getSheetByName(name) || ss.insertSheet(name, ss.getNumSheets());
    if (sheet.getMaxColumns() < cols.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), cols.length - sheet.getMaxColumns());
    var have = sheet.getRange(1, 1, 1, cols.length).getValues()[0].map(String);
    for (var i = 0; i < cols.length; i++) {
      if (have[i] && have[i] !== cols[i]) throw new Error('The "' + name + '" tab has a column "' + have[i] + '" where Blip expects "' + cols[i] + '". Fix the header row by hand, then connect again.');
    }
    sheet.getRange(1, 1, 1, cols.length).setValues([cols]).setFontWeight('bold');
    sheet.setFrozenRows(1);
    for (var c = 0; c < cols.length; c++) {
      if (plain.indexOf(c) < 0) sheet.getRange(1, c + 1, sheet.getMaxRows(), 1).setNumberFormat('@');
    }
  });
  if (doc && doc.length) {
    var s = ss.getSheetByName('schema') || ss.insertSheet('schema', ss.getNumSheets());
    s.clearContents();
    s.getRange(1, 1, doc.length, doc[0].length).setNumberFormat('@').setValues(doc);
    s.getRange(1, 1, 1, doc[0].length).setFontWeight('bold');
    s.setFrozenRows(1);
  }
}

function readAll(ss, tabs) {
  var tz = ss.getSpreadsheetTimeZone(), data = {};
  Object.keys(tabs).forEach(function (name) {
    var sheet = ss.getSheetByName(name), width = tabs[name].cols.length;
    if (!sheet || sheet.getLastRow() < 2) { data[name] = []; return; }
    width = Math.min(width, sheet.getMaxColumns());
    data[name] = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues().map(function (row) {
      return row.map(function (v) {
        if (!(v instanceof Date)) return v;
        // A cell someone typed as a date: hand it back in Blip's own spelling.
        var whole = Utilities.formatDate(v, tz, "yyyy-MM-dd'T'HH:mm:ss");
        return whole.slice(11) === '00:00:00' ? whole.slice(0, 10) : whole;
      });
    });
  });
  return data;
}

// Replace a reference tab's rows (everything under the header).
function rewrite(ss, name, values) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error('There is no "' + name + '" tab.');
  var width = values.length ? values[0].length : sheet.getLastColumn();
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, Math.max(width, sheet.getLastColumn())).clearContent();
  if (values.length) { asText(sheet, 2, values); sheet.getRange(2, 1, values.length, width).setValues(values); }
}

function append(ss, name, rows) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error('There is no "' + name + '" tab.');
  var width = rows[0].length, start = sheet.getLastRow() + 1;
  if (sheet.getMaxRows() < start + rows.length - 1) sheet.insertRowsAfter(sheet.getMaxRows(), start + rows.length - 1 - sheet.getMaxRows());
  asText(sheet, start, rows);
  sheet.getRange(start, 1, rows.length, width).setValues(rows);
}

// Rows added below the last formatted row are not plain text yet, and Sheets would turn a
// timestamp written there into a date. Format every column that holds only text first.
function asText(sheet, start, rows) {
  for (var c = 0; c < rows[0].length; c++) {
    var text = rows.every(function (r) { return typeof r[c] === 'string'; });
    if (text) sheet.getRange(start, c + 1, rows.length, 1).setNumberFormat('@');
  }
}
