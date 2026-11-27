export const MISSING_LABEL = "未記載";
export const STORAGE_KEY = "accident-evidence-timeline:v1";

export function isMissing(value) {
  return value == null || String(value).trim() === "";
}

export function displayValue(value) {
  return isMissing(value) ? MISSING_LABEL : String(value);
}

export function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function sortEvents(events) {
  return events
    .map((event, index) => ({ event, index }))
    .sort((left, right) => {
      const aDate = isIsoDate(left.event.sortDate) ? left.event.sortDate : "";
      const bDate = isIsoDate(right.event.sortDate) ? right.event.sortDate : "";
      if (aDate && bDate && aDate !== bDate) return aDate.localeCompare(bDate);
      if (aDate && !bDate) return -1;
      if (bDate && !aDate) return 1;
      const aOrder = Number.isFinite(left.event.order) ? left.event.order : left.index;
      const bOrder = Number.isFinite(right.event.order) ? right.event.order : right.index;
      return aOrder - bOrder || left.index - right.index;
    })
    .map(({ event }) => event);
}

function neutralizeSpreadsheetFormula(value) {
  const text = String(value ?? "");
  return /^[\t\r ]*[=+\-@]/.test(text) ? `'${text}` : text;
}

export function csvCell(value) {
  const safe = neutralizeSpreadsheetFormula(value);
  return `"${safe.replaceAll('"', '""')}"`;
}

export function buildEventsCsv(caseRecord, events) {
  const headers = ["案號", "案件名稱", "原始日期", "排序日期", "事件說明", "證據引用", "頁碼", "備註"];
  const rows = sortEvents(events).map((event) => [
    caseRecord.caseNumber,
    caseRecord.title,
    event.dateText,
    event.sortDate,
    event.description,
    event.evidenceReference,
    event.pageReference,
    event.notes,
  ].map((value) => isMissing(value) ? MISSING_LABEL : value));
  return [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function blankState() {
  return { schemaVersion: 1, cases: [] };
}

export function validateImportedState(value) {
  if (!value || typeof value !== "object" || !Array.isArray(value.cases)) {
    throw new Error("檔案格式不正確：找不到 cases 案件清單。");
  }
  for (const caseRecord of value.cases) {
    if (!caseRecord || typeof caseRecord !== "object" || !Array.isArray(caseRecord.events)) {
      throw new Error("檔案格式不正確：案件缺少 events 事件清單。");
    }
    for (const field of ["id", "caseNumber", "title"]) {
      if (caseRecord[field] != null && typeof caseRecord[field] !== "string") {
        throw new Error(`檔案格式不正確：案件欄位 ${field} 必須是文字。`);
      }
    }
    for (const event of caseRecord.events) {
      if (!event || typeof event !== "object") throw new Error("檔案格式不正確：事件資料無效。");
      for (const field of ["id", "dateText", "sortDate", "description", "evidenceReference", "pageReference", "notes"]) {
        if (event[field] != null && typeof event[field] !== "string") {
          throw new Error(`檔案格式不正確：事件欄位 ${field} 必須是文字。`);
        }
      }
    }
  }
  return value;
}
