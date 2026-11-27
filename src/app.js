import {
  MISSING_LABEL,
  STORAGE_KEY,
  blankState,
  buildEventsCsv,
  displayValue,
  isIsoDate,
  isMissing,
  sortEvents,
  validateImportedState,
} from "./data.js";

const $ = (selector) => document.querySelector(selector);
const caseList = $("#case-list");
const mainContent = $("#main-content");
const caseDialog = $("#case-dialog");
const eventDialog = $("#event-dialog");
const caseForm = $("#case-form");
const eventForm = $("#event-form");
const toast = $("#toast");

let state = loadState();
let selectedCaseId = state.cases[0]?.id ?? null;
let editingCaseId = null;
let editingEventId = null;
let toastTimer = null;
let activeSearch = "";

function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return blankState();
    const parsed = validateImportedState(JSON.parse(stored));
    return { schemaVersion: 1, cases: parsed.cases };
  } catch (error) {
    console.error("讀取本機資料失敗", error);
    return blankState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, cases: state.cases }));
    return true;
  } catch (error) {
    console.error("儲存本機資料失敗", error);
    showToast("無法儲存到此瀏覽器；請先匯出資料或檢查儲存空間。", true);
    return false;
  }
}

function showToast(message, warning = false) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.toggle("is-warning", warning);
  toast.classList.add("is-visible");
  toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 3200);
}

function element(tag, className = "", text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

function displayNode(value, className = "event-field-value") {
  const node = element("span", className, displayValue(value));
  if (isMissing(value)) node.classList.add("missing-value");
  return node;
}

function downloadFile(filename, contents, type) {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const link = element("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function safeFilename(value) {
  const cleaned = String(value || "案件").replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim();
  return cleaned.slice(0, 80) || "案件";
}

function currentCase() {
  return state.cases.find((item) => item.id === selectedCaseId) ?? null;
}

function renderCaseList() {
  caseList.replaceChildren();
  if (state.cases.length === 0) {
    caseList.append(element("p", "case-list-empty", "尚無案件。按右側「＋」開始建立。"));
    return;
  }
  for (const caseRecord of state.cases) {
    const button = element("button", `case-list-item${caseRecord.id === selectedCaseId ? " is-active" : ""}`);
    button.type = "button";
    button.setAttribute("aria-current", caseRecord.id === selectedCaseId ? "page" : "false");
    button.append(element("strong", "", caseRecord.title || caseRecord.caseNumber || "未命名案件"));
    const detail = caseRecord.caseNumber && caseRecord.title ? caseRecord.caseNumber : `${caseRecord.events.length} 筆時間軸紀錄`;
    button.append(element("span", "", detail));
    button.addEventListener("click", () => {
      selectedCaseId = caseRecord.id;
      activeSearch = "";
      render();
    });
    caseList.append(button);
  }
}

function appendMeta(container, label, value) {
  const item = element("div", "meta-item");
  item.append(element("span", "meta-label", label), displayNode(value, "meta-value"));
  container.append(item);
}

function appendEventField(grid, label, value) {
  const wrapper = element("div", "event-field");
  wrapper.append(element("span", "event-field-label", label), displayNode(value));
  grid.append(wrapper);
}

function renderTimeline(caseRecord, timelineNode, query = "") {
  timelineNode.replaceChildren();
  const normalizedQuery = query.trim().toLocaleLowerCase("zh-TW");
  const ordered = sortEvents(caseRecord.events);
  const visible = normalizedQuery
    ? ordered.filter((event) => [event.dateText, event.sortDate, event.description, event.evidenceReference, event.pageReference, event.notes, caseRecord.caseNumber, caseRecord.title]
      .some((value) => String(value ?? "").toLocaleLowerCase("zh-TW").includes(normalizedQuery)))
    : ordered;

  if (visible.length === 0) {
    const empty = element("div", "empty-state");
    empty.append(element("div", "empty-icon", normalizedQuery ? "⌕" : "＋"));
    empty.append(element("h2", "", normalizedQuery ? "找不到符合的紀錄" : "這個案件還沒有時間軸紀錄"));
    empty.append(element("p", "", normalizedQuery ? "試試其他關鍵字，或清除搜尋條件。" : "新增一筆紀錄，依卷證記載整理事件、日期、引用來源與頁碼。缺漏欄位會顯示「未記載」。"));
    if (!normalizedQuery) {
      const add = element("button", "button button-primary", "新增第一筆事件");
      add.type = "button";
      add.addEventListener("click", () => openEventDialog());
      empty.append(add);
    }
    timelineNode.append(empty);
    return;
  }

  for (const event of visible) {
    const card = element("article", "event-card");
    const top = element("div", "event-topline");
    const date = element("span", "event-date", displayValue(event.dateText));
    if (isMissing(event.dateText)) date.classList.add("missing-value");
    top.append(date);
    const actions = element("div", "event-actions");
    const edit = element("button", "text-action", "編輯");
    edit.type = "button";
    edit.setAttribute("aria-label", `編輯事件：${displayValue(event.description)}`);
    edit.addEventListener("click", () => openEventDialog(event));
    const remove = element("button", "text-action danger", "刪除");
    remove.type = "button";
    remove.setAttribute("aria-label", `刪除事件：${displayValue(event.description)}`);
    remove.addEventListener("click", () => deleteEvent(caseRecord, event));
    actions.append(edit, remove);
    top.append(actions);
    card.append(top);

    const description = element("p", "event-title", displayValue(event.description));
    if (isMissing(event.description)) description.classList.add("missing-value");
    card.append(description);

    const grid = element("div", "event-fields");
    appendEventField(grid, "排序用日期（僅依明確輸入排序）", isIsoDate(event.sortDate) ? event.sortDate : "");
    appendEventField(grid, "證據引用", event.evidenceReference);
    appendEventField(grid, "頁碼／位置", event.pageReference);
    card.append(grid);
    if (!isMissing(event.notes)) {
      const note = element("p", "event-note");
      note.append(element("strong", "", "備註　"), document.createTextNode(event.notes));
      card.append(note);
    }
    timelineNode.append(card);
  }
}

function renderEmptyWorkspace() {
  const card = element("section", "starter-card");
  card.append(element("p", "eyebrow", "卷證整理工作區"));
  card.append(element("h2", "", "把卷證資訊放回時間脈絡"));
  card.append(element("p", "", "建立案件後，逐筆記錄卷內日期、事件描述、證據引用與頁碼。缺漏保持缺漏，不會由系統補猜；所有資料僅儲存在目前瀏覽器。"));
  const features = element("div", "feature-list");
  for (const label of ["日期原文與明確排序日期分開", "案號、證據引用、頁碼逐筆留存", "缺漏欄位標示「未記載」", "JSON 備份與 CSV 清單匯出"]) {
    features.append(element("div", "feature-pill", `✓　${label}`));
  }
  const actions = element("div", "starter-actions");
  const create = element("button", "button button-primary", "建立第一個案件");
  create.type = "button";
  create.addEventListener("click", () => openCaseDialog());
  const demo = element("button", "button button-outline", "載入虛構示範資料");
  demo.type = "button";
  demo.addEventListener("click", loadDemoData);
  actions.append(create, demo);
  card.append(features, actions);
  mainContent.append(card);
}

function renderCaseWorkspace(caseRecord) {
  const wrap = element("div", "content-wrap");
  const heading = element("div", "page-heading");
  const headingCopy = element("div");
  headingCopy.append(element("p", "eyebrow", "案件時間軸"));
  headingCopy.append(element("h2", "", caseRecord.title || caseRecord.caseNumber || "未命名案件"));
  headingCopy.append(element("p", "subtitle", "依卷證所載整理；無法確認的內容留白並標示，不補入推論。"));
  const actions = element("div", "heading-actions");
  const editCase = element("button", "button button-outline", "編輯案件");
  editCase.type = "button";
  editCase.addEventListener("click", () => openCaseDialog(caseRecord));
  const deleteCaseButton = element("button", "button button-quiet", "刪除案件");
  deleteCaseButton.type = "button";
  deleteCaseButton.addEventListener("click", () => deleteCase(caseRecord));
  actions.append(editCase, deleteCaseButton);
  heading.append(headingCopy, actions);
  wrap.append(heading);

  const meta = element("section", "case-meta");
  appendMeta(meta, "案號", caseRecord.caseNumber);
  appendMeta(meta, "案件名稱", caseRecord.title);
  appendMeta(meta, "時間軸紀錄", `${caseRecord.events.length} 筆`);
  wrap.append(meta);

  const callout = element("div", "callout");
  callout.textContent = "排序規則：只有填入可確認的「排序用日期」才會依日期排序；原始日期文字不會被換算。未填欄位統一顯示「未記載」。";
  wrap.append(callout);

  const toolbar = element("div", "content-toolbar");
  const countHeading = element("h3", "", "時間軸");
  countHeading.append(element("span", "event-count", `${caseRecord.events.length} 筆`));
  const tools = element("div", "toolbar-tools");
  const search = element("input", "search-input");
  search.type = "search";
  search.placeholder = "搜尋事件、引用或頁碼";
  search.setAttribute("aria-label", "搜尋事件、引用或頁碼");
  search.value = activeSearch;
  const addEvent = element("button", "button button-primary", "＋ 新增事件");
  addEvent.type = "button";
  addEvent.addEventListener("click", () => openEventDialog());
  tools.append(search, addEvent);
  toolbar.append(countHeading, tools);
  wrap.append(toolbar);

  const timeline = element("div", "timeline");
  renderTimeline(caseRecord, timeline, activeSearch);
  search.addEventListener("input", () => {
    activeSearch = search.value;
    renderTimeline(caseRecord, timeline, activeSearch);
  });
  wrap.append(timeline);
  mainContent.append(wrap);
}

function render() {
  renderCaseList();
  mainContent.replaceChildren();
  const hasCase = Boolean(currentCase());
  $("#export-json-button").disabled = state.cases.length === 0;
  $("#export-csv-button").disabled = !hasCase;
  $("#print-button").disabled = !hasCase;
  if (!hasCase) renderEmptyWorkspace();
  else renderCaseWorkspace(currentCase());
}

function openCaseDialog(caseRecord = null) {
  editingCaseId = caseRecord?.id ?? null;
  $("#case-dialog-title").textContent = editingCaseId ? "編輯案件" : "新增案件";
  $("#case-title-input").value = caseRecord?.title ?? "";
  $("#case-number-input").value = caseRecord?.caseNumber ?? "";
  caseDialog.showModal();
  $("#case-title-input").focus();
}

function openEventDialog(event = null) {
  editingEventId = event?.id ?? null;
  $("#event-dialog-title").textContent = editingEventId ? "編輯事件" : "新增事件";
  $("#event-description").value = event?.description ?? "";
  $("#event-date-text").value = event?.dateText ?? "";
  $("#event-sort-date").value = isIsoDate(event?.sortDate) ? event.sortDate : "";
  $("#event-evidence").value = event?.evidenceReference ?? "";
  $("#event-page").value = event?.pageReference ?? "";
  $("#event-notes").value = event?.notes ?? "";
  eventDialog.showModal();
  $("#event-description").focus();
}

function rawFormValue(formData, name) {
  return String(formData.get(name) ?? "");
}

caseForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const formData = new FormData(caseForm);
  if (editingCaseId) {
    const existing = state.cases.find((item) => item.id === editingCaseId);
    if (!existing) return;
    existing.title = rawFormValue(formData, "title");
    existing.caseNumber = rawFormValue(formData, "caseNumber");
    existing.updatedAt = new Date().toISOString();
  } else {
    const created = {
      id: newId(),
      title: rawFormValue(formData, "title"),
      caseNumber: rawFormValue(formData, "caseNumber"),
      events: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    state.cases.push(created);
    selectedCaseId = created.id;
  }
  caseDialog.close();
  const saved = saveState();
  render();
  if (saved) showToast("案件已儲存在這個瀏覽器。請記得匯出備份。");
});

eventForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const caseRecord = currentCase();
  if (!caseRecord) return;
  const formData = new FormData(eventForm);
  const updatedFields = {
    description: rawFormValue(formData, "description"),
    dateText: rawFormValue(formData, "dateText"),
    sortDate: rawFormValue(formData, "sortDate"),
    evidenceReference: rawFormValue(formData, "evidenceReference"),
    pageReference: rawFormValue(formData, "pageReference"),
    notes: rawFormValue(formData, "notes"),
  };
  if (editingEventId) {
    const existing = caseRecord.events.find((item) => item.id === editingEventId);
    if (!existing) return;
    Object.assign(existing, updatedFields, { updatedAt: new Date().toISOString() });
  } else {
    caseRecord.events.push({
      id: newId(),
      ...updatedFields,
      order: Math.max(-1, ...caseRecord.events.map((item) => Number.isFinite(item.order) ? item.order : -1)) + 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    caseRecord.updatedAt = new Date().toISOString();
  }
  eventDialog.close();
  activeSearch = "";
  const saved = saveState();
  render();
  if (saved) showToast("事件已儲存在這個瀏覽器。");
});

function deleteEvent(caseRecord, event) {
  if (!confirm(`確定刪除這筆事件？\n\n${displayValue(event.description)}\n\n此操作無法復原；建議先匯出備份。`)) return;
  caseRecord.events = caseRecord.events.filter((item) => item.id !== event.id);
  caseRecord.updatedAt = new Date().toISOString();
  const saved = saveState();
  render();
  if (saved) showToast("事件已刪除。");
}

function deleteCase(caseRecord) {
  if (!confirm(`確定刪除案件「${caseRecord.title || caseRecord.caseNumber || "未命名案件"}」及其 ${caseRecord.events.length} 筆事件？\n\n此操作無法復原；建議先匯出 JSON 備份。`)) return;
  state.cases = state.cases.filter((item) => item.id !== caseRecord.id);
  selectedCaseId = state.cases[0]?.id ?? null;
  activeSearch = "";
  const saved = saveState();
  render();
  if (saved) showToast("案件與其事件已刪除。");
}

function loadDemoData() {
  const demoCase = {
    id: newId(),
    title: "示範案件（全部為虛構資料）",
    caseNumber: "示範案號（虛構）",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    events: [
      {
        id: newId(), order: 0, dateText: "2026 年 6 月 11 日（虛構）", sortDate: "2026-06-11",
        description: "【虛構示例】卷內文件記載一筆事件，僅示範欄位呈現。",
        evidenceReference: "示範卷證 A", pageReference: "第 3 頁（虛構）", notes: "所有文字均為虛構，不代表真實案件。",
      },
      {
        id: newId(), order: 1, dateText: "", sortDate: "",
        description: "【虛構示例】此筆刻意留空日期、證據引用與頁碼，示範缺漏標示。",
        evidenceReference: "", pageReference: "", notes: "系統不會替空白欄位推測內容。",
      },
      {
        id: newId(), order: 2, dateText: "日期僅載明 6 月（示範原文）", sortDate: "",
        description: "【虛構示例】原始日期文字照輸入保留；排序用日期未填。",
        evidenceReference: "示範卷證 B", pageReference: "", notes: "不會將月份自行換算成完整日期。",
      },
    ],
  };
  state.cases.push(demoCase);
  selectedCaseId = demoCase.id;
  activeSearch = "";
  const saved = saveState();
  render();
  if (saved) showToast("已加入虛構示範資料，可在案件列表刪除。");
}

$("#new-case-button").addEventListener("click", () => openCaseDialog());
$("#export-json-button").addEventListener("click", () => {
  const snapshot = { schemaVersion: 1, exportedAt: new Date().toISOString(), cases: state.cases };
  downloadFile(`卷證時序_備份_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(snapshot, null, 2), "application/json;charset=utf-8");
  showToast("JSON 備份檔已下載；請自行妥善保管。");
});
$("#export-csv-button").addEventListener("click", () => {
  const caseRecord = currentCase();
  if (!caseRecord) return;
  const csv = "\uFEFF" + buildEventsCsv(caseRecord, caseRecord.events);
  downloadFile(`卷證時序_${safeFilename(caseRecord.caseNumber || caseRecord.title)}.csv`, csv, "text/csv;charset=utf-8");
  showToast("目前案件的 CSV 清單已下載。");
});
$("#print-button").addEventListener("click", () => {
  if (activeSearch) {
    activeSearch = "";
    render();
  }
  window.print();
});
$("#import-json-button").addEventListener("click", () => $("#import-json-input").click());
$("#import-json-input").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  try {
    const imported = validateImportedState(JSON.parse(await file.text()));
    const count = imported.cases.length;
    if (count === 0) {
      showToast("這份 JSON 沒有可匯入的案件。", true);
      return;
    }
    if (!confirm(`將匯入 ${count} 個案件及其事件，並新增到目前資料中；不會覆蓋現有案件。繼續嗎？`)) return;
    const copies = imported.cases.map((record, caseIndex) => ({
      id: newId(),
      title: record.title ?? "",
      caseNumber: record.caseNumber ?? "",
      createdAt: record.createdAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      events: record.events.map((item, eventIndex) => ({
        id: newId(),
        dateText: item.dateText ?? "",
        sortDate: item.sortDate ?? "",
        description: item.description ?? "",
        evidenceReference: item.evidenceReference ?? "",
        pageReference: item.pageReference ?? "",
        notes: item.notes ?? "",
        order: Number.isFinite(item.order) ? item.order : eventIndex,
        createdAt: item.createdAt ?? new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })),
    }));
    state.cases.push(...copies);
    selectedCaseId = copies[0].id;
    activeSearch = "";
    const saved = saveState();
    render();
    if (saved) showToast(`已新增匯入 ${count} 個案件。`);
  } catch (error) {
    console.error("匯入 JSON 失敗", error);
    showToast(error instanceof SyntaxError ? "無法讀取 JSON；請確認檔案格式。" : error.message || "匯入失敗。", true);
  } finally {
    event.target.value = "";
  }
});

for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => document.getElementById(button.dataset.close)?.close());
}
for (const dialog of [caseDialog, eventDialog]) {
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

if (state.cases.length > 0) selectedCaseId = state.cases[0].id;
render();
