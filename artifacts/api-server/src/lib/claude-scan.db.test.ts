import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ create: vi.fn() }));
vi.mock("@workspace/integrations-anthropic-ai", () => ({ anthropic: { messages: { create: state.create } }, claudeModel: () => "test-model", claudeFastModel: () => "test-model" }));
vi.mock("./google-connectors", () => ({ GoogleConnectors: class { proxy = async (_service: string, path: string) => Response.json(path.includes("messages?")
  ? { messages: [{ id: "mail-1" }] }
  : { id: "mail-1", snippet: "Orchard audit", payload: { headers: [{ name: "Subject", value: "Orchard audit" }, { name: "From", value: "Kit" }] } }); } }));
vi.mock("./calendar-request", () => ({ requestGoogleCalendar: async () => Response.json({ items: [] }) }));

/** On a scratch Postgres only, see work-setup.db.test.ts. */
describe.skipIf(!process.env.FARM_DB_TESTS)("the mailbox scan on real tables", () => {
  let tables: typeof import("@workspace/db");
  let planner: typeof import("./claude-task-planner");

  beforeAll(async () => {
    tables = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(tables.db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    planner = await import("./claude-task-planner");
  });
  beforeEach(async () => {
    vi.stubGlobal("fetch", async () => new Response("", { status: 404 }));
    state.create.mockReset();
    await tables.db.delete(tables.assistantSourceItems);
  });

  it("reads an email again when Claude could not answer, and only once after that", async () => {
    state.create.mockRejectedValueOnce(new Error("credit balance is too low"));
    await expect(planner.scanTaskSources()).rejects.toThrow("credit balance");
    state.create.mockResolvedValue({ content: [{ type: "text", text: '{"suggestions":[]}' }] });
    await planner.scanTaskSources();
    expect(state.create).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(state.create.mock.calls[1]![0])).toContain("mail-1");
    await planner.scanTaskSources();
    expect(state.create).toHaveBeenCalledTimes(2);
  });
});
