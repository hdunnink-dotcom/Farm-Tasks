import { NOT_IN_BUDGET } from "@workspace/planner-rules";

/** The rules for reading and filling the budget sheet, with no calls to Google. */

export type Cell = string | number | boolean | null | undefined;
export type Rows = Cell[][];

const text = (cell: Cell) => String(cell ?? "").trim();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The id in a Google Sheets link, or an id on its own. */
export function sheetId(value: string): string | null {
  const id = /\/d\/([\w-]{20,})/.exec(value)?.[1] ?? value.trim();
  return /^[\w-]{20,}$/.test(id) ? id : null;
}

/** A date as Sheets stores it: days since 30 December 1899. */
export function dateSerial(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / 86_400_000 + 25_569;
}

export const serialDate = (serial: number) => new Date((Math.floor(serial) - 25_569) * 86_400_000).toISOString().slice(0, 10);
const serialMonth = (serial: number) => serialDate(serial).slice(0, 7);

/** The budget year runs March to February and is named after its March. */
export function budgetYear(month: string): number {
  const [year, number] = month.split("-").map(Number) as [number, number];
  return number >= 3 ? year : year - 1;
}

export type StaffRow = { name: string; rate: number | null; contractor: boolean; email: string; getsSummary: boolean; getsSmartly: boolean };

/**
 * The staff list: name, rate, usual hours, notes, email, up to the first gap.
 * "Contractor", "month summary" and "Smartly" in the notes say what a person is and gets.
 */
export function parseStaff(rows: Rows): StaffRow[] {
  const staff: StaffRow[] = [];
  for (const row of rows) {
    const name = text(row[0]);
    if (!name) break;
    const rate = typeof row[1] === "number" ? row[1] : null;
    const notes = `${text(row[2])} ${text(row[3])}`;
    const email = text(row[4]);
    staff.push({
      name, rate, contractor: /\bcontractors?\b/i.test(notes), email: email.includes("@") ? email : "",
      // Everyone's pay is in the summary, so nobody on the crew can get it by a slip in the notes.
      getsSummary: rate === null && /\bsummary\b/i.test(notes), getsSmartly: rate === null && /\bsmartly\b/i.test(notes),
    });
  }
  return staff;
}

export function staffFor(name: string, staff: StaffRow[]): StaffRow | undefined {
  const full = name.trim().toLowerCase();
  const first = full.split(/\s+/)[0];
  return staff.find((row) => row.name.toLowerCase() === full) ?? staff.find((row) => row.name.toLowerCase() === first);
}

export type RowEntry = { name: string; date: string; hours: number; category: string; activity: string; note: string; taskId: string; taskTitle: string; location: string };

/** Date, Name, Project, Activity, Worked Hours, Notes. */
export function monthRows(entries: RowEntry[]): Rows {
  return entries.filter((entry) => !NOT_IN_BUDGET.includes(entry.category)).map((entry) => {
    const job = entry.taskId.startsWith("other-") ? "" : [entry.location, entry.taskTitle].filter(Boolean).join(": ");
    return [dateSerial(entry.date) + 0.5, entry.name, entry.category, entry.activity, entry.hours, [job, entry.note].filter(Boolean).join(". ")];
  });
}

const blank = (row: Cell[]) => row.every((cell) => text(cell) === "");
const sameRow = (a: Cell[] | undefined, b: Cell[] | undefined) => Boolean(a && b) && [0, 1, 2, 3, 4, 5].every((column) => (a![column] ?? "") === (b![column] ?? ""));

/** The sheet's rows with one month replaced, by date then name, and the first row that is different. */
export function mergeMonth(existing: Rows, month: string, fresh: Rows): { rows: Rows; firstChanged: number; removed: number } {
  const filled = existing.filter((row) => !blank(row));
  if (filled.some((row) => typeof row[0] !== "number")) throw new Error("The budget sheet has a row of hours without a proper date. Fix it there first.");
  const kept = filled.filter((row) => serialMonth(row[0] as number) !== month);
  const rows = [...kept, ...fresh].sort((a, b) => (a[0] as number) - (b[0] as number) || (text(a[1]) < text(b[1]) ? -1 : text(a[1]) > text(b[1]) ? 1 : 0));
  let firstChanged = 0;
  while (firstChanged < rows.length && sameRow(existing[firstChanged], rows[firstChanged])) firstChanged += 1;
  return { rows, firstChanged, removed: filled.length - kept.length };
}

/** Hours the sheet already has for a month, by the name in the staff list. */
export function monthHoursByName(rows: Rows, month: string, staff: StaffRow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    if (typeof row[0] !== "number" || typeof row[4] !== "number" || serialMonth(row[0]) !== month) continue;
    const name = staffFor(text(row[1]), staff)?.name ?? text(row[1]);
    totals.set(name, (totals.get(name) ?? 0) + row[4]);
  }
  return totals;
}

/** Categories missing from the sheet's own list, so their hours would land under Unmapped. */
export function unmappedCategories(categories: string[], map: Rows): string[] {
  const known = new Set(map.map((row) => text(row[0]).toLowerCase()).filter(Boolean));
  return [...new Set(categories)].filter((name) => name && !NOT_IN_BUDGET.includes(name) && !known.has(name.toLowerCase()));
}

export type BudgetLine = { name: string; budget: number | null; actual: number };

/** Budget and actual hours per category for a month, or null when the sheet is set to another year. */
export function budgetTotals(top: Rows, month: string): BudgetLine[] | null {
  const year = top.find((row) => /^budget year starts$/i.test(text(row[0])))?.slice(1).find((cell) => typeof cell === "number") as number | undefined;
  if (year === undefined || serialMonth(year) !== `${budgetYear(month)}-03`) return null;
  const header = top.find((row) => /^category$/i.test(text(row[0])));
  const column = header?.findIndex((cell, index) => index >= 2 && (typeof cell === "number" ? serialMonth(cell) === month : text(cell).slice(0, 3) === MONTHS[Number(month.slice(5)) - 1])) ?? -1;
  if (column < 0) return null;
  const lines = new Map<string, BudgetLine>();
  for (const row of top) {
    const name = /^(.+)\sTOTAL$/i.exec(text(row[0]))?.[1]?.trim();
    if (!name || /^grand$/i.test(name)) continue;
    const line = lines.get(name) ?? { name, budget: null, actual: 0 };
    const value = typeof row[column] === "number" ? row[column] : 0;
    if (/^budget$/i.test(text(row[1]))) line.budget = value;
    if (/^actual$/i.test(text(row[1]))) line.actual = value;
    lines.set(name, line);
  }
  return [...lines.values()].filter((line) => line.budget || line.actual);
}

export type InvoiceMatch = { status: "matches" | "differs" | "none"; amount: number; hours: number | null; files: string[] };
const GST = 1.15;
const money = (cell: Cell) => typeof cell === "number" ? cell : Number(text(cell).replace(/[$,\s]/g, "") || NaN);

/** A contractor's invoices for a month in the Invoice Log, against what their hours come to. */
export function invoiceFor(log: Rows, name: string, month: string, expected: number): InvoiceMatch {
  const period = `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`.toLowerCase();
  // The period can be typed or a date shown as "Dec 2026".
  const inMonth = (cell: Cell) => typeof cell === "number" ? serialMonth(cell) === month : text(cell).toLowerCase() === period;
  const rows = log.filter((row) => text(row[6]).toLowerCase() === name.toLowerCase() && inMonth(row[11]) && Number.isFinite(money(row[3])));
  if (!rows.length) return { status: "none", amount: 0, hours: null, files: [] };
  const amount = Math.round(rows.reduce((sum, row) => sum + money(row[3]), 0) * 100) / 100;
  const hours = rows.map((row) => /(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\b/i.exec(text(row[4]))?.[1]).map((value) => value === undefined ? null : Number(value));
  const near = (target: number) => Math.abs(amount - target) < 1;
  return {
    status: near(expected) || near(expected * GST) ? "matches" : "differs", amount,
    hours: hours.some((value) => value === null) ? null : hours.reduce<number>((sum, value) => sum + value!, 0),
    files: rows.map((row) => text(row[9])).filter(Boolean),
  };
}

export const LABOUR_HOURS_HEADER = "Own labour hours";
export const LABOUR_COST_HEADER = "Own labour cost";

/** Types of work whose budget line has another name. */
const LINE_NAMES: Readonly<Record<string, string>> = { "new fencing and yards": "fencing" };
/** Work outside Projects that has its own project line. */
const PROJECT_WORK: ReadonlyArray<{ category: string; types?: readonly string[]; line: string }> = [
  { category: "Firewood", line: "firewood" },
  { category: "Gullies & Natives", types: ["Planting", "Guards, mats and stakes", "Survival check and replacements"], line: "tree planting" },
];

/** "Fencing (carry-over)" and "Tree planting 2027" as plain names. */
const lineName = (value: string) => value.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/\b20\d\d\b/g, " ").replace(/\s+/g, " ").trim();

function projectLine(category: string, activity: string): string | null {
  if (category === "Projects") return LINE_NAMES[activity.toLowerCase()] ?? lineName(activity);
  return PROJECT_WORK.find((work) => work.category === category && (!work.types || work.types.includes(activity)))?.line ?? null;
}

const PROJECT_LINES = ["fencing", "driveways", "wetland and water security", "solar farm", "digger work", "silvopasture trial", "meat venture", "pommeau", "equipment", "firewood", "tree planting"];

export type LabourCells = { columns: { hours: number; cost: number }; cells: Array<{ row: number; hours: number; cost: number }>; noLine: string[] };

/**
 * Own hours and their cost for each project line of the budget year. Null when
 * the tab doesn't have the two columns. Row and column numbers start at 0.
 */
export function labourCells(tab: Rows, work: Array<{ category: string; activity: string; hours: number; cost: number | null }>): LabourCells | null {
  const headerRow = tab.findIndex((row) => row.some((cell) => text(cell).toLowerCase() === LABOUR_HOURS_HEADER.toLowerCase()));
  if (headerRow < 0) return null;
  const header = tab[headerRow]!.map((cell) => text(cell).toLowerCase());
  const columns = { hours: header.indexOf(LABOUR_HOURS_HEADER.toLowerCase()), cost: header.indexOf(LABOUR_COST_HEADER.toLowerCase()) };
  if (columns.cost < 0) return null;
  const totals = new Map<string, { hours: number; cost: number; label: string }>();
  for (const item of work) {
    const line = projectLine(item.category, item.activity);
    if (line === null) continue;
    const total = totals.get(line) ?? { hours: 0, cost: 0, label: item.activity || `${item.category}, no type of work` };
    totals.set(line, { ...total, hours: total.hours + item.hours, cost: total.cost + (item.cost ?? 0) });
  }
  const cells: LabourCells["cells"] = [];
  tab.forEach((row, index) => {
    // Lines set in with a space are parts of the project above them.
    if (index <= headerRow || /^\s/.test(String(row[0] ?? ""))) return;
    const name = lineName(text(row[0]));
    const total = totals.get(name);
    if (!total && !PROJECT_LINES.includes(name)) return;
    totals.delete(name);
    cells.push({ row: index, hours: total?.hours ?? 0, cost: Math.round((total?.cost ?? 0) * 100) / 100 });
  });
  return { columns, cells, noLine: [...totals.values()].map((total) => total.label) };
}
