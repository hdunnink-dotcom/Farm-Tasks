import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mail = vi.hoisted(() => ({ can: vi.fn(), send: vi.fn() }));
vi.mock("./farm-sheet", () => ({ listSheetTasks: vi.fn().mockResolvedValue([]) }));
vi.mock("./farm-mail", () => ({ canSendMail: mail.can, sendFarmMail: mail.send }));

/** On a scratch Postgres only, see work-setup.db.test.ts. */
describe.skipIf(!process.env.FARM_DB_TESTS)("submitted days on real tables", () => {
  let tables: typeof import("@workspace/db");
  let days: typeof import("./work-days");
  const SIX_PM = new Date("2026-12-15T05:10:00Z");
  const entry = (taskId: string, minutes: number) => ({ id: `kit|${taskId}|2026-12-15`, memberId: "kit", taskId, workDate: "2026-12-15", minutes });

  beforeAll(async () => {
    vi.stubEnv("FARM_PUBLIC_ORIGIN", "https://planner.example");
    tables = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(tables.db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    days = await import("./work-days");
  });
  beforeEach(async () => {
    mail.can.mockReset().mockResolvedValue(true);
    mail.send.mockReset().mockResolvedValue(undefined);
    for (const table of [tables.farmPushDevices, tables.farmClockDays, tables.farmLeaveDays, tables.farmWorkDays, tables.farmWorkEntries, tables.farmMembers]) await tables.db.delete(table);
    await tables.db.insert(tables.farmMembers).values([
      { clerkId: "kit", email: "kit@example.com", displayName: "Kit", role: "worker", status: "active", workDays: [2, 3, 4] },
      { clerkId: "lou", email: "lou@example.com", displayName: "Lou", role: "worker", status: "revoked", workDays: [2, 3, 4] },
    ]);
    await tables.db.insert(tables.farmWorkEntries).values([entry("a", 120), entry("b", 90)]);
  });

  it("submits the total the person saw, again after a change, and not a stale one", async () => {
    const day = { memberId: "kit", memberName: "Kit", date: "2026-12-15" };
    expect(await days.submitDay({ ...day, hours: 3 })).toBeNull();
    expect(await days.submitDay({ ...day, hours: 3.5 })).toMatchObject({ hours: 3.5 });
    await tables.db.insert(tables.farmWorkEntries).values(entry("c", 60));
    expect(await days.submitDay({ ...day, hours: 4.5 })).toMatchObject({ hours: 4.5 });
    expect(await days.listSubmittedDays("2026-12-14", "2026-12-20")).toHaveLength(1);
    expect(await days.listSubmittedDays("2026-12-14", "2026-12-20", "lou")).toEqual([]);
  });

  it("leaves people on leave alone", async () => {
    await tables.db.insert(tables.farmLeaveDays).values({ id: "kit|2026-12-15", memberId: "kit", workDate: "2026-12-15", kind: "sick", minutes: 480 });
    expect(await days.remindAboutHours(SIX_PM)).toEqual({ sent: 0, failed: 0 });
  });

  it("reminds once, and not after submitting", async () => {
    expect(await days.remindAboutHours(new Date("2026-12-15T04:50:00Z"))).toBe("not now");
    const both = await Promise.all([days.remindAboutHours(SIX_PM), days.remindAboutHours(SIX_PM)]);
    expect(both.reduce((sum, result) => sum + (typeof result === "object" ? result.sent : 0), 0)).toBe(1);
    expect(mail.send).toHaveBeenCalledTimes(1);
    expect(mail.send).toHaveBeenCalledWith(expect.objectContaining({ to: ["kit@example.com"], text: expect.stringContaining("3.5 hours") }));
    await tables.db.delete(tables.farmWorkDays);
    await days.submitDay({ memberId: "kit", memberName: "Kit", date: "2026-12-15", hours: 3.5 });
    expect(await days.remindAboutHours(SIX_PM)).toEqual({ sent: 0, failed: 0 });
  });

  it("tries again on the next tick when an email fails, and stops without a way to reach anyone", async () => {
    mail.send.mockRejectedValueOnce(new Error("down"));
    expect(await days.remindAboutHours(SIX_PM)).toEqual({ sent: 0, failed: 1 });
    expect(await days.listSubmittedDays("2026-12-15", "2026-12-15")).toEqual([]);
    expect(await days.remindAboutHours(SIX_PM)).toEqual({ sent: 1, failed: 0 });
    mail.can.mockResolvedValue(false);
    expect(await days.remindAboutHours(SIX_PM)).toEqual({ sent: 0, failed: 0 });
  });
});
