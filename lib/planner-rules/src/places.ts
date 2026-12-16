/** Folders for the places list, in the order they show. */
export const PLACE_GROUPS = [
  "Orchards", "Gullies", "Paddocks", "Plantings", "Buildings and yards", "Water", "Garden", "Fences and gates", "Other",
] as const;
export type PlaceGroup = (typeof PLACE_GROUPS)[number];

export type PlaceRecord = {
  id: string;
  group: string;
  /** For Plantings, the planting year; otherwise usually empty. */
  subgroup: string;
  name: string;
  geometry: unknown;
  latitude: number | null;
  longitude: number | null;
  hidden: boolean;
  /** "import" when the last Atlas import left it out, "harnold" when hidden by hand. */
  hiddenReason: string;
  source: "atlas" | "manual";
  atlasRef: string;
};

export type PlaceInput = {
  atlasRef?: string;
  name: string;
  group: string;
  subgroup?: string;
  geometry?: unknown;
  latitude?: number | null;
  longitude?: number | null;
};

export type PlaceImportDiff = {
  added: PlaceInput[];
  renamed: { place: PlaceRecord; input: PlaceInput }[];
  restored: { place: PlaceRecord; input: PlaceInput }[];
  /** Same name; shape or folder may have changed. */
  updated: { place: PlaceRecord; input: PlaceInput }[];
  hidden: PlaceRecord[];
  unchanged: PlaceRecord[];
};

function key(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function normalisePlaceGroup(group: string): PlaceGroup {
  return PLACE_GROUPS.find((known) => key(known) === key(group)) ?? "Other";
}

function collectPositions(coordinates: unknown, into: number[][]): void {
  if (!Array.isArray(coordinates)) return;
  if (typeof coordinates[0] === "number" && typeof coordinates[1] === "number") {
    into.push(coordinates as number[]);
    return;
  }
  for (const item of coordinates) collectPositions(item, into);
}

/** A pin for a place: the point itself, or the middle of the shape's box. */
export function placePoint(geometry: unknown): { latitude: number; longitude: number } | null {
  if (!geometry || typeof geometry !== "object") return null;
  const positions: number[][] = [];
  collectPositions((geometry as { coordinates?: unknown }).coordinates, positions);
  if (!positions.length) return null;
  const lngs = positions.map((position) => position[0]);
  const lats = positions.map((position) => position[1]);
  return {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lngs) + Math.max(...lngs)) / 2,
  };
}

/**
 * What an Atlas import would change. Places match on atlasRef. Atlas places
 * missing from the import are hidden, never deleted; hand-made places are
 * left alone, and a place Harnold hid stays hidden.
 */
export function diffPlaceImport(existing: PlaceRecord[], incoming: PlaceInput[]): PlaceImportDiff {
  const diff: PlaceImportDiff = { added: [], renamed: [], restored: [], updated: [], hidden: [], unchanged: [] };
  const byRef = new Map(existing.filter((place) => place.atlasRef).map((place) => [place.atlasRef, place]));
  const seen = new Set<string>();
  for (const input of incoming) {
    const ref = input.atlasRef ?? "";
    const place = byRef.get(ref);
    seen.add(ref);
    if (!place) diff.added.push(input);
    else if (place.hidden && place.hiddenReason === "import") diff.restored.push({ place, input });
    else if (key(place.name) !== key(input.name)) diff.renamed.push({ place, input });
    else if (
      normalisePlaceGroup(input.group) !== place.group
      || (input.subgroup ?? "") !== place.subgroup
      || JSON.stringify(input.geometry ?? null) !== JSON.stringify(place.geometry ?? null)
    ) diff.updated.push({ place, input });
    else diff.unchanged.push(place);
  }
  for (const place of existing) {
    if (place.source === "atlas" && place.atlasRef && !seen.has(place.atlasRef) && !place.hidden) diff.hidden.push(place);
  }
  return diff;
}

/** Links typed location text such as "Apple block, Gully 9" to places. Hidden places don't match. */
export function matchPlaceIds(location: string, places: PlaceRecord[]): string[] {
  const byName = new Map(places.filter((place) => !place.hidden).map((place) => [key(place.name), place.id]));
  const ids = location.split(",").map((part) => byName.get(key(part))).filter((id): id is string => Boolean(id));
  return [...new Set(ids)];
}
