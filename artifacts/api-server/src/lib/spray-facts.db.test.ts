import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/** Runs only against a scratch database: FARM_DB_TESTS=1 with its DATABASE_URL. */
describe.skipIf(!process.env.FARM_DB_TESTS)("product pH in the database", () => {
  const product = (extra = {}) => ({ id: "p1", name: "Fulvic Express Liquid", unit: "L" as const, tags: ["humate"], approved: true, approvalNote: "", copperFraction: null, hidden: false, source: "manual", ...extra });
  const clear = async () => { const { db, farmSprayProducts } = await import("@workspace/db"); await db.delete(farmSprayProducts); };
  beforeAll(async () => {
    const { db } = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
  });
  beforeEach(clear);
  afterAll(clear);

  it("shows the published pH, keeps the farm's own, and keeps it when an older phone saves", async () => {
    const { getProducts, saveProducts } = await import("./spray-store");
    const [first] = await saveProducts([product()]);
    expect(first).toMatchObject({ phLow: 3.5, phHigh: 4.5 });
    await saveProducts([{ ...first, phLow: 4, phHigh: 4, phNote: "Strip", howTo: "Shake" }]);
    await saveProducts([product()]);
    expect((await getProducts())[0]).toMatchObject({ phLow: 4, phHigh: 4, phNote: "Strip", howTo: "Shake" });
  });
});
