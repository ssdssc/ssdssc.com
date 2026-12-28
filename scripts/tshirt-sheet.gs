/**
 * Keeps a Google Sheet the same as the T-shirt orders on ssdssc.com.
 * In the sheet: Extensions > Apps Script, paste all of this, save, reload the sheet,
 * then use the new "T-shirt orders" menu: "1. Get my key", then "2. Start".
 * Columns A to L are filled in by this script. Write your own notes from column M on.
 */
const FEED = "https://ssdssc.com/api/tshirt/orders";
const TAB = "T-shirt orders";
const COLUMNS = [["Order", "orderNo"], ["Time", "time"], ["Full name", "name"], ["Admission no.", "admission"], ["Grade", "grade"], ["Class", "class"],
  ["WhatsApp", "phone"], ["Size", "size"], ["Price", "price"], ["Payment", "payment"], ["Status", "status"], ["Bank slip", "slip"]];

function onOpen() {
  SpreadsheetApp.getUi().createMenu("T-shirt orders")
    .addItem("1. Get my key", "getKey").addItem("2. Start", "start").addSeparator().addItem("Update now", "update").addToUi();
}

/** Makes the secret key once and shows it, to be saved on the website as TSHIRT_SHEET_KEY. */
function getKey() {
  const store = PropertiesService.getScriptProperties();
  let key = store.getProperty("KEY");
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "");
    store.setProperty("KEY", key);
  }
  SpreadsheetApp.getUi().alert("Your secret key", "Save this in Vercel as TSHIRT_SHEET_KEY. Do not send it to anyone.\n\n" + key, SpreadsheetApp.getUi().ButtonSet.OK);
}

/** Updates now, then by itself every 5 minutes. */
function start() {
  update();
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === "update").forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("update").timeBased().everyMinutes(5).create();
  SpreadsheetApp.getActive().toast("The orders will now update by themselves every 5 minutes.", "Started");
}

function update() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return; // another update is running
  try {
    const key = PropertiesService.getScriptProperties().getProperty("KEY");
    if (!key) throw new Error('Use "1. Get my key" first.');
    const answer = UrlFetchApp.fetch(FEED, { headers: { Authorization: "Bearer " + key }, muteHttpExceptions: true });
    if (answer.getResponseCode() !== 200) throw new Error("The website did not give the orders (" + answer.getResponseCode() + "): " + answer.getContentText().slice(0, 200));
    fill(JSON.parse(answer.getContentText()).orders);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }
}

/** Each order keeps its own row, so notes beside it stay with it, even after sorting. Rows are never deleted. */
function fill(orders) {
  const book = SpreadsheetApp.getActive();
  let sheet = book.getSheetByName(TAB);
  if (!sheet) {
    sheet = book.insertSheet(TAB);
    sheet.setFrozenRows(1);
  }
  const last = COLUMNS.length;
  sheet.getRange(1, 1, 1, last).setValues([COLUMNS.map((c) => c[0])]).setFontWeight("bold");

  // The ' keeps what people typed as plain text: "=..." must never run as a formula, and +94... keeps its plus.
  const plain = (v) => (typeof v === "string" && v ? "'" + v : v);
  const link = (o) => {
    const cell = SpreadsheetApp.newRichTextValue().setText(o && o.slip ? "Open slip" : "");
    return [(o && o.slip ? cell.setLinkUrl(o.slip) : cell).build()];
  };
  const line = (o) => COLUMNS.slice(0, -1).map((c) => plain(o[c[1]]));
  const byNumber = new Map(orders.map((o) => [String(o.orderNo), o]));
  const lines = [], links = [];

  const used = sheet.getLastRow() - 1;
  if (used > 0) {
    const range = sheet.getRange(2, 1, used, last - 1);
    const formulas = range.getFormulas();
    range.getValues().forEach((old, i) => {
      const no = String(old[0]);
      const order = byNumber.get(no);
      if (order) lines.push(line(order));
      else {
        const kept = old.map((v, k) => formulas[i][k] || plain(v)); // a row of your own, or an order that is gone
        if (/^\d+$/.test(no)) kept[COLUMNS.findIndex((c) => c[1] === "status")] = "Deleted";
        lines.push(kept);
      }
      links.push(link(order));
    });
    lines.forEach((l) => byNumber.delete(String(l[0])));
  }
  byNumber.forEach((o) => { lines.push(line(o)); links.push(link(o)); });
  if (!lines.length) return;
  const missing = lines.length + 1 - sheet.getMaxRows();
  if (missing > 0) sheet.insertRowsAfter(sheet.getMaxRows(), missing);
  sheet.getRange(2, 1, lines.length, last - 1).setValues(lines);
  sheet.getRange(2, last, lines.length, 1).setRichTextValues(links);
}
