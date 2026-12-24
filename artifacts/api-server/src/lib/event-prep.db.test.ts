import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ create: vi.fn(), calendar: vi.fn() }));
vi.mock("@workspace/integrations-anthropic-ai", () => ({ anthropic: { messages: { create: state.create } }, claudeModel: () => "claude-test" }));
vi.mock("./calendar-request", () => ({ requestGoogleCalendar: state.calendar }));
vi.mock("./routines", () => ({ loadRoutines: async () => [], routineLines: () => [] }));

/** On a scratch Postgres only, see work-setup.db.test.ts. */
describe.skipIf(!process.env.FARM_DB_TESTS)("event prep on real tables", () => {
  let tables: typeof import("@workspace/db");
  let prep: typeof import("./event-prep");
  const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10);
  const events = (...items: unknown[]) => state.calendar.mockImplementation(async () => new Response(JSON.stringify({ items }), { status: 200 }));
  const visit = (date: string) => ({ id: "v1", summary: "Visit", start: { date } });
  const job = { title: "Mow", category: "Property & Grounds", daysBefore: 2, hours: 2, urgency: "Medium", why: "Tidy", details: "" };
  const answer = (jobs: unknown[]) => state.create.mockImplementation(async () => ({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ jobs }) }] }));
  const scan = () => prep.prepareCalendarEvents("farm@group.calendar.google.com", 45, "");
  const statuses = async () => (await tables.db.select().from(tables.assistantProposalTasks)).map((task) => task.status).sort();

  beforeAll(async () => {
    tables = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(tables.db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    prep = await import("./event-prep");
  });
  beforeEach(async () => {
    vi.clearAllMocks();
    await tables.db.delete(tables.assistantProposals);
  });

  it("writes one list per event, and a new one when the day changes", async () => {
    events(visit(day(20)));
    answer([job]);
    expect(await scan()).toEqual({ scanned: 1, created: 1, pending: 1, error: "" });
    expect(await scan()).toEqual({ scanned: 1, created: 0, pending: 0, error: "" });
    expect(state.create).toHaveBeenCalledTimes(1);
    events(visit(day(25)));
    expect(await scan()).toMatchObject({ created: 1 });
    expect(await statuses()).toEqual(["pending", "rejected"]);
  });

  it("asks once about an event that needs nothing, and again after a failure", async () => {
    events(visit(day(20)));
    state.create.mockRejectedValue(new Error("down"));
    expect(await scan()).toMatchObject({ created: 0, error: expect.stringContaining("tries again") });
    answer([]);
    expect(await scan()).toMatchObject({ created: 0, error: "" });
    await scan();
    expect(state.create).toHaveBeenCalledTimes(2);
  });

  it("puts a typed event in the approval inbox", async () => {
    answer([job, { ...job, title: "Order bedding", daysBefore: 10 }]);
    expect(await prep.prepareTypedEvent({ title: "Owner arrives", date: day(20), notes: "" }, "")).toBe(2);
    expect(await statuses()).toEqual(["pending", "pending"]);
  });
});
