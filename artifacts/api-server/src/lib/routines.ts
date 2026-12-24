import { NOT_IN_BUDGET } from "@workspace/planner-rules";
import type { MonthEntry } from "./month-check";
import { monthEntries } from "./months";
import { masterSheet } from "./spray-sheet";

/** Work the farm does again and again, from the hours and the work log. */
export type Routine = {
  name: string; category: string; place: string; times: number;
  /** Usual days from one time to the next. */
  gapDays: number | null;
  months: string[];
  /** Usual hours each time, everyone together. The work log has none. */
  hours: number | null;
  lastDone: string;
  from: "Hours" | "Work log";
};

const TAB = "Routines";
const TITLE = "ROUTINES";
const FIRST_ROW = 4;
const HEADER = ["Routine", "Main category", "Block / area", "Times done", "Usual gap (days)", "Months", "Usual hours each time (all people)", "Last done", "From", "Your notes"];
const COLUMNS = HEADER.length;
/** Days this close together are one time. */
const SAME_TIME_DAYS = 3;
const MIN_TIMES = 2;
const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const quarter = (hours: number) => Math.round(hours * 4) / 4;
const keyOf = (name: string, place: string) => `${name}|${place}`.trim().toLowerCase().replace(/\s+/g, " ");

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

function toRoutine(base: Pick<Routine, "name" | "category" | "place" | "from">, days: Map<string, number>): Routine | null {
  const times: Array<{ start: string; end: string; hours: number }> = [];
  for (const [date, hours] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const last = times.at(-1);
    if (last && Date.parse(date) - Date.parse(last.end) <= SAME_TIME_DAYS * DAY) { last.end = date; last.hours += hours; }
    else times.push({ start: date, end: date, hours });
  }
  if (times.length < MIN_TIMES) return null;
  const gap = median(times.slice(1).map((time, index) => (Date.parse(time.start) - Date.parse(times[index]!.start)) / DAY));
  const months = new Set([...days.keys()].map((date) => Number(date.slice(5, 7)) - 1));
  return {
    ...base, times: times.length, gapDays: gap === null ? null : Math.round(gap), months: MONTHS.filter((_name, index) => months.has(index)),
    hours: base.from === "Hours" ? quarter(median(times.map((time) => time.hours))!) : null, lastDone: times.at(-1)!.end,
  };
}

/** Work log rows are date, block, job, done by, status. */
export function buildRoutines(entries: MonthEntry[], workLog: string[][]): Routine[] {
  const groups = new Map<string, { base: Pick<Routine, "name" | "category" | "place" | "from">; days: Map<string, number> }>();
  const add = (base: Pick<Routine, "name" | "category" | "place" | "from">, date: string, hours: number) => {
    const key = `${base.from}|${base.category}|${keyOf(base.name, base.place)}`;
    const group = groups.get(key) ?? { base, days: new Map<string, number>() };
    group.days.set(date, (group.days.get(date) ?? 0) + hours);
    groups.set(key, group);
  };
  for (const entry of entries) {
    if (NOT_IN_BUDGET.includes(entry.category) || !entry.activity) continue;
    add({ name: entry.activity, category: entry.category, place: entry.location, from: "Hours" }, entry.date, entry.hours);
  }
  for (const [date = "", block = "", job = "", , status = ""] of workLog) {
    // "Codling moth traps weekly read, logged on..." and "... (late)" are the same job.
    const name = String(job).replace(/\s*\(.*$/, "").split(",")[0]!.trim();
    if (!DATE.test(date) || !name || !/^done/i.test(String(status).trim())) continue;
    add({ name, category: "", place: String(block).trim(), from: "Work log" }, date, 0);
  }
  return [...groups.values()].flatMap(({ base, days }) => toRoutine(base, days) ?? [])
    .sort((a, b) => a.from.localeCompare(b.from) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name) || a.place.localeCompare(b.place));
}

type Cell = string | number;

/** The hours and the work log can have a routine with the same name, each with its own note. */
const noteKey = (name: string, place: string, from: string) => `${keyOf(name, place)}|${from.trim().toLowerCase()}`;

/** Rows for the tab. Notes stay with their routine, also when it isn't in the list any more. */
export function routineRows(routines: Routine[], existing: string[][]): Cell[][] {
  const notes = new Map(existing.filter((row) => row[9]?.trim()).map((row) => [noteKey(row[0] ?? "", row[2] ?? "", row[8] ?? ""), row]));
  const rows = routines.map((item): Cell[] => {
    const key = [noteKey(item.name, item.place, item.from), noteKey(item.name, item.place, "")].find((candidate) => notes.has(candidate)) ?? "";
    const note = notes.get(key)?.[9] ?? "";
    notes.delete(key);
    return [item.name, item.category, item.place, item.times, item.gapDays ?? "", item.months.join(", "), item.hours ?? "", item.lastDone, item.from, note];
  });
  return [...rows, ...[...notes.values()].map((row): Cell[] => [row[0] ?? "", row[1] ?? "", row[2] ?? "", "", "", "", "", "", row[8] ?? "", row[9]!])];
}

export function routineLines(routines: Routine[]): string[] {
  return routines.map((item) => [
    `${item.name}${item.place ? `, ${item.place}` : ""}${item.category ? ` (${item.category})` : ""}: ${item.hours === null ? "" : `about ${item.hours} h each time, `}about every ${item.gapDays} days`,
    `last on ${item.lastDone}`,
  ].join(", "));
}

/** The last twelve months. A work log that can't be read leaves only the hours. */
export async function loadRoutines(today: string, options: { needWorkLog?: boolean } = {}): Promise<Routine[]> {
  const from = `${Number(today.slice(0, 4)) - 1}${today.slice(4, 7)}-01`;
  const log = masterSheet(`/values/${encodeURIComponent("'Work log'!A5:E3000")}`).then((body) => ((body as { values?: string[][] }).values ?? []).filter((row) => String(row[0]) >= from));
  const [{ entries }, workLog] = await Promise.all([monthEntries(from, today), options.needWorkLog ? log : log.catch(() => [])]);
  return buildRoutines(entries, workLog);
}

/** Fills the Routines tab of the Master sheet. A tab with that name made by someone else is left alone. */
export async function updateRoutinesTab(today: string): Promise<number> {
  const routines = await loadRoutines(today, { needWorkLog: true });
  const tabs = await masterSheet("?fields=sheets.properties.title") as { sheets?: Array<{ properties?: { title?: string } }> };
  let rows: string[][] = [];
  if (tabs.sheets?.some((sheet) => sheet.properties?.title === TAB)) {
    rows = ((await masterSheet(`/values/${encodeURIComponent(`'${TAB}'!A1:J2000`)}`)) as { values?: string[][] }).values ?? [];
    if (rows.length && rows[0]?.[0] !== TITLE) throw new Error("The Master sheet already has a Routines tab that the app didn't make. Rename it, then approve again.");
  } else {
    await masterSheet(":batchUpdate", { method: "POST", body: { requests: [{ addSheet: { properties: { title: TAB, gridProperties: { rowCount: 2000, columnCount: COLUMNS, frozenRowCount: FIRST_ROW - 1 } } } }] } });
  }
  const values: Cell[][] = [
    [TITLE], [`Filled by the Farm Tasks app when a month is approved, from the hours and the Work log. Only the last column is yours to write in. Last filled ${today}.`], HEADER,
    ...routineRows(routines, rows.slice(FIRST_ROW - 1)),
  ].map((row) => [...row, ...Array<Cell>(COLUMNS - row.length).fill("")]);
  // Blank rows go over what is left of a longer list, so old lines never stay behind.
  while (values.length < rows.length) values.push(Array<Cell>(COLUMNS).fill(""));
  await masterSheet(`/values/${encodeURIComponent(`'${TAB}'!A1:J${values.length}`)}?valueInputOption=RAW`, { method: "PUT", body: { values } });
  return routines.length;
}
