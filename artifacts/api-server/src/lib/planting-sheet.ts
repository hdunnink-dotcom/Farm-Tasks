import { eq } from "drizzle-orm";
import { db, farmMap } from "@workspace/db";
import { parsePlantingPlan, type PlantingPlan, type SheetRows } from "@workspace/planner-rules";
import { GoogleConnectors } from "./google-connectors";
import { logger } from "./logger";

export type PlantingPlanAnswer = { sheet: "read" | "none" | "failed"; link: string; plan?: PlantingPlan };

const RANGES = ["'Mixes and prices'!A1:Z200", "Areas!A1:G300"];

/** The planting plan as the sheet has it now. The map works without it, so a sheet that can't be read is an answer too. */
export async function readPlantingPlan(): Promise<PlantingPlanAnswer> {
  const [row] = await db.select({ plantingSheetId: farmMap.plantingSheetId }).from(farmMap).where(eq(farmMap.id, 1));
  const id = row?.plantingSheetId;
  if (!id) return { sheet: "none", link: "" };
  const link = `https://docs.google.com/spreadsheets/d/${id}/edit`;
  try {
    const query = RANGES.map((range) => `ranges=${encodeURIComponent(range)}`).join("&");
    const response = await new GoogleConnectors().proxy("google-sheet", `/v4/spreadsheets/${id}/values:batchGet?${query}&valueRenderOption=UNFORMATTED_VALUE`);
    if (!response.ok) throw new Error(`The planting plan sheet answered ${response.status}.`);
    const { valueRanges } = await response.json() as { valueRanges: Array<{ values?: SheetRows }> };
    const plan = parsePlantingPlan({ mixes: valueRanges[0]?.values ?? [], areas: valueRanges[1]?.values ?? [] });
    if (!plan) throw new Error("The planting plan sheet's tabs look different.");
    return { sheet: "read", link, plan };
  } catch (error) {
    logger.warn({ err: error }, "Could not read the planting plan sheet");
    return { sheet: "failed", link };
  }
}
