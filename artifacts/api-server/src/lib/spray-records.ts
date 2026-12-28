import { randomUUID } from "node:crypto";
import { copperFractionFrom, formatAmount, formatStock, parseRates, scaleAmount, tagsForRegisterRow, type RecentSpray, type SprayRate, type SprayUnit } from "@workspace/planner-rules";

export type MixLine = { id: string; productId: string; name: string; amount: number; unit: SprayUnit };

/** Keeps the real lines of a job's mix and gives each line its own id. */
export function normalizeMix(mix: MixLine[] | undefined): MixLine[] | undefined {
  if (mix === undefined) return undefined;
  const seen = new Set<string>();
  const kept: MixLine[] = [];
  for (const item of mix) {
    const name = item.name.trim();
    if (!name || !Number.isFinite(item.amount) || item.amount < 0) continue;
    const id = item.id && !seen.has(item.id) ? item.id : randomUUID();
    seen.add(id);
    kept.push({ id, productId: item.productId ?? "", name, amount: item.amount, unit: item.unit });
  }
  return kept;
}

export type SprayRecordLike = {
  id: string; taskId: string; taskTitle: string; date: string; operatorName: string;
  blocks: Array<{ placeId: string; name: string; litres: number; crop: string; areaHa: number | null; trees?: string }>;
  products: Array<{ productId: string; name: string; amount: number; unit: string; batch: string; tags: string[]; copperFraction: number | null }>;
  tankLitres: number; tanks: number; weather: string; equipment: string; warnings: string[]; checkedWithHarnold: boolean;
  target: string; justification: string;
};

const tidy = (value: number) => String(Number(value.toPrecision(4)));
const unitOf = (unit: string) => unit as SprayUnit;

/** The diary's "Area or no. of trees": "25 trees (0.041 ha)". */
function sizeOf(block: SprayRecordLike["blocks"][number]): string {
  const area = block.areaHa === null ? "" : `${tidy(block.areaHa)} ha`;
  const trees = block.trees?.trim() ?? "";
  return trees && area ? `${trees} (${area})` : trees || area;
}

/** Crew text that starts like a formula (= + - @) goes in as plain text. */
export function sheetText(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value;
}

const safeRows = (rows: string[][]): string[][] => rows.map((row) => row.map(sheetText));

/** BioGro diary lines, one per block, in the diary's 18 columns. */
export function diaryRowsFor(record: SprayRecordLike): string[][] {
  const names = record.products.map((product) => product.name).join(" + ");
  const batches = record.products.filter((product) => product.batch.trim()).map((product) => `${product.name}: ${product.batch.trim()}`).join("; ");
  const rates = `${record.products.map((product) => `${product.name} ${product.amount} ${product.unit}`).join("; ")} per 100 L`;
  const warned = record.warnings.length
    ? ` Warnings: ${record.warnings.join(" ")}${record.checkedWithHarnold ? " Checked with Harnold." : " Not checked with Harnold."}`
    : "";
  return safeRows(record.blocks.map((block) => {
    const totals = record.products.map((product) => `${product.name} ${formatAmount(scaleAmount(product.amount, unitOf(product.unit), block.litres))}`).join("; ");
    return [
      "APPLIED", record.date, block.name, block.crop, sizeOf(block), record.taskTitle, names, batches, rates,
      tidy(record.tankLitres), totals, record.target, record.justification, record.weather, record.operatorName, record.equipment, "",
      `From the farm planner. ${tidy(block.litres)} L sprayed on this block.${warned}`,
    ];
  }));
}

function kilograms(amount: number, unit: string, litres: number): number | null {
  const total = (amount * litres) / 100;
  if (unit === "kg") return total;
  if (unit === "g") return total / 1000;
  return null;
}

/** Copper load lines (columns A to G and J) for each block and copper product. */
export function copperRowsFor(record: SprayRecordLike): string[][] {
  const rows: string[][] = [];
  for (const block of record.blocks) {
    for (const product of record.products) {
      if (!product.tags.includes("copper")) continue;
      const kg = kilograms(product.amount, product.unit, block.litres);
      rows.push([
        record.date, block.name, block.crop, block.areaHa === null ? "" : tidy(block.areaHa), product.name,
        kg === null ? "" : tidy(kg), product.copperFraction === null ? "" : tidy(product.copperFraction),
        `From the farm planner: ${record.taskTitle}, ${tidy(block.litres)} L at ${product.amount} ${product.unit} per 100 L.`,
      ]);
    }
  }
  return safeRows(rows);
}

/** The first row (0 based) where `count` empty rows follow, or the end of the rows read. */
export function firstEmptyRun(rows: string[][], count: number): number {
  const empty = (index: number) => !(rows[index]?.[0] ?? "").trim();
  for (let start = 0; start < rows.length; start += 1) {
    let fits = true;
    for (let offset = 0; offset < count; offset += 1) if (!empty(start + offset)) { fits = false; break; }
    if (fits) return start;
  }
  return rows.length;
}

export type StoredProduct = {
  id: string; name: string; unit: "L" | "kg"; tags: string[]; approved: boolean; approvalNote: string;
  copperFraction: number | null; hidden: boolean; source: string; rates?: SprayRate[];
  phLow?: number | null; phHigh?: number | null; phNote?: string; howTo?: string;
};

const words = (name: string) => name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** True when all of the short name's words appear in a row in the long name. */
function holdsWords(long: string[], short: string[]): boolean {
  if (!short.length || short.join("").length < 4) return false;
  return long.some((_, start) => short.every((word, at) => long[start + at] === word));
}

/** The Inputs row for a product: the same name, else the longest row name that shares whole words with it. */
function inputsRowFor(rows: string[][], name: string): string[] | undefined {
  const target = words(name);
  const named = rows.map((row) => ({ row, words: words(String(row[0] ?? "")) })).filter((item) => item.words.length);
  const exact = named.find((item) => item.words.join(" ") === target.join(" "));
  if (exact) return exact.row;
  return named.filter((item) => holdsWords(item.words, target) || holdsWords(target, item.words))
    .sort((a, b) => b.words.join(" ").length - a.words.join(" ").length)[0]?.row;
}

/** The farm's rates per 100 L from the Inputs tab (Product in A, Rate in use in E). */
export function ratesFromInputs(rows: string[][], products: StoredProduct[]): StoredProduct[] {
  return products.map((product) => {
    const row = inputsRowFor(rows, product.name);
    if (!row) return product;
    return { ...product, rates: parseRates(String(row[4] ?? "")) };
  });
}

/**
 * Column I of the Inputs tab (rows from row 5, Product in A, current I at
 * index 8): each product's count on its row. A row stays as it is when no
 * product matches it, or when two products could be it and neither has its
 * exact name, so a count never lands on the wrong row.
 */
export function onHandColumn(rows: string[][], items: Array<{ name: string; unit: "L" | "kg"; onHand: number | null }>): Array<[string]> {
  const claims = new Map<string[], Array<{ item: (typeof items)[number]; exact: boolean }>>();
  for (const item of items) {
    const row = inputsRowFor(rows, item.name);
    if (!row) continue;
    const rowWords = words(String(row[0] ?? ""));
    const exact = rowWords.join(" ") === words(item.name).join(" ");
    // A row named only part of the product ("Lime" for "Lime sulphur") may be another product's.
    if (!exact && !holdsWords(rowWords, words(item.name))) continue;
    claims.set(row, [...(claims.get(row) ?? []), { item, exact }]);
  }
  return rows.map((row) => {
    const current = String(row[8] ?? "");
    const found = claims.get(row) ?? [];
    const exact = found.filter((claim) => claim.exact);
    const pick = exact.length === 1 ? exact[0] : found.length === 1 ? found[0] : undefined;
    return [pick ? formatStock(pick.item.onHand, pick.item.unit) : current];
  });
}

/** Mix lines without their ids, to tell whether two mixes are the same. */
export function sameMix(a: MixLine[], b: MixLine[]): boolean {
  const key = (items: MixLine[]) => JSON.stringify(items.map((item) => [item.productId, item.name.trim(), item.amount, item.unit]));
  return key(a) === key(b);
}

function unitFromRate(rate: string, name: string): "L" | "kg" {
  const first = rate.split("/")[0].toLowerCase();
  if (/\d\s*(ml|l)\b/.test(first)) return "L";
  if (/\d\s*(g|kg)\b/.test(first)) return "kg";
  return /liquid|fish|seaweed|oil|sulphur|hydrolysate/i.test(name) ? "L" : "kg";
}

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);

/** Products from the input register rows (from row 5), merged into the current list by name. */
export function productsFromRegister(rows: string[][], existing: StoredProduct[]): { products: StoredProduct[]; added: number; updated: number } {
  const byName = new Map(existing.map((product) => [product.name.trim().toLowerCase(), product]));
  const products = [...existing];
  let added = 0;
  let updated = 0;
  for (const row of rows) {
    const [name = "", , active = "", category = "", , , rate = "", , biogro = ""] = row.map((cell) => String(cell ?? "").trim());
    if (!name || row.length < 4 || !category || /^removed/i.test(category)) continue;
    const approved = Boolean(biogro) && !/^not\b/i.test(biogro);
    const copperFraction = copperFractionFrom(active);
    const known = byName.get(name.toLowerCase());
    if (known) {
      Object.assign(known, { approved, approvalNote: biogro, copperFraction: known.copperFraction ?? copperFraction, source: "register" });
      updated += 1;
      continue;
    }
    const product: StoredProduct = {
      id: `p-${slug(name) || randomUUID()}`, name, unit: unitFromRate(rate, name), tags: tagsForRegisterRow(category, name),
      approved, approvalNote: biogro, copperFraction, hidden: false, source: "register",
    };
    byName.set(name.toLowerCase(), product);
    products.push(product);
    added += 1;
  }
  return { products, added, updated };
}

/** Recent sprays for the gap rules: each record's blocks and the tags of its products. */
export function recentFromRecords(records: Array<SprayRecordLike & { status: string }>): RecentSpray[] {
  return records.filter((record) => record.status !== "not-applied").map((record) => ({
    date: record.date,
    placeIds: record.blocks.map((block) => block.placeId).filter(Boolean),
    tags: [...new Set(record.products.flatMap((product) => product.tags))].sort(),
  }));
}
