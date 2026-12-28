import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

/** Runs only against a scratch database: FARM_DB_TESTS=1 with its DATABASE_URL. */
describe.skipIf(!process.env.FARM_DB_TESTS)("field log in the database", () => {
  const KIT = { id: "kit", name: "Kit" };
  const LOU = { id: "lou", name: "Lou" };
  const IDS = ["t-done", "t-open", "t-skipped", "t-mow", "t-ticked"];
  let tables: typeof import("@workspace/db");
  let store: typeof import("./field-log-store");
  const clear = async () => {
    const { inArray } = await import("drizzle-orm");
    await tables.db.delete(tables.farmPlantMarks); await tables.db.delete(tables.farmTrapChecks); await tables.db.delete(tables.farmTraps);
    await tables.db.delete(tables.farmTasks).where(inArray(tables.farmTasks.id, IDS));
    await tables.db.delete(tables.farmTaskCompletionEvents).where(inArray(tables.farmTaskCompletionEvents.taskId, IDS));
    await tables.db.delete(tables.farmWorkEntries).where(inArray(tables.farmWorkEntries.taskId, IDS));
  };
  const job = (id: string, extra = {}) => tables.db.insert(tables.farmTasks).values({ id, task: id, workType: "Hand release", placeIds: ["a"], ...extra });
  const finished = (taskId: string, completedAt: string, outcome = "done") => tables.db.insert(tables.farmTaskCompletionEvents).values({ eventId: `${taskId}-${completedAt}`, taskId, taskTitle: taskId, completedAt: new Date(completedAt), completedByName: "Lou", outcome });
  const worked = (taskId: string, workDate: string) => tables.db.insert(tables.farmWorkEntries).values({ id: `kit|${taskId}|${workDate}`, memberId: "kit", taskId, workDate, minutes: 60 });
  const trap = { name: "1", kind: "Rat and stoat trap", latitude: -41.2, longitude: 172.9, everyDays: 14, note: "", setDay: "2026-12-01" };

  beforeAll(async () => {
    tables = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(tables.db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    store = await import("./field-log-store");
  });
  beforeEach(clear);
  afterAll(async () => { await clear(); await store.setReleaseFrom("2026-09-01"); });

  it("keeps a tick once, however often the phone sends it, and takes it off again", async () => {
    const tick = { placeId: "a", kind: "part" as const, day: "2026-12-20", note: "Top half", taskId: "" };
    await store.addPlantMark("m1", tick, KIT);
    await store.addPlantMark("m1", { ...tick, note: "Other" }, KIT);
    expect((await store.readPlantings()).marks).toMatchObject([{ id: "m1", placeId: "a", kind: "part", day: "2026-12-20", note: "Top half", byName: "Kit", fromJob: false }]);
    await store.removePlantMark("m1");
    expect((await store.readPlantings()).marks).toEqual([]);
  });

  it("counts finished release jobs on the last day worked, or else the day they were finished here", async () => {
    await job("t-done", { done: true, placeIds: ["a", "b"] });
    await finished("t-done", "2026-12-10T20:00:00Z");
    expect((await store.readPlantings()).marks.map(({ placeId, kind, day, byName, fromJob, taskId }) => [placeId, kind, day, byName, fromJob, taskId]))
      .toEqual([["a", "released", "2026-12-11", "Lou", true, "t-done"], ["b", "released", "2026-12-11", "Lou", true, "t-done"]]);
    await worked("t-done", "2026-12-02"); await worked("t-done", "2026-12-09");
    expect((await store.readPlantings()).marks[0]).toMatchObject({ day: "2026-12-09" });
  });

  it("counts hours on an open release job as part done, and nothing for skipped jobs, other work or a job with its own tick", async () => {
    await job("t-open"); await worked("t-open", "2026-12-15");
    await job("t-skipped", { done: true, skippedReason: "Not needed" }); await finished("t-skipped", "2026-12-10T00:00:00Z", "skipped");
    await job("t-mow", { done: true, workType: "Mowing and mulching" }); await finished("t-mow", "2026-12-10T00:00:00Z");
    await job("t-ticked", { done: true }); await finished("t-ticked", "2026-12-10T00:00:00Z");
    await store.addPlantMark("m1", { placeId: "a", kind: "released", day: "2026-12-01", note: "", taskId: "t-ticked" }, KIT);
    expect((await store.readPlantings()).marks.map(({ taskId, kind, day }) => [taskId, kind, day])).toEqual([["t-open", "part", "2026-12-15"], ["t-ticked", "released", "2026-12-01"]]);
  });

  it("remembers when the round started", async () => {
    expect((await store.readPlantings()).releaseFrom).toBe("2026-09-01");
    await store.setReleaseFrom("2027-02-01");
    expect((await store.readPlantings()).releaseFrom).toBe("2027-02-01");
  });

  it("keeps traps with their checks, newest first, also after a trap is taken away", async () => {
    await store.saveTrap("t1", trap);
    await store.saveTrap("t1", { ...trap, name: "1a", latitude: -41.3, setDay: "2026-12-05" });
    expect(await store.addTrapCheck("c1", "t1", { day: "2026-12-10", caught: "Rat", count: 2, newBait: true, note: "" }, LOU)).toBe(true);
    expect(await store.addTrapCheck("c1", "t1", { day: "2026-12-10", caught: "Rat", count: 5, newBait: true, note: "" }, LOU)).toBe(true);
    await store.addTrapCheck("c2", "t1", { day: "2026-12-20", caught: "", count: 0, newBait: false, note: "" }, KIT);
    expect(await store.addTrapCheck("c3", "gone", { day: "2026-12-20", caught: "", count: 0, newBait: false, note: "" }, KIT)).toBe(false);
    await store.removeTrap("t1");
    expect(await store.readTraps()).toMatchObject([{ id: "t1", name: "1a", latitude: -41.3, setDay: "2026-12-01", removed: true, checks: [{ id: "c2", caught: "", byId: "kit" }, { id: "c1", count: 2, byName: "Lou" }] }]);
    expect((await store.findTrapCheck("c1"))?.byId).toBe("lou");
    await store.removeTrapCheck("c1");
    expect(await store.findTrapCheck("c1")).toBeNull();
  });
});
