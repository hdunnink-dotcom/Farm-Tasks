import { isDeepStrictEqual } from "node:util";
import { eq } from "drizzle-orm";
import { db, farmMap } from "@workspace/db";
import { cleanMapFeature, MAP_LAYERS } from "@workspace/planner-rules";

export type FarmMapValue = { layers: Record<string, unknown[]>; atlasLink: string; updatedAt: string | null };
export type LayerChange = { key: string; label: string; before: number; after: number; changed: boolean; skipped: number };

export async function getFarmMap(): Promise<FarmMapValue> {
  const [row] = await db.select().from(farmMap).where(eq(farmMap.id, 1));
  return { layers: row?.layers ?? {}, atlasLink: row?.atlasLink ?? "", updatedAt: row?.updatedAt.toISOString() ?? null };
}

/** What a file would change. Layers it leaves out, and layers the app doesn't know, are not touched. */
export function compareLayers(current: Record<string, unknown[]>, incoming: Record<string, unknown[]>): { layers: Record<string, unknown[]>; changes: LayerChange[] } {
  const layers = { ...current };
  const changes: LayerChange[] = [];
  for (const { key, label } of MAP_LAYERS) {
    const features = incoming[key];
    if (!features) continue;
    const cleaned = features.map(cleanMapFeature).filter((feature) => feature !== null);
    const before = current[key] ?? [];
    layers[key] = cleaned;
    changes.push({ key, label, before: before.length, after: cleaned.length, changed: !isDeepStrictEqual(before, cleaned), skipped: features.length - cleaned.length });
  }
  return { layers, changes };
}

export async function saveFarmMap(layers: Record<string, unknown[]>, atlasLink: string): Promise<void> {
  const values = { layers, atlasLink, updatedAt: new Date() };
  await db.insert(farmMap).values({ id: 1, ...values }).onConflictDoUpdate({ target: farmMap.id, set: values });
}
