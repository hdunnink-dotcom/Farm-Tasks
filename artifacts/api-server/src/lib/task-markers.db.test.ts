import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/** Runs only against a scratch database: FARM_DB_TESTS=1 with its DATABASE_URL. */
describe.skipIf(!process.env.FARM_DB_TESTS)("markers on a job in the database", () => {
  const ID = "marker-job";
  const clear = async () => {
    const { db, farmTasks } = await import("@workspace/db");
    const { eq } = await import("drizzle-orm");
    await db.delete(farmTasks).where(eq(farmTasks.id, ID));
  };
  beforeAll(async () => {
    const { db } = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    await clear();
  });
  afterAll(clear);

  it("keeps the markers, also when a later change doesn't mention them", async () => {
    const { db, farmTasks } = await import("@workspace/db");
    const { eq } = await import("drizzle-orm");
    const { taskFromRow, taskRowValues } = await import("./task-repository");
    const markers = [{ id: "m1", latitude: -41.2, longitude: 172.9 }];
    await db.insert(farmTasks).values(taskRowValues({ task: "Cut gorse", latitude: -41.1, longitude: 172.8, markers }, ID));
    const read = async () => taskFromRow((await db.select().from(farmTasks).where(eq(farmTasks.id, ID)))[0]!);
    const saved = await read();
    expect(saved.markers).toEqual(markers);
    await db.update(farmTasks).set(taskRowValues({ task: "Cut gorse", done: true }, ID, saved)).where(eq(farmTasks.id, ID));
    expect((await read()).markers).toEqual(markers);
  });
});
