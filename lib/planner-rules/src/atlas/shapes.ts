export type AtlasGeometry = { type: string; coordinates: unknown };
export type AtlasShape = { geometry: AtlasGeometry | null; properties: Record<string, unknown> | null };
/** The shapes of the Atlas layers, by layer name. */
export type AtlasSources = Record<string, AtlasShape[]>;

/** One layer for each planting year. The overview layer in Atlas is a copy that runs behind, so it is not used. */
export const plantingYear = (layerName: string): number | undefined => Number(/^Planting zones (20\d\d)$/.exec(layerName)?.[1]) || undefined;
/** An area that was on the plan but never got its plants. */
export const isLeftOut = (status: unknown): boolean => /^not planted/i.test(String(status ?? "").trim());
