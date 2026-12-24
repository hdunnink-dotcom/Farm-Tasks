import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

/** On a scratch Postgres only, see work-setup.db.test.ts. */
describe.skipIf(!process.env.FARM_DB_TESTS)("crew notes on real tables", () => {
  let tables: typeof import("@workspace/db");
  let notes: typeof import("./crew-notes");
  const note = (id: string, over = {}) => ({ id, taskId: "a", taskTitle: "Mow", memberId: "kit", memberName: "Kit", text: "Gate", writtenAt: new Date("2026-12-24T01:00:00Z"), seen: false, ...over });

  beforeAll(async () => {
    tables = await import("@workspace/db");
    const { migrate } = await import("drizzle-orm/node-postgres/migrator");
    await migrate(tables.db, { migrationsFolder: fileURLToPath(new URL("../../../../lib/db/drizzle", import.meta.url)) });
    notes = await import("./crew-notes");
  });
  beforeEach(async () => { await tables.db.delete(tables.farmTaskNotes); });

  it("saves a resent note once, and never over someone else's", async () => {
    await notes.saveCrewNote(note("n1"));
    expect(await notes.saveCrewNote(note("n1", { text: "Changed" }))).toMatchObject({ text: "Gate", createdAt: "2026-12-24T01:00:00.000Z" });
    expect(await notes.saveCrewNote(note("n1", { memberId: "lou" }))).toBeNull();
    expect((await notes.listCrewNotes(["a", "b"])).get("a")).toHaveLength(1);
  });

  it("lists new ones oldest first until they are seen", async () => {
    await notes.saveCrewNote(note("n2", { writtenAt: new Date("2026-12-24T03:00:00Z") }));
    await notes.saveCrewNote(note("n1"));
    await notes.saveCrewNote(note("n3", { seen: true }));
    expect((await notes.newCrewNotes()).map(({ id }) => id)).toEqual(["n1", "n2"]);
    expect(await notes.markCrewNoteSeen("n1")).toBe(true);
    expect(await notes.markCrewNoteSeen("gone")).toBe(false);
    expect((await notes.newCrewNotes()).map(({ id }) => id)).toEqual(["n2"]);
  });
});
