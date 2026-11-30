/**
 * 月末 残高・明細管理 (zandaka) 用 GAS v3 - 双方向同期版
 *
 * 特徴:
 *  - スプレッドシートのセルが正本。Web は開くたびにセルから読み込むので、
 *    シート側で編集した内容 (残高・メモ・明細の行) がそのまま Web に反映される
 *  - Web で保存すると、その月の行を months / items シートに書き直す
 *
 * シート構成 (初回アクセス時に自動作成):
 *  - months: month | prevBalance | currBalance | extraExpense | extraIncome | memo | savedAt
 *      1か月 = 1行
 *  - items: month | date | title | amount
 *      1明細 = 1行。行の追加・編集・削除がそのまま Web に反映される
 *  - config: key | value (Gemini API キー)
 *
 * 差し替え手順:
 *  1. スプレッドシート > 拡張機能 > Apps Script を開く
 *  2. 既存コードを全て消し、このコードを貼る
 *  3. デプロイ > デプロイを管理 > 既存のデプロイを編集 (鉛筆アイコン)
 *     > バージョンで「新バージョン」を選んで デプロイ
 *     ※ 新しいデプロイを作ると URL が変わるので、必ず既存デプロイを更新すること
 */

var MONTHS_SHEET = 'months';
var ITEMS_SHEET = 'items';
var CONFIG_SHEET = 'config';
var MONTHS_HEADERS = ['month', 'prevBalance', 'currBalance', 'extraExpense', 'extraIncome', 'memo', 'savedAt'];
var ITEMS_HEADERS = ['month', 'date', 'title', 'amount'];

function doGet() {
  return jsonOut_({ ok: true, app: 'zandaka', version: 3 });
}

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents || '{}');
    var action = payload.action || '';
    var result;
    if (action === 'loadAll') result = loadAll_();
    else if (action === 'saveMonth') result = saveMonth_(payload.data || {});
    else if (action === 'deleteMonth') result = deleteMonth_(payload.month || '');
    else if (action === 'saveApiKey') result = saveApiKey_(payload.apiKey || '');
    else throw new Error('unknown action: ' + action);
    result.ok = true;
    return jsonOut_(result);
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message || err) });
  }
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sh;
}

function numOrEmpty_(v) {
  if (v === '' || v == null) return '';
  var n = Number(v);
  return isNaN(n) ? '' : n;
}

function numOrZero_(v) {
  var n = Number(v);
  return isNaN(n) ? 0 : n;
}

function loadAll_() {
  var msh = ensureSheet_(MONTHS_SHEET, MONTHS_HEADERS);
  var ish = ensureSheet_(ITEMS_SHEET, ITEMS_HEADERS);
  var months = {};

  var mLast = msh.getLastRow();
  if (mLast >= 2) {
    var mvals = msh.getRange(2, 1, mLast - 1, MONTHS_HEADERS.length).getValues();
    for (var i = 0; i < mvals.length; i++) {
      var ym = String(mvals[i][0] || '');
      if (!ym) continue;
      months[ym] = {
        month: ym,
        prevBalance: numOrEmpty_(mvals[i][1]),
        currBalance: numOrEmpty_(mvals[i][2]),
        extraExpense: numOrZero_(mvals[i][3]),
        extraIncome: numOrZero_(mvals[i][4]),
        memo: String(mvals[i][5] || ''),
        savedAt: numOrZero_(mvals[i][6]),
        items: []
      };
    }
  }

  var iLast = ish.getLastRow();
  if (iLast >= 2) {
    var ivals = ish.getRange(2, 1, iLast - 1, ITEMS_HEADERS.length).getValues();
    for (var j = 0; j < ivals.length; j++) {
      var iym = String(ivals[j][0] || '');
      if (!iym) continue;
      if (!months[iym]) {
        // items だけに存在する月も帳簿として復元する
        months[iym] = { month: iym, prevBalance: '', currBalance: '', extraExpense: 0, extraIncome: 0, memo: '', savedAt: 0, items: [] };
      }
      months[iym].items.push({
        date: String(ivals[j][1] || ''),
        title: String(ivals[j][2] || ''),
        amount: numOrZero_(ivals[j][3])
      });
    }
  }

  var apiKey = getConfig_('apiKey');
  return { months: months, hasApiKey: !!apiKey, apiKey: apiKey || '' };
}

function saveMonth_(data) {
  if (!data || !data.month) throw new Error('data.month is required');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var ym = String(data.month);
    var msh = ensureSheet_(MONTHS_SHEET, MONTHS_HEADERS);
    var row = findRowByMonth_(msh, ym);
    var values = [[
      ym,
      data.prevBalance === '' || data.prevBalance == null ? '' : numOrZero_(data.prevBalance),
      data.currBalance === '' || data.currBalance == null ? '' : numOrZero_(data.currBalance),
      numOrZero_(data.extraExpense),
      numOrZero_(data.extraIncome),
      String(data.memo || ''),
      Number(data.savedAt) || Date.now()
    ]];
    if (row > 0) msh.getRange(row, 1, 1, MONTHS_HEADERS.length).setValues(values);
    else msh.appendRow(values[0]);

    // items はその月分を全て消してから書き直す
    var ish = ensureSheet_(ITEMS_SHEET, ITEMS_HEADERS);
    deleteRowsByMonth_(ish, ym);
    var items = data.items || [];
    if (items.length) {
      var rows = [];
      for (var i = 0; i < items.length; i++) {
        rows.push([ym, String(items[i].date || ''), String(items[i].title || ''), numOrZero_(items[i].amount)]);
      }
      ish.getRange(ish.getLastRow() + 1, 1, rows.length, ITEMS_HEADERS.length).setValues(rows);
    }
    return { saved: ym };
  } finally {
    lock.releaseLock();
  }
}

function deleteMonth_(ym) {
  if (!ym) throw new Error('month is required');
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var msh = ensureSheet_(MONTHS_SHEET, MONTHS_HEADERS);
    var row = findRowByMonth_(msh, String(ym));
    if (row > 0) msh.deleteRow(row);
    var ish = ensureSheet_(ITEMS_SHEET, ITEMS_HEADERS);
    deleteRowsByMonth_(ish, String(ym));
    return { deleted: String(ym) };
  } finally {
    lock.releaseLock();
  }
}

function findRowByMonth_(sh, ym) {
  var last = sh.getLastRow();
  if (last < 2) return -1;
  var col = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = 0; i < col.length; i++) {
    if (String(col[i][0]) === ym) return i + 2;
  }
  return -1;
}

function deleteRowsByMonth_(sh, ym) {
  var last = sh.getLastRow();
  if (last < 2) return;
  var col = sh.getRange(2, 1, last - 1, 1).getValues();
  for (var i = col.length - 1; i >= 0; i--) {
    if (String(col[i][0]) === ym) sh.deleteRow(i + 2);
  }
}

function saveApiKey_(apiKey) {
  setConfig_('apiKey', String(apiKey || '').trim());
  return { saved: 'apiKey' };
}

function getConfig_(key) {
  var sh = ensureSheet_(CONFIG_SHEET, ['key', 'value']);
  var last = sh.getLastRow();
  if (last < 2) return '';
  var values = sh.getRange(2, 1, last - 1, 2).getValues();
  for (var i = 0; i < values.length; i++) {
    if (String(values[i][0]) === key) return String(values[i][1] || '');
  }
  return '';
}

function setConfig_(key, value) {
  var sh = ensureSheet_(CONFIG_SHEET, ['key', 'value']);
  var last = sh.getLastRow();
  if (last >= 2) {
    var values = sh.getRange(2, 1, last - 1, 2).getValues();
    for (var i = 0; i < values.length; i++) {
      if (String(values[i][0]) === key) {
        sh.getRange(i + 2, 2).setValue(value);
        return;
      }
    }
  }
  sh.appendRow([key, value]);
}
