import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/** Runs only against a scratch database: FARM_DB_TESTS=1 with its DATABASE_URL. */
describe.skipIf(!process.env.FARM_DB_TESTS)("block details in the database", () => {
  const clear = async () => { const { db, farmSprayBlocks } = await import("@workspace/db"); await db.delete(farmSprayBlocks); };
  beforeAll(async () => {
    const { db } = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
  });
  beforeEach(clear);
  afterAll(clear);

  it("remembers crop, area and trees, and keeps the reasons when a record is sent", async () => {
    const { db, farmSprayBlocks } = await import("@workspace/db");
    const { getBlockFacts, saveBlocks } = await import("./spray-store");
    const reasons = [{ productIds: ["p-mn"], target: "Mn deficiency", reason: "Soil test" }];
    await db.insert(farmSprayBlocks).values({ placeId: "top", crop: "Apple", areaHa: "0.3", reasons });
    await saveBlocks([{ placeId: "top", crop: "Apples", areaHa: 0.32, trees: " 40 trees " }]);
    await saveBlocks([{ placeId: "top", crop: "Apples", areaHa: 0.32 }]);
    expect(await getBlockFacts()).toEqual([{ placeId: "top", crop: "Apples", areaHa: 0.32, trees: "40 trees", name: "", words: [], reasons }]);
  });
});
