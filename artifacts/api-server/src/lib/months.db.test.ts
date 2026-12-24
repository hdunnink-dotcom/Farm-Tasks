import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const jobs = vi.hoisted(() => vi.fn());
vi.mock("./farm-sheet", () => ({ listSheetTasks: jobs }));

/** On a scratch Postgres only, see work-setup.db.test.ts. */
describe.skipIf(!process.env.FARM_DB_TESTS)("months on real tables", () => {
  let tables: typeof import("@workspace/db");
  let months: typeof import("./months");
  let entries: typeof import("./work-entries");
  let lock: typeof import("./month-lock");
  const save = (date: string, minutes = 120, taskId = "a") => entries.recordHours({ memberId: "kit", memberName: "Kit", taskId, taskTitle: "Job", date, minutes, note: "", byId: "kit", byName: "Kit" });

  beforeAll(async () => {
    tables = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(tables.db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    months = await import("./months");
    entries = await import("./work-entries");
    lock = await import("./month-lock");
  });
  beforeEach(async () => {
    jobs.mockReset().mockResolvedValue([{ id: "a", group: "Orchards", workType: "Pruning", location: "Stonefruit" }]);
    for (const table of [tables.farmMonths, tables.farmLeaveDays, tables.farmPaySettings, tables.farmWorkEntries, tables.farmWorkEntryEvents, tables.farmMembers]) await tables.db.delete(table);
    await tables.db.insert(tables.farmMembers).values({ clerkId: "kit", displayName: "Kit", role: "worker", status: "active", workDays: [2, 3, 4] });
  });

  it("fixes the category, stops changes in that month only, and opens again", async () => {
    await save("2026-12-01");
    await months.approveMonth("2026-12", "Ari");
    await expect(save("2026-12-02")).rejects.toBeInstanceOf(lock.MonthApprovedError);
    await expect(entries.saveOtherHours({ memberId: "kit", memberName: "Kit", taskId: "other-x-", taskTitle: "X", date: "2026-12-31", minutes: 60, note: "", activity: "", category: "X", byId: "kit", byName: "Kit" })).rejects.toThrow("December 2026 is approved");
    expect(await save("2027-01-05")).toMatchObject({ hours: 2 });
    // The job moves to another category later; the approved hours stay where they were.
    jobs.mockResolvedValue([{ id: "a", group: "Projects", workType: "Driveways", location: "Stonefruit" }]);
    expect((await months.monthEntries("2026-12-01", "2027-01-31")).entries.map((entry) => [entry.date, entry.category, entry.activity])).toEqual([
      ["2026-12-01", "Orchards", "Pruning"], ["2027-01-05", "Projects", "Driveways"],
    ]);
    await months.reopenMonth("2026-12");
    expect(await save("2026-12-02")).toMatchObject({ hours: 2 });
    expect((await months.monthEntries("2026-12-01", "2026-12-31")).entries[0]).toMatchObject({ category: "Projects" });
  });

  it("never fixes a month when the jobs can't be read", async () => {
    jobs.mockRejectedValue(new Error("down"));
    await expect(months.approveMonth("2026-12", "Ari")).rejects.toThrow("down");
    expect(await months.getMonth("2026-12")).toBeNull();
  });

  it("lets one send go at a time and keeps what was sent", async () => {
    expect(await months.claimSending("2026-12")).toBe(false);
    await months.approveMonth("2026-12", "Ari");
    expect((await Promise.all([months.claimSending("2026-12"), months.claimSending("2026-12")])).filter(Boolean)).toHaveLength(1);
    await months.recordSent("2026-12", { kind: "timesheet", name: "Kit", at: "2027-01-03T00:00:00.000Z" });
    await months.recordSent("2026-12", { kind: "summary", name: "Ari", at: "2027-01-03T00:00:01.000Z" });
    await months.releaseSending("2026-12");
    expect(await months.claimSending("2026-12")).toBe(true);
    expect((await months.getMonth("2026-12"))!.sent.map((item) => item.name)).toEqual(["Kit", "Ari"]);
  });

  it("puts leave on work days, skips public holidays, and clears it", async () => {
    // Tue 22 Dec to Wed 30 Dec 2026: Christmas is a Friday, Boxing Day is observed on the Monday.
    const set = (extra = {}) => months.setLeave({ memberId: "kit", from: "2026-12-22", to: "2026-12-30", kind: "annual", hours: 8, byName: "Ari", ...extra });
    expect(await set()).toMatchObject({ days: ["22", "23", "24", "29", "30"].map((day) => ({ date: `2026-12-${day}`, kind: "annual", hours: 8 })) });
    expect(await set({ to: "2026-12-22", kind: "sick", hours: 4 })).toMatchObject({ days: [{ kind: "sick", hours: 4 }] });
    expect(await set({ kind: "" })).toEqual({ days: [] });
    expect(await set({ kind: "party" })).toEqual({ error: "kind" });
    expect(await set({ memberId: "nobody" })).toEqual({ error: "member" });
    expect(await set({ from: "2026-12-25", to: "2026-12-28" })).toEqual({ error: "no-days" });
    await months.approveMonth("2026-12", "Ari");
    await expect(set({ to: "2027-01-06" })).rejects.toBeInstanceOf(lock.MonthApprovedError);
  });

  it("keeps the pay settings", async () => {
    expect(await months.getPaySettings()).toEqual({ budgetSheetId: "", writesToSheet: false, employeeCodes: {}, departments: {} });
    expect(await months.updatePaySettings({ budgetSheet: "my sheet" })).toBeNull();
    await months.updatePaySettings({ budgetSheet: "https://docs.google.com/spreadsheets/d/abcDEF123_-abcDEF123_-/edit", employeeCodes: { kit: " K1 ", lou: "" } });
    expect(await months.updatePaySettings({ writesToSheet: true })).toEqual({ budgetSheetId: "abcDEF123_-abcDEF123_-", writesToSheet: true, employeeCodes: { kit: "K1" }, departments: {} });
  });
});
