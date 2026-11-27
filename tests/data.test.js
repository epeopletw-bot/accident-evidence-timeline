import test from "node:test";
import assert from "node:assert/strict";
import { buildEventsCsv, csvCell, displayValue, isIsoDate, sortEvents } from "../src/data.js";

test("空值和只有空白的欄位一律標示為未記載；非空原文照留", () => {
  assert.equal(displayValue(""), "未記載");
  assert.equal(displayValue("   "), "未記載");
  assert.equal(displayValue(null), "未記載");
  assert.equal(displayValue("民國 115 年 3 月"), "民國 115 年 3 月");
});

test("排序日期只接受有效且完整的西元 YYYY-MM-DD", () => {
  assert.equal(isIsoDate("2026-06-11"), true);
  assert.equal(isIsoDate("2026-02-29"), false);
  assert.equal(isIsoDate("2026-6-11"), false);
  assert.equal(isIsoDate("民國115年6月11日"), false);
  assert.equal(isIsoDate(""), false);
});

test("明確日期按日排序，日期不明的事件維持原始順序並排在後面", () => {
  const events = [
    { id: "late", sortDate: "2026-06-12", order: 0 },
    { id: "unknown-a", sortDate: "", order: 1 },
    { id: "early", sortDate: "2026-06-10", order: 2 },
    { id: "unknown-b", sortDate: "未記載", order: 3 },
  ];
  assert.deepEqual(sortEvents(events).map((item) => item.id), ["early", "late", "unknown-a", "unknown-b"]);
});

test("CSV 正確處理逗號、雙引號和換行", () => {
  assert.equal(csvCell('引文,「A"B」\n第二行'), '"引文,「A""B」\n第二行"');
});

test("CSV 對試算表公式前綴加上文字前置符，防止匯出公式注入", () => {
  assert.equal(csvCell("=1+1"), "\"'=1+1\"");
  assert.equal(csvCell("  @SUM(A1:A2)"), "\"'  @SUM(A1:A2)\"");
  assert.equal(csvCell("一般文字"), "\"一般文字\"");
});

test("事件 CSV 含所有欄位，缺漏欄位輸出未記載", () => {
  const csv = buildEventsCsv({ caseNumber: "A-1", title: "測試案" }, [{
    order: 0,
    dateText: "",
    sortDate: "",
    description: "事件",
    evidenceReference: "",
    pageReference: "卷一第 3 頁",
    notes: "",
  }]);
  assert.match(csv, /案號/);
  assert.match(csv, /原始日期/);
  assert.match(csv, /證據引用/);
  assert.match(csv, /頁碼/);
  assert.match(csv, /"A-1","測試案","未記載","未記載","事件","未記載","卷一第 3 頁","未記載"/);
});
