import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ send: vi.fn(), can: vi.fn(), mail: vi.fn(), tasks: vi.fn() }));
vi.mock("web-push", async (original) => ({ ...(await original<typeof import("web-push")>()), sendNotification: state.send }));
vi.mock("./farm-sheet", () => ({ listSheetTasks: state.tasks }));
vi.mock("./farm-mail", () => ({ canSendMail: state.can, sendFarmMail: state.mail }));

/** On a scratch Postgres only, see work-setup.db.test.ts. */
describe.skipIf(!process.env.FARM_DB_TESTS)("reminders on real tables", () => {
  let tables: typeof import("@workspace/db");
  let push: typeof import("./push");
  let days: typeof import("./work-days");
  let morning: typeof import("./morning");
  const DAY = "2027-01-05";
  const SEVEN = new Date("2027-01-04T18:00:00Z");
  const SIX_PM = new Date("2027-01-05T05:10:00Z");
  const endpoint = (name: string) => `https://fcm.googleapis.com/fcm/send/${name}`;
  const device = (memberId: string, name = memberId) => push.saveDevice(memberId, { endpoint: endpoint(name), p256dh: "p", auth: "a" });
  const sent = () => state.send.mock.calls.map(([to, body]) => [String((to as { endpoint: string }).endpoint).split("/").at(-1), JSON.parse(body as string)] as const);
  const job = (id: string, assigneeIds: string[], more = {}) => ({ id, task: id, done: false, calendarStart: "", scheduledDates: [DAY], assigneeIds, assigneeNames: assigneeIds.map((one) => one[0]!.toUpperCase() + one.slice(1)), reviewStatus: "approved", ...more });

  beforeAll(async () => {
    vi.stubEnv("FARM_PUBLIC_ORIGIN", "https://planner.example");
    vi.stubEnv("FARM_MASTER_CLERK_USER_ID", "sam");
    tables = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(tables.db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    push = await import("./push");
    days = await import("./work-days");
    morning = await import("./morning");
  });
  beforeEach(async () => {
    state.send.mockReset().mockResolvedValue({ statusCode: 201 });
    state.can.mockReset().mockResolvedValue(false);
    state.mail.mockReset().mockResolvedValue(undefined);
    state.tasks.mockReset().mockResolvedValue([job("Stake trees", ["kit"], { estimatedHours: 4 })]);
    for (const table of [tables.farmPushDevices, tables.farmPushKeys, tables.farmClockDays, tables.farmLeaveDays, tables.farmWorkDays, tables.farmWorkEntries, tables.farmMembers, tables.farmSettings]) await tables.db.delete(table);
    const person = { role: "worker", status: "active", workDays: [2, 3, 4] };
    await tables.db.insert(tables.farmMembers).values([
      { ...person, clerkId: "sam", displayName: "Sam", role: "master" }, { ...person, clerkId: "kit", displayName: "Kit" }, { ...person, clerkId: "lou", displayName: "Lou" }, { ...person, clerkId: "gone", displayName: "Gone", status: "revoked" },
    ]);
  });

  it("makes one key pair and keeps it", async () => {
    const [first, second] = await Promise.all([push.pushPublicKey(), push.pushPublicKey()]);
    expect(first).toMatch(/^[\w-]{80,}$/);
    expect(second).toBe(first);
    expect(await tables.db.select().from(tables.farmPushKeys)).toHaveLength(1);
  });

  it("gives a phone to who turned reminders on last, and forgets one that is gone", async () => {
    await device("kit", "phone");
    await device("lou", "phone");
    expect(await push.deviceCounts()).toEqual(new Map([["lou", 1]]));
    await device("lou", "old");
    state.send.mockImplementation(async (to: { endpoint: string }) => { if (to.endpoint.endsWith("old")) throw Object.assign(new Error("gone"), { statusCode: 410 }); return {}; });
    expect(await push.pushTo("lou", { title: "a", body: "b", url: "/", tag: "x" })).toBe(1);
    expect(await push.deviceCounts()).toEqual(new Map([["lou", 1]]));
    await push.removeDevice(endpoint("phone"));
    expect(await push.deviceCounts()).toEqual(new Map());
  });

  it("sends the morning's jobs once, to who has a job, and the team to the farm manager", async () => {
    for (const id of ["sam", "kit", "lou", "gone"]) await device(id);
    expect(await morning.sendMorning(new Date("2027-01-04T17:30:00Z"))).toBe("not now");
    await Promise.all([morning.sendMorning(SEVEN), morning.sendMorning(SEVEN)]);
    await morning.sendMorning(new Date("2027-01-04T18:30:00Z"));
    expect(sent().sort(([a], [b]) => a!.localeCompare(b!))).toEqual([
      ["kit", { title: "Kit, 1 job today, about 4 h", body: "1. Stake trees", url: `/?day=today`, tag: "morning" }],
      ["sam", { title: "Sam, no jobs of your own today", body: "Kit: Stake trees (4 h)\nLou: nothing planned", url: `/?day=today`, tag: "morning" }],
    ]);
  });

  it("leaves people on leave alone, and everyone when it is off", async () => {
    await device("kit");
    await tables.db.insert(tables.farmLeaveDays).values({ id: `kit|${DAY}`, memberId: "kit", workDate: DAY, kind: "sick", minutes: 480 });
    expect(await morning.sendMorning(SEVEN)).toEqual({ sent: 0, failed: 0 });
    await tables.db.delete(tables.farmLeaveDays);
    await tables.db.update(tables.farmSettings).set({ morningReminderAt: "" });
    expect(await morning.sendMorning(SEVEN)).toBe("not now");
  });

  it("tries again on the next tick when it could not be sent", async () => {
    await device("kit");
    state.send.mockRejectedValueOnce(Object.assign(new Error("busy"), { statusCode: 500 }));
    expect(await morning.sendMorning(SEVEN)).toEqual({ sent: 0, failed: 1 });
    expect(await morning.sendMorning(SEVEN)).toEqual({ sent: 1, failed: 0 });
  });

  it("asks for the hours at 6 pm on the phone, also from someone still clocked in on a day off", async () => {
    await device("kit");
    await device("lou");
    await tables.db.update(tables.farmMembers).set({ workDays: [5] });
    await tables.db.insert(tables.farmClockDays).values({ id: `kit|${DAY}`, memberId: "kit", workDate: DAY, startTime: "08:02" });
    expect(await days.remindAboutHours(SIX_PM)).toEqual({ sent: 1, failed: 0 });
    expect(await days.remindAboutHours(SIX_PM)).toEqual({ sent: 0, failed: 0 });
    expect(sent()).toEqual([["kit", { title: "Still at work, Kit?", body: "You clocked in at 8:02 and are not out yet. Tap to finish your day.", url: `/?day=finish&date=${DAY}`, tag: "evening" }]]);
    expect(state.mail).not.toHaveBeenCalled();
  });
});
