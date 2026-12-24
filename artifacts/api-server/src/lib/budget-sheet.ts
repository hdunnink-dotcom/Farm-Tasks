import { labourCells, mergeMonth, parseStaff, type Cell, type Rows, type StaffRow } from "./budget-rows";
import { GoogleConnectors } from "./google-connectors";

const HOURS_TAB = "Actuals vs Budget";
const COLUMNS = 6;
/** Numbers as numbers and dates as day counts, so what is read can be written back unchanged. */
const EXACT = "valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER";

async function call(id: string, path: string, body?: unknown): Promise<unknown> {
  const response = await new GoogleConnectors().proxy("google-sheet", `/v4/spreadsheets/${id}${path}`, body === undefined ? undefined : {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new BudgetSheetError(response.status);
  return response.json();
}

export class BudgetSheetError extends Error {
  constructor(readonly status: number) {
    super(status === 403 || status === 404
      ? "The farm's Google account can't open the budget sheet. Check the link in Settings and that the sheet is shared."
      : `The budget sheet did not answer (${status}). Try again in a minute.`);
    this.name = "BudgetSheetError";
  }
}

/** The part above the hours, and the hours themselves. firstRow is the hours' first row, from 0. */
function splitHours(values: Rows): { top: Rows; hours: Rows; firstRow: number } {
  const header = values.findIndex((row) => String(row[0] ?? "").trim() === "Date");
  if (header < 0) throw new Error(`The ${HOURS_TAB} tab has no Date header above its hours.`);
  return { top: values.slice(0, header), hours: values.slice(header + 1).map((row) => row.slice(0, COLUMNS)), firstRow: header + 1 };
}

export type BudgetSheet = { staff: StaffRow[]; top: Rows; hours: Rows; firstRow: number; categories: Rows; invoices: Rows };

export async function readBudgetSheet(id: string): Promise<BudgetSheet> {
  const ranges = ["Assumptions!A5:E60", `'${HOURS_TAB}'!A1:N`, `'${HOURS_TAB}'!S4:T100`, "'Invoice Log'!A1:L"];
  const body = await call(id, `/values:batchGet?${ranges.map((range) => `ranges=${encodeURIComponent(range)}`).join("&")}&${EXACT}`) as { valueRanges: Array<{ values?: Rows }> };
  const [staff, tab, categories, invoices] = body.valueRanges.map((range) => range.values ?? []) as [Rows, Rows, Rows, Rows];
  return { staff: parseStaff(staff), ...splitHours(tab), categories, invoices };
}

let queue: Promise<unknown> = Promise.resolve();
/** One write at a time, so two can't work from the same old rows. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const next = queue.then(work);
  queue = next.catch(() => undefined);
  return next;
}

function cellValue(cell: Cell): { userEnteredValue?: { numberValue?: number; stringValue?: string } } {
  if (cell === "" || cell === null || cell === undefined) return {};
  return { userEnteredValue: typeof cell === "number" ? { numberValue: cell } : { stringValue: String(cell) } };
}

/** Puts a month's hours in place of what the sheet had for it. The columns beside them are formulas and stay. */
export function writeMonth(id: string, month: string, fresh: Rows): Promise<void> {
  return inTurn(async () => {
    const { sheets } = await call(id, "?fields=sheets.properties(sheetId,title,gridProperties.rowCount)") as {
      sheets: Array<{ properties: { sheetId: number; title: string; gridProperties: { rowCount: number } } }>;
    };
    const tab = sheets.find((sheet) => sheet.properties.title === HOURS_TAB)?.properties;
    if (!tab) throw new Error(`The budget sheet has no ${HOURS_TAB} tab.`);
    const body = await call(id, `/values/${encodeURIComponent(`'${HOURS_TAB}'!A1:F`)}?${EXACT}`) as { values?: Rows };
    const { hours, firstRow } = splitHours(body.values ?? []);
    const { rows, firstChanged } = mergeMonth(hours, month, fresh);
    const length = Math.max(rows.length, hours.length);
    if (firstChanged === length) return;
    const start = firstRow + firstChanged;
    const missing = firstRow + rows.length - tab.gridProperties.rowCount;
    const lines = Array.from({ length: length - firstChanged }, (_, index) => ({
      values: Array.from({ length: COLUMNS }, (_unused, column) => cellValue(rows[firstChanged + index]?.[column])),
    }));
    // One request list is all or nothing, so the sheet can't be left half written.
    await call(id, ":batchUpdate", { requests: [
      ...(missing > 0 ? [{ appendDimension: { sheetId: tab.sheetId, dimension: "ROWS", length: missing } }] : []),
      { updateCells: { start: { sheetId: tab.sheetId, rowIndex: start, columnIndex: 0 }, rows: lines, fields: "userEnteredValue" } },
      { repeatCell: {
        range: { sheetId: tab.sheetId, startRowIndex: start, endRowIndex: firstRow + length, startColumnIndex: 0, endColumnIndex: 1 },
        cell: { userEnteredFormat: { numberFormat: { type: "DATE", pattern: "dd/mm/yyyy" } } }, fields: "userEnteredFormat.numberFormat",
      } },
    ] });
  });
}

function columnLetter(index: number): string {
  return index < 26 ? String.fromCharCode(65 + index) : columnLetter(Math.floor(index / 26) - 1) + columnLetter(index % 26);
}

/** Own labour on the budget year's projects tab. Null when that tab or its two columns aren't there. */
export function writeLabour(id: string, year: number, work: Array<{ category: string; activity: string; hours: number; cost: number | null }>): Promise<{ noLine: string[] } | null> {
  return inTurn(async () => {
    const tab = `'Projects ${year}'`;
    let values: Rows;
    try {
      values = (await call(id, `/values/${encodeURIComponent(`${tab}!A1:Z300`)}?${EXACT}`) as { values?: Rows }).values ?? [];
    } catch (error) {
      if (error instanceof BudgetSheetError && error.status === 400) return null;
      throw error;
    }
    const labour = labourCells(values, work);
    if (!labour) return null;
    const at = (column: number, row: number) => `${tab}!${columnLetter(column)}${row + 1}`;
    await call(id, "/values:batchUpdate", {
      valueInputOption: "RAW",
      data: labour.cells.flatMap((cell) => [
        { range: at(labour.columns.hours, cell.row), values: [[cell.hours]] },
        { range: at(labour.columns.cost, cell.row), values: [[cell.cost]] },
      ]),
    });
    return { noLine: labour.noLine };
  });
}
