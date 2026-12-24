import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Runs on a scratch Postgres only:
 * FARM_DB_TESTS=1 DATABASE_URL=postgres://... npx vitest run src/lib/work-setup.db.test.ts
 */
describe.skipIf(!process.env.FARM_DB_TESTS)("the one-time sort on real tables", () => {
  let db: typeof import("@workspace/db").db;
  let tables: typeof import("@workspace/db");
  const then = new Date("2026-12-01T00:00:00Z");

  beforeAll(async () => {
    tables = await import("@workspace/db");
    db = tables.db;
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    const { farmSettings, farmTasks, farmWorkEntries, farmTaskCompletionEvents, farmTaskStorageState } = tables;
    for (const table of [farmSettings, farmTasks, farmWorkEntries, farmTaskCompletionEvents, farmTaskStorageState]) await db.delete(table);
    await db.insert(farmSettings).values({ id: 1, groups: ["Orchards", "Gullies", "Admin", "Beekeeping"], defaultGroup: "Admin" });
    await db.insert(farmTasks).values([
      { id: "a", group: "Orchards", task: "Prune the grapes", updatedAt: then },
      { id: "b", group: "Repair", task: "Job 12", updatedAt: then },
      { id: "c", group: "Orchards", task: "Pull out old fencing", updatedAt: then },
    ]);
    const entry = { memberId: "kit", workDate: "2026-12-01", minutes: 60, createdAt: then, updatedAt: then };
    await db.insert(farmWorkEntries).values([
      { ...entry, id: "1", taskId: "c", taskTitle: "Pull out old fencing" },
      { ...entry, id: "2", taskId: "other-admin-emails", taskTitle: "Admin: Emails", category: "Admin", activity: "Emails" },
    ]);
    await db.insert(farmTaskCompletionEvents).values({ eventId: "x", taskId: "b", taskTitle: "Job 12", completedAt: then, group: "Repair" });
  });

  it("sorts jobs, hours, completions and settings once, without touching changed times", async () => {
    const { sortOldWork } = await import("./work-setup");
    expect(await sortOldWork()).toEqual({ jobs: 3, typed: 2, hours: 2 });
    const jobs = (await db.select().from(tables.farmTasks)).sort((x, y) => x.id.localeCompare(y.id));
    expect(jobs.map((job) => [job.group, job.workType])).toEqual([["Orchards", "Pruning"], ["Property & Grounds", ""], ["Property & Grounds", "Fence repair"]]);
    expect(jobs.every((job) => job.updatedAt.getTime() === then.getTime())).toBe(true);
    const entries = (await db.select().from(tables.farmWorkEntries)).sort((x, y) => x.id.localeCompare(y.id));
    expect(entries.map((entry) => [entry.category, entry.taskTitle])).toEqual([["Property & Grounds", "Pull out old fencing"], ["Farm management", "Farm management: Emails"]]);
    expect((await db.select().from(tables.farmTaskCompletionEvents))[0]?.group).toBe("Property & Grounds");
    const [settings] = await db.select().from(tables.farmSettings);
    expect(settings?.defaultGroup).toBe("Farm management");
    expect(settings?.groups).toHaveLength(9);
    expect(await sortOldWork()).toBeNull();
  });

  it("keeps an edited list of types and fills in a new job from it", async () => {
    const { updateFarmSettings } = await import("./farm-settings");
    const saved = await updateFarmSettings({ workTypes: { Firewood: ["Stacking"], Orchards: [] } });
    expect(saved.workTypes.Firewood).toEqual(["Stacking"]);
    expect(saved.workTypes.Orchards).toEqual([]);
    expect(saved.workTypes.Projects).toContain("Wetland and water security");
    const { fillWork } = await import("./work-setup");
    expect(await fillWork({ task: "Prune the grapes" })).toMatchObject({ group: "Orchards", workType: "" });
  });
});
