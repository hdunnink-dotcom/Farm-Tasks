import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** On a scratch Postgres only, see work-setup.db.test.ts. */
describe.skipIf(!process.env.FARM_DB_TESTS)("the clock on real tables", () => {
  let tables: typeof import("@workspace/db");
  let clock: typeof import("./clock");
  let pins: typeof import("./task-pins");
  const DAY = "2027-01-05";
  /** 8:02 on the farm. */
  const MORNING = new Date("2027-01-04T19:02:30Z");
  const kit = { memberId: "kit", memberName: "Kit", byId: "kit", byName: "Kit", date: DAY };
  const times = (more: Record<string, unknown> = {}) => ({ ...kit, start: "08:02", finish: null as string | null, breakMinutes: 0, ...more });
  const job = (taskId: string, minutes: number) => ({ taskId, taskTitle: taskId, category: "Orchards", minutes });

  beforeAll(async () => {
    tables = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(tables.db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    clock = await import("./clock");
    pins = await import("./task-pins");
  });
  beforeEach(async () => {
    vi.useRealTimers();
    for (const table of [tables.farmClockDays, tables.farmClockEvents, tables.farmJobTimes, tables.farmTaskPins, tables.farmWorkDays, tables.farmWorkEntries, tables.farmWorkEntryEvents, tables.farmMonths]) await tables.db.delete(table);
  });

  it("clocks in once: a second tap or an old one changes nothing", async () => {
    await clock.saveClock(times());
    await clock.saveClock(times({ start: "09:30", tap: true }));
    expect(await clock.listClock(DAY, DAY)).toEqual([{ memberId: "kit", memberName: "Kit", date: DAY, start: "08:02", finish: null, breakMinutes: 0, changedByName: "" }]);
    expect(await tables.db.select().from(tables.farmClockEvents)).toHaveLength(1);
  });

  it("keeps who changed what, and takes a day off again", async () => {
    await clock.saveClock(times());
    await clock.saveClock(times({ finish: "16:32", breakMinutes: 30, byId: "sam", byName: "Sam" }));
    expect((await clock.listClock(DAY, DAY, "kit"))[0]).toMatchObject({ finish: "16:32", breakMinutes: 30, changedByName: "Sam" });
    expect(await clock.listClock(DAY, DAY, "lou")).toEqual([]);
    const { saved } = await clock.saveClock(times({ start: "" }));
    expect(saved).toBeNull();
    const events = await tables.db.select().from(tables.farmClockEvents);
    expect(events.map(({ oldText, newText, byName }) => [oldText, newText, byName]).sort()).toEqual([
      ["", "in at 8:02", "Kit"], ["8:02 to 16:32, 30 min break", "", "Kit"], ["in at 8:02", "8:02 to 16:32, 30 min break", "Sam"],
    ].sort());
  });

  it("clocks out with the day's hours and submits them in one go", async () => {
    await clock.saveClock(times());
    const done = await clock.saveClock({
      ...times({ finish: "16:32", breakMinutes: 30 }), submitHours: 8,
      jobs: [job("a", 360), job("none", 0)], other: [{ category: "Others", activity: "Driving", minutes: 120, note: "Picked up stakes" }],
    });
    expect(done.submitted).toBe(true);
    const entries = await tables.db.select().from(tables.farmWorkEntries);
    expect(entries.map((entry) => [entry.taskTitle, entry.minutes]).sort()).toEqual([["Others: Driving", 120], ["a", 360]]);
    expect(entries.find((entry) => entry.taskTitle === "Others: Driving")?.note).toBe("Picked up stakes");
    expect((await tables.db.select().from(tables.farmWorkDays))[0]).toMatchObject({ memberId: "kit", submittedMinutes: 480 });
    await tables.db.update(tables.farmWorkEntries).set({ note: "Hot day", activity: "Mowing" }).where(eq(tables.farmWorkEntries.taskId, "a"));
    // Sent again after a lost reply: the same day, nothing twice.
    await clock.saveClock({ ...times({ finish: "16:32", breakMinutes: 30 }), submitHours: 8, jobs: [job("a", 360)], other: [{ category: "Others", activity: "Driving", minutes: 120 }] });
    expect(await tables.db.select().from(tables.farmWorkEntries)).toHaveLength(2);
    // Other hours keep the note a person wrote with them.
    await clock.saveClock({ ...times({ finish: "15:32", breakMinutes: 30 }), jobs: [job("a", 300)] });
    expect((await tables.db.select().from(tables.farmWorkEntries).where(eq(tables.farmWorkEntries.taskId, "a")))[0]).toMatchObject({ minutes: 300, note: "Hot day", activity: "Mowing" });
  });

  it("saves but does not submit when there are hours the person did not see", async () => {
    await tables.db.insert(tables.farmWorkEntries).values({ id: `kit|z|${DAY}`, memberId: "kit", taskId: "z", workDate: DAY, minutes: 60 });
    const done = await clock.saveClock({ ...times({ finish: "16:32", breakMinutes: 30 }), submitHours: 8, jobs: [job("a", 480)] });
    expect(done.submitted).toBe(false);
    expect(await tables.db.select().from(tables.farmWorkDays)).toEqual([]);
    expect(await tables.db.select().from(tables.farmWorkEntries)).toHaveLength(2);
  });

  it("changes nothing in an approved month", async () => {
    await tables.db.insert(tables.farmMonths).values({ month: "2027-01", approvedAt: new Date() });
    await expect(clock.saveClock({ ...times(), jobs: [job("a", 60)] })).rejects.toThrow("January 2027 is approved");
    expect(await tables.db.select().from(tables.farmClockDays)).toEqual([]);
  });

  it("times each job from the pin until the next one, Done or clocking out", async () => {
    await pins.setPin("kit", "Kit", { id: "a", task: "Job a" }, MORNING);
    await pins.setPin("kit", "Kit", { id: "a", task: "Job a" }, new Date(MORNING.getTime() + 60 * 60_000));
    await pins.setPin("kit", "Kit", { id: "b", task: "Job b" }, new Date(MORNING.getTime() + 120 * 60_000));
    await pins.clearPinsForTask("b", new Date(MORNING.getTime() + 180 * 60_000));
    await pins.setPin("kit", "Kit", { id: "c", task: "Job c" }, new Date(MORNING.getTime() + 200 * 60_000));
    expect((await clock.listJobTimes(DAY, DAY, "kit")).map(({ taskId, taskTitle, start, finish }) => [taskId, taskTitle, start, finish])).toEqual([
      ["a", "Job a", "08:02", "10:02"], ["b", "Job b", "10:02", "11:02"], ["c", "Job c", "11:22", null],
    ]);
    await pins.clearPin("kit", new Date(MORNING.getTime() + 300 * 60_000));
    expect((await clock.listJobTimes(DAY, DAY, "kit")).at(-1)).toMatchObject({ taskId: "c", finish: "13:02" });
    expect(await pins.listPins()).toEqual([]);
  });

  it("does not give a job left on overnight a finish", async () => {
    await pins.setPin("kit", "Kit", { id: "a", task: "Job a" }, MORNING);
    await pins.clearPin("kit", new Date(MORNING.getTime() + 24 * 60 * 60_000));
    expect(await clock.listJobTimes(DAY, DAY)).toMatchObject([{ taskId: "a", start: "08:02", finish: null }]);
  });
});
