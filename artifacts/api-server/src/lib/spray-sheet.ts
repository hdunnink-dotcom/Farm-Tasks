import { GoogleConnectors } from "./google-connectors";
import { firstEmptyRun, onHandColumn } from "./spray-records";

/** The Orchard and Garden Master, where the BioGro diary and copper load live. */
const MASTER_SHEET_ID = process.env.FARM_MASTER_SHEET_ID ?? "1KeHLj1Ev02dcyukbUJb93CSxVFCiYQaw0FX53-1JgfU";
const DIARY = "BioGro diary";
const COPPER = "BioGro copper load";
const REGISTER = "BioGro input register";
const INPUTS = "Inputs";
/** Copper load lines start under the header in row 10. */
const COPPER_FIRST_ROW = 11;

const range = (text: string) => encodeURIComponent(text);

/** One call to the Master sheet. */
export async function masterSheet(path: string, options?: { method?: string; body?: unknown }): Promise<unknown> {
  const response = await new GoogleConnectors().proxy("google-sheet", `/v4/spreadsheets/${MASTER_SHEET_ID}${path}`, {
    method: options?.method ?? "GET",
    headers: options?.body ? { "content-type": "application/json" } : undefined,
    body: options?.body ? JSON.stringify(options.body) : undefined,
  });
  if (!response.ok) throw new Error(`The Master sheet answered ${response.status}.`);
  return response.json();
}

/** Product rows of the input register, from row 5. */
export async function readRegister(): Promise<string[][]> {
  const body = await masterSheet(`/values/${range(`'${REGISTER}'!A5:K400`)}`) as { values?: string[][] };
  return body.values ?? [];
}

/** Inputs tab rows from row 5: Product, Supplier, What it is, BioGro ref, Rate in use. */
export async function readInputs(): Promise<string[][]> {
  const body = await masterSheet(`/values/${range(`'${INPUTS}'!A5:E80`)}`) as { values?: string[][] };
  return body.values ?? [];
}

export async function appendDiaryRows(rows: string[][]): Promise<void> {
  if (!rows.length) return;
  await masterSheet(`/values/${range(`'${DIARY}'!A4:R4`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
    method: "POST", body: { values: rows },
  });
}

/**
 * Copper lines go into the first empty rows of the table, where the sheet
 * already has its formulas. Each row is A to G, then the source note in J.
 */
export function writeCopperRows(rows: string[][]): Promise<void> {
  // One at a time: two sends at once would otherwise pick the same empty rows.
  const next = copperQueue.then(() => writeCopperRowsNow(rows));
  copperQueue = next.catch(() => undefined);
  return next;
}

let copperQueue: Promise<unknown> = Promise.resolve();

async function writeCopperRowsNow(rows: string[][]): Promise<void> {
  if (!rows.length) return;
  const body = await masterSheet(`/values/${range(`'${COPPER}'!A${COPPER_FIRST_ROW}:A1000`)}`) as { values?: string[][] };
  const start = COPPER_FIRST_ROW + firstEmptyRun(body.values ?? [], rows.length);
  const end = start + rows.length - 1;
  await masterSheet("/values:batchUpdate", {
    method: "POST",
    body: {
      valueInputOption: "USER_ENTERED",
      data: [
        { range: `'${COPPER}'!A${start}:G${end}`, values: rows.map((row) => row.slice(0, 7)) },
        { range: `'${COPPER}'!J${start}:J${end}`, values: rows.map((row) => [row[7]]) },
      ],
    },
  });
}

/** Column I of the Inputs tab. Column H is the purchase record for BioGro and is never written. */
const ON_HAND_HEADER = "On hand (app)";
let onHandQueue: Promise<unknown> = Promise.resolve();

/** Writes the counts into the Inputs tab, one write at a time. */
export function writeOnHand(items: Array<{ name: string; unit: "L" | "kg"; onHand: number | null }>): Promise<void> {
  const next = onHandQueue.then(() => writeOnHandNow(items));
  onHandQueue = next.catch(() => undefined);
  return next;
}

async function writeOnHandNow(items: Array<{ name: string; unit: "L" | "kg"; onHand: number | null }>): Promise<void> {
  const body = await masterSheet(`/values/${range(`'${INPUTS}'!A5:I80`)}`) as { values?: string[][] };
  const rows = body.values ?? [];
  const values = [[ON_HAND_HEADER], ...onHandColumn(rows, items)];
  await masterSheet("/values:batchUpdate", {
    method: "POST",
    body: { valueInputOption: "RAW", data: [{ range: `'${INPUTS}'!I4:I${4 + rows.length}`, values }] },
  });
}
