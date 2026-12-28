import { plantType } from "./atlas/details";

/** A tab of the planting plan sheet, as Google gives it. */
export type SheetRows = unknown[][];
export type PlanSpecies = { name: string; common: string; nursery: string; /** Its part of each mix, 0 to 1. */ shares: Record<string, number> };
export type PlanArea = { year: number; name: string; plants: number; status: string };
export type PlantingPlan = {
  species: PlanSpecies[];
  /** Plant type on the map to the name of its mix. */
  mixFor: Record<string, string>;
  exceptions: Array<{ area: string; kind: string; mix: string }>;
  areas: PlanArea[];
  /** Planned plants that have no shape on the map. */
  offMap: Array<{ year: number; name: string; plants: number; note: string }>;
  /** Species ordered on top of the mixes. */
  extras: Array<{ year: number; where: string; species: string; plants: number }>;
};
export type SpeciesCount = { name: string; common: string; nursery: string; plants: number };
/** One area that differs. Null: not there at all. */
export type PlantingDifference = { year: number; name: string; map: number | null; sheet: number | null; /** The sheet's year, when it has the area. */ sheetYear: number | null };

const text = (value: unknown) => String(value ?? "").trim();
const number = (value: unknown) => (typeof value === "number" ? value : Number(text(value).replace(/[,$\s]/g, "")) || 0);
const share = (value: unknown) => (typeof value === "string" && value.includes("%") ? Number(value.replace("%", "")) / 100 || 0 : number(value));
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The rows under a header, up to the first empty one. */
function under(rows: SheetRows, header: number, column: number): SheetRows {
  const below = rows.slice(header + 1);
  const end = below.findIndex((row) => !text(row[column]));
  return end < 0 ? below : below.slice(0, end);
}

function find(rows: SheetRows, wanted: string, from = 0): { row: number; column: number } | null {
  for (let row = from; row < rows.length; row++) {
    const column = rows[row]!.findIndex((cell) => sameName(text(cell), wanted));
    if (column >= 0) return { row, column };
  }
  return null;
}

/** Reads the tabs "Mixes and prices" and "Areas". Prices stay in the sheet. Null when the tabs look different. */
export function parsePlantingPlan({ mixes, areas }: { mixes: SheetRows; areas: SheetRows }): PlantingPlan | null {
  const head = mixes.findIndex((row) => sameName(text(row[0]), "Species") && row.some((cell) => sameName(text(cell), "Nursery")));
  const list = areas.findIndex((row) => sameName(text(row[0]), "Year") && sameName(text(row[1]), "Planting area"));
  if (head < 0 || list < 0) return null;
  const titles = mixes[head]!.map(text);
  const at = (title: string) => titles.findIndex((item) => sameName(item, title));
  const start = Math.max(at("Unit price"), at("Grade"), at("Nursery")) + 1;
  const stop = at("Notes") < 0 ? titles.length : at("Notes");
  const columns = titles.slice(start, stop).map((mix, index) => ({ mix, column: start + index })).filter(({ mix }) => mix);
  const species = under(mixes, head, 0).map((row): PlanSpecies => ({
    name: text(row[0]), common: text(row[at("Common name")]), nursery: text(row[at("Nursery")]),
    shares: Object.fromEntries(columns.map(({ mix, column }) => [mix, share(row[column])] as const).filter(([, part]) => part > 0)),
  }));

  const kinds = find(mixes, "Plant category on the map");
  const mixFor = Object.fromEntries((kinds ? under(mixes, kinds.row, kinds.column) : []).map((row) => [plantType(row[kinds!.column]), text(row[kinds!.column + 1])]));
  const other = find(mixes, "Exceptions for one area");
  const exceptions = (other ? under(mixes, other.row + 1, other.column) : []).map((row) => ({ area: text(row[other!.column]), kind: plantType(row[other!.column + 1]), mix: text(row[other!.column + 2]) }));

  const more = mixes.findIndex((row) => sameName(text(row[0]), "Year") && sameName(text(row[2]), "Species"));
  const off = areas.findIndex((row, index) => index > list && sameName(text(row[0]), "Year"));
  return {
    species, mixFor, exceptions,
    areas: under(areas, list, 1).map((row) => ({ year: number(row[0]), name: text(row[1]), plants: number(row[3]), status: text(row[6]) })),
    offMap: (off < 0 ? [] : under(areas, off, 1)).map((row) => ({ year: number(row[0]), name: text(row[1]), plants: number(row[3]), note: text(row[4]) })),
    extras: (more < 0 ? [] : under(mixes, more, 2)).map((row) => ({ year: number(row[0]), where: text(row[1]), species: text(row[2]), plants: number(row[3]) })),
  };
}

/** Whole plants per share, adding up to the total: the largest share takes the rounding, as in the sheet. */
export function splitPlants(plants: number, shares: number[]): number[] {
  const counts = shares.map((part) => Math.round(plants * part));
  const largest = shares.indexOf(Math.max(...shares));
  if (largest < 0) return counts;
  counts[largest] = 0;
  counts[largest] = plants - counts.reduce((sum, count) => sum + count, 0);
  // So few plants that the rounding went over: the last ones give theirs back.
  for (let index = counts.length - 1; counts[largest]! < 0 && index >= 0; index--) if (index !== largest && counts[index]! > 0) { counts[index]!--; counts[largest]!++; }
  return counts;
}

/** What to plant in one zone of an area, most first. Empty when the sheet has no mix for that plant type. */
export function speciesFor(plan: PlantingPlan, area: string, kind: string, plants: number): SpeciesCount[] {
  const mix = plan.exceptions.find((item) => sameName(item.area, area) && item.kind === kind)?.mix || plan.mixFor[kind];
  const inMix = mix ? plan.species.filter(({ shares }) => shares[mix]) : [];
  const counts = splitPlants(plants, inMix.map(({ shares }) => shares[mix!]!));
  return inMix.map(({ name, common, nursery }, index) => ({ name, common, nursery, plants: counts[index]! })).filter((item) => item.plants > 0).sort((a, b) => b.plants - a.plants);
}

/** The areas where the map and the sheet don't say the same, by year and name. */
export function comparePlanting(onMap: Array<{ year: number; name: string; plants: number }>, inSheet: PlanArea[]): PlantingDifference[] {
  const left = [...inSheet];
  const take = (matches: (area: PlanArea) => boolean) => { const index = left.findIndex(matches); return index < 0 ? undefined : left.splice(index, 1)[0]; };
  const same = onMap.map((area) => ({ area, sheet: take((item) => item.year === area.year && sameName(item.name, area.name)) }));
  // Only then the ones in another year, so an area that is there twice keeps its own.
  const rows = same.map(({ area, sheet }) => ({ area, sheet: sheet ?? take((item) => sameName(item.name, area.name)) }));
  return [
    ...rows.filter(({ area, sheet }) => !sheet || sheet.year !== area.year || sheet.plants !== area.plants)
      .map(({ area, sheet }) => ({ year: area.year, name: area.name, map: area.plants, sheet: sheet?.plants ?? null, sheetYear: sheet?.year ?? null })),
    ...left.map(({ year, name, plants }) => ({ year, name, map: null, sheet: plants, sheetYear: year })),
  ].sort((a, b) => a.year - b.year || a.name.localeCompare(b.name, "en-NZ", { numeric: true }));
}
