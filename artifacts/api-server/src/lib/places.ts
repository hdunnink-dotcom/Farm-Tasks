import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, farmPlaces, farmTasks } from "@workspace/db";
import {
  matchPlaceIds,
  normalisePlaceGroup,
  placePoint,
  type PlaceImportDiff,
  type PlaceInput,
  type PlaceRecord,
} from "@workspace/planner-rules";

function fromRow(row: typeof farmPlaces.$inferSelect): PlaceRecord {
  return {
    id: row.id, group: row.group, subgroup: row.subgroup, name: row.name, geometry: row.geometry ?? null,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    hidden: row.hidden, hiddenReason: row.hiddenReason, source: row.source === "atlas" ? "atlas" : "manual", atlasRef: row.atlasRef,
  };
}

function coord(value: number | null | undefined): string | null {
  return value === null || value === undefined ? null : String(value);
}

/** Shape, folder and pin for a place. The pin falls back to the middle of the shape. */
function placeValues(input: PlaceInput) {
  const point = input.latitude != null && input.longitude != null
    ? { latitude: input.latitude, longitude: input.longitude }
    : placePoint(input.geometry);
  return {
    name: input.name.trim(),
    group: normalisePlaceGroup(input.group),
    subgroup: (input.subgroup ?? "").trim(),
    geometry: (input.geometry ?? null) as object | null,
    latitude: coord(point?.latitude),
    longitude: coord(point?.longitude),
  };
}

function newId(): string {
  return `place-${randomUUID().slice(0, 8)}`;
}

export async function listPlaces(): Promise<PlaceRecord[]> {
  const rows = await db.select().from(farmPlaces);
  return rows.map(fromRow).sort((a, b) => a.group.localeCompare(b.group) || a.subgroup.localeCompare(b.subgroup) || a.name.localeCompare(b.name));
}

export async function createPlace(input: PlaceInput & { source: "manual" | "atlas" }): Promise<PlaceRecord> {
  const [row] = await db.insert(farmPlaces).values({
    id: newId(), ...placeValues(input), source: input.source, atlasRef: input.atlasRef ?? "",
  }).returning();
  if (!row) throw new Error("Could not add the place.");
  return fromRow(row);
}

export async function updatePlace(
  id: string,
  changes: Partial<Pick<PlaceRecord, "name" | "group" | "subgroup" | "hidden" | "hiddenReason" | "latitude" | "longitude">>,
): Promise<PlaceRecord | null> {
  const set: Partial<typeof farmPlaces.$inferInsert> = {};
  if (changes.name !== undefined) set.name = changes.name.trim();
  if (changes.group !== undefined) set.group = normalisePlaceGroup(changes.group);
  if (changes.subgroup !== undefined) set.subgroup = changes.subgroup.trim();
  if (changes.hidden !== undefined) set.hidden = changes.hidden;
  if (changes.hiddenReason !== undefined) set.hiddenReason = changes.hiddenReason;
  if (changes.latitude !== undefined) set.latitude = coord(changes.latitude);
  if (changes.longitude !== undefined) set.longitude = coord(changes.longitude);
  const [row] = Object.keys(set).length
    ? await db.update(farmPlaces).set(set).where(eq(farmPlaces.id, id)).returning()
    : await db.select().from(farmPlaces).where(eq(farmPlaces.id, id)).limit(1);
  return row ? fromRow(row) : null;
}

/**
 * Saves an Atlas import, then links old jobs whose typed location matches a
 * place name. Linking keeps each job's updatedAt so it never looks like a clash.
 */
export async function applyPlaceImport(diff: PlaceImportDiff): Promise<{ linkedJobs: number }> {
  return db.transaction(async (tx) => {
    for (const input of diff.added) {
      await tx.insert(farmPlaces).values({ id: newId(), ...placeValues(input), source: "atlas", atlasRef: input.atlasRef ?? "" });
    }
    for (const { place, input } of [...diff.renamed, ...diff.updated, ...diff.restored]) {
      await tx.update(farmPlaces).set({
        ...placeValues(input),
        ...(place.hiddenReason === "import" ? { hidden: false, hiddenReason: "" } : {}),
      }).where(eq(farmPlaces.id, place.id));
    }
    for (const place of diff.hidden) {
      await tx.update(farmPlaces).set({ hidden: true, hiddenReason: "import" }).where(eq(farmPlaces.id, place.id));
    }
    const places = (await tx.select().from(farmPlaces)).map(fromRow);
    const jobs = await tx.select().from(farmTasks).where(sql`jsonb_array_length(${farmTasks.placeIds}) = 0 and ${farmTasks.location} <> ''`);
    let linkedJobs = 0;
    for (const job of jobs) {
      const placeIds = matchPlaceIds(job.location, places);
      if (!placeIds.length) continue;
      await tx.update(farmTasks).set({ placeIds, updatedAt: job.updatedAt }).where(eq(farmTasks.id, job.id));
      linkedJobs += 1;
    }
    return { linkedJobs };
  });
}
